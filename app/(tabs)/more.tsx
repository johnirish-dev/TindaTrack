import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { backupStatus, pickBackup, readSafetyCopy, restoreBackup, saveBackupToPhone, shareBackup } from '../../src/db/backupPhone';
import type { Backup } from '../../src/db/backup';
import { useStore } from '../../src/db/StoreProvider';
import { manilaDay } from '../../src/logic/time';
import { Screen } from '../../src/ui/Screen';

type Status = Awaited<ReturnType<typeof backupStatus>>;

function confirm(title: string, message: string, yes: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: yes, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

export default function More() {
  const { store, isDemo, revision, changeData } = useStore();
  const [info, setInfo] = useState<Status>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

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
          `(${chosen.tables.products.length} products, ${chosen.tables.sales.length} sales).`,
        'Restore',
      );
      if (!ok) return '';
      const started = Date.now();
      await replaceWith(chosen);
      return `Restored the ${chosen.demo ? 'DEMO' : 'real'} data (${Date.now() - started} ms).`;
    });

  const undo = () =>
    run(async () => {
      if (!(await confirm('Undo the restore?', 'This brings back the data from before the last restore.', 'Undo'))) return '';
      await replaceWith(await readSafetyCopy(isDemo));
      return 'The earlier data is back.';
    });

  const button = (label: string, onPress: () => void) => (
    <Pressable style={[styles.button, busy && styles.off]} disabled={busy} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen title="More">
      <ScrollView contentContainerStyle={styles.content}>
        {info && (
          <>
            <Text style={styles.text}>Products: {info.products}</Text>
            <Text style={styles.text}>Last backup: {info.lastBackupAt ? manilaDay(info.lastBackupAt) : 'never'}</Text>
            {button('Save backup to phone', () => backup(true))}
            {button('Share backup (Drive, Messenger)', () => backup(false))}
            {button('Restore from a file', restore)}
            {info.canUndoRestore && button('Undo last restore', undo)}
          </>
        )}
        <Text style={styles.text}>{message}</Text>

        <Link href="/demo" style={styles.link}>
          Demo data
        </Link>
        <Link href="/scan-test" style={styles.link}>
          Scan test
        </Link>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 24 },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, paddingHorizontal: 12 },
  off: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  text: { fontSize: 18, color: '#000' },
  link: { fontSize: 18, color: '#0b5d1e', fontWeight: 'bold', paddingVertical: 12 },
});
