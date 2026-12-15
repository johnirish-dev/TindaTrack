import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { backupStatus, pickBackup, restoreBackup, safetyCopies, saveBackupToPhone, shareBackup } from '../../src/db/backupPhone';
import type { Backup } from '../../src/db/backup';
import { useStore } from '../../src/db/StoreProvider';
import { manilaDay } from '../../src/logic/time';
import { cards } from '../../src/ui/cards';
import { Header, type IconName } from '../../src/ui/Header';
import { EarlierCopies } from '../../src/ui/EarlierCopies';
import { confirm } from '../../src/ui/confirm';
import { SellerName } from '../../src/ui/SellerName';
import { Sharing } from '../../src/ui/Sharing';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { colors, space } from '../../src/ui/theme';

type Status = Awaited<ReturnType<typeof backupStatus>>;

export default function More() {
  const { store, isDemo, revision, changeData, dataChanged } = useStore();
  const [info, setInfo] = useState<Status>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [copies, setCopies] = useState<Backup[] | null>(null);

  const read = useCallback(() => backupStatus(store, isDemo).then(setInfo), [store, isDemo, revision]);

  useFocusEffect(
    useCallback(() => {
      read().catch((error) => setMessage(`Something went wrong: ${String(error)}`));
    }, [read]),
  );

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage('Please wait...');
    try {
      setMessage(await work());
    } catch (error) {
      setMessage(`Something went wrong: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  const backup = (toPhone: boolean) =>
    run(async () => {
      const ok = await confirm(
        'Contains customer names',
        'The backup file has customer names and their debts. Send it only to yourself or someone you trust.',
        'Back up',
      );
      if (!ok) return '';
      let done = 'Backup made. Check that it was saved somewhere outside this phone.';
      if (toPhone) {
        const name = await saveBackupToPhone(store, isDemo);
        done = `Saved to this phone: ${name}. If the phone is lost or broken, this file is lost too.`;
      } else {
        await shareBackup(store, isDemo);
      }
      await read();
      return done;
    });

  async function replaceWith(backup: Backup) {
    // The open store is reused when it holds the file being replaced.
    await changeData((open) => restoreBackup(backup, open), { keepOpen: true });
  }

  const restore = () =>
    run(async () => {
      const chosen = await pickBackup();
      if (!chosen) return '';
      const ok = await confirm(
        'Replace everything?',
        `All ${chosen.demo ? 'DEMO' : 'real'} data will be replaced by the backup from ${manilaDay(chosen.createdAt)} ` +
          `(${chosen.tables.products.filter((row) => row.deletedAt === null).length} products, ${chosen.tables.sales.filter((row) => row.voidedAt === null).length} sales).`,
        'Restore',
        true,
      );
      if (!ok) return '';
      const started = Date.now();
      await replaceWith(chosen);
      return `Restored the ${chosen.demo ? 'DEMO' : 'real'} data (${Date.now() - started} ms).`;
    });

  const showCopies = () =>
    run(async () => {
      setCopies((await safetyCopies(isDemo)).map((copy) => copy.backup));
      return '';
    });

  const goBack = (copy: Backup) => {
    setCopies(null);
    return run(async () => {
      if (!(await confirm('Go back to this copy?', 'Everything now on the phone will be replaced.', 'Go back', true))) return '';
      await replaceWith(copy);
      await read();
      return 'The earlier data is back.';
    });
  };

  const row = (icon: IconName, label: string, onPress: () => void, first = false) => (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [cards.row, !first && cards.divide, pressed && styles.pressed, busy && styles.off]}
      disabled={busy}
      onPress={onPress}
    >
      <Ionicons name={icon} size={24} color={colors.greenDeep} />
      <Text style={[cards.name, cards.grow]}>{label}</Text>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );

  const link = (href: '/demo' | '/scan-test' | '/receipt-test', icon: IconName, label: string, first = false) => (
    <Link href={href} asChild>
      <Pressable accessibilityRole="button" style={StyleSheet.flatten([cards.row, !first && cards.divide])}>
        <Ionicons name={icon} size={24} color={colors.greenDeep} />
        <Text style={[cards.name, cards.grow]}>{label}</Text>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Pressable>
    </Link>
  );

  return (
    <Screen>
      <Header title="More" />
      <ScrollView contentContainerStyle={styles.content}>
        {info && (
          <>
            <Text style={cards.heading}>Backup</Text>
            <Text style={cards.sub}>
              Products: {info.products} · Last backup: {info.lastBackupAt ? manilaDay(info.lastBackupAt) : 'never'}
            </Text>
            <View style={cards.card}>
              {row('save-outline', 'Save backup to phone', () => backup(true), true)}
              {row('share-social-outline', 'Share backup (Drive, Messenger)', () => backup(false))}
              {row('folder-open-outline', 'Restore from a file', restore)}
              {info.canUndoRestore && row('arrow-undo-outline', 'Undo a restore', showCopies)}
            </View>
          </>
        )}
        {!!message && <Text style={cards.sub}>{message}</Text>}
        {copies && <EarlierCopies copies={copies} onPick={goBack} onClose={() => setCopies(null)} />}
        <SellerName key={revision} store={store} />
        <Sharing key={revision} store={store} onReceived={dataChanged} />

        <Text style={cards.heading}>Testing</Text>
        <View style={cards.card}>
          {link('/demo', 'flask-outline', 'Demo data', true)}
          {link('/scan-test', 'scan-outline', 'Scan test')}
          {link('/receipt-test', 'receipt-outline', 'Receipt test')}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.s, paddingBottom: space.xl },
  pressed: { backgroundColor: colors.tint },
  off: { opacity: 0.5 },
});
