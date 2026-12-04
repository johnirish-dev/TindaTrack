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
        { text: 'Huwag', style: 'cancel', onPress: () => resolve(false) },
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
      read().catch((error) => setMessage(`May mali: ${String(error)}`));
    }, [read]),
  );

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage('Sandali lang...');
    try {
      setMessage(await work());
    } catch (error) {
      setMessage(`May mali: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  const backup = (toPhone: boolean) =>
    run(async () => {
      const ok = await confirm(
        'May pangalan ng suki',
        'Nasa backup file ang mga pangalan at utang. Ipadala lang sa sarili mo o sa pinagkakatiwalaan.',
        'I-backup',
      );
      if (!ok) return '';
      let done = 'Nagawa ang backup. Tiyaking na-save ito sa labas ng phone.';
      if (toPhone) {
        const name = await saveBackupToPhone(store, isDemo);
        done = `Na-save sa phone: ${name}. Kung masira o mawala ang phone, mawawala rin ito.`;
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
        'Papalitan ang lahat',
        `Mapapalitan ang lahat ng ${chosen.demo ? 'DEMO' : 'totoong'} data ng backup noong ${manilaDay(chosen.createdAt)} ` +
          `(${chosen.tables.products.length} produkto, ${chosen.tables.sales.length} benta).`,
        'I-restore',
      );
      if (!ok) return '';
      const started = Date.now();
      await replaceWith(chosen);
      return `Na-restore ang ${chosen.demo ? 'DEMO' : 'totoong'} data (${Date.now() - started} ms).`;
    });

  const undo = () =>
    run(async () => {
      if (!(await confirm('Ibalik ang dati?', 'Babalik ang data bago ang huling restore.', 'Ibalik'))) return '';
      await replaceWith(await readSafetyCopy(isDemo));
      return 'Naibalik na.';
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
            <Text style={styles.text}>Produkto: {info.products}</Text>
            <Text style={styles.text}>Huling backup: {info.lastBackupAt ? manilaDay(info.lastBackupAt) : 'wala pa'}</Text>
            {button('I-save sa phone', () => backup(true))}
            {button('I-share ang backup (Drive, Messenger)', () => backup(false))}
            {button('I-restore mula sa file', restore)}
            {info.canUndoRestore && button('Ibalik ang dati (bago ang restore)', undo)}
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
