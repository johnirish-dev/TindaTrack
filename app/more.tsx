import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { pickBackup, restoreBackup, saveBackupToPhone, shareBackup, status, undoRestore } from '../src/db/backupPhone';
import { manilaDay } from '../src/logic/time';

type Status = Awaited<ReturnType<typeof status>>;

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
  const [info, setInfo] = useState<Status>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    try {
      const done = await work();
      setInfo(await status());
      setMessage(done);
    } catch (error) {
      setMessage(`May mali: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    run(async () => '');
  }, []);

  const backup = (demo: boolean, toPhone: boolean) =>
    run(async () => {
      const ok = await confirm(
        'May pangalan ng suki',
        'Nasa backup file ang mga pangalan at utang. Ipadala lang sa sarili mo o sa pinagkakatiwalaan.',
        'I-backup',
      );
      if (!ok) return '';
      if (toPhone) {
        const name = await saveBackupToPhone(demo);
        return `Na-save sa phone: ${name}. Kung masira o mawala ang phone, mawawala rin ito.`;
      }
      await shareBackup(demo);
      return 'Nagawa ang backup. Tiyaking na-save ito sa labas ng phone.';
    });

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
      await restoreBackup(chosen);
      return `Na-restore ang ${chosen.demo ? 'DEMO' : 'totoong'} data (${Date.now() - started} ms).`;
    });

  const undo = () =>
    run(async () => {
      if (!(await confirm('Ibalik ang dati?', 'Babalik ang data bago ang huling restore.', 'Ibalik'))) return '';
      await undoRestore(info!.demo);
      return 'Naibalik na.';
    });

  const button = (label: string, onPress: () => void) => (
    <Pressable style={[styles.button, busy && styles.off]} disabled={busy} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>More</Text>
        {info?.demo && <Text style={styles.banner}>DEMO: gawa-gawang data</Text>}
        {info && (
          <>
            <Text style={styles.text}>Produkto: {info.products}</Text>
            <Text style={styles.text}>Huling backup: {info.lastBackupAt ? manilaDay(info.lastBackupAt) : 'wala pa'}</Text>
            {button('I-save sa phone', () => backup(info.demo, true))}
            {button('I-share ang backup (Drive, Messenger)', () => backup(info.demo, false))}
            {button('I-restore mula sa file', restore)}
            {info.canUndoRestore && button('Ibalik ang dati (bago ang restore)', undo)}
          </>
        )}
        <Text style={styles.text}>{busy ? 'Sandali lang...' : message}</Text>

        <Link href="/" style={styles.link}>
          Bumalik sa scan test
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 28, fontWeight: 'bold', color: '#000' },
  banner: { backgroundColor: '#ffd400', color: '#000', fontSize: 22, fontWeight: 'bold', padding: 12, textAlign: 'center' },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, paddingHorizontal: 12 },
  off: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  text: { fontSize: 18, color: '#000' },
  link: { fontSize: 18, color: '#0b5d1e', fontWeight: 'bold', paddingVertical: 16 },
});
