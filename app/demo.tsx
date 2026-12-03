// Temporary screen for checking the demo data on the phone.
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { clearDemo, loadDemo, readDemo } from '../src/demo/phone';

type Summary = Awaited<ReturnType<typeof readDemo>>;

export default function Demo() {
  const [summary, setSummary] = useState<Summary>();
  const [message, setMessage] = useState('Binubuksan...');
  const [busy, setBusy] = useState(true);

  async function run(work?: () => Promise<void>) {
    setBusy(true);
    setMessage('Sandali lang...');
    try {
      const started = Date.now();
      await work?.();
      const took = Date.now() - started;
      setSummary(await readDemo());
      setMessage(work ? `Tapos na (${took} ms)` : '');
    } catch (error) {
      setMessage(`May mali: ${String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    run();
  }, []);

  const loaded = (summary?.products ?? 0) > 0;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.banner}>DEMO: gawa-gawang data</Text>

        <Pressable
          style={[styles.button, busy && styles.off]}
          disabled={busy}
          onPress={() => run(loaded ? clearDemo : loadDemo)}
        >
          <Text style={styles.buttonText}>{loaded ? 'Burahin ang demo' : 'Gumawa ng demo'}</Text>
        </Pressable>
        <Text style={styles.text}>{message}</Text>

        {summary && loaded && (
          <>
            <Text style={styles.text}>Produkto: {summary.products}</Text>
            <Text style={styles.text}>Araw na bukas: {summary.openDays}</Text>
            <Text style={styles.heading}>Paubos na</Text>
            {summary.runningOut.map((item) => (
              <Text key={item.name} style={styles.text}>
                {item.name}: {item.daysLeft === 0 ? 'ubos na' : `${item.daysLeft.toFixed(1)} araw`}
              </Text>
            ))}
            <Text style={styles.heading}>Kulang pa ang data</Text>
            <Text style={styles.text}>{summary.notEnoughData.join(', ') || 'wala'}</Text>
          </>
        )}

        <Link href="/" style={styles.link}>
          Bumalik sa scan test
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16, gap: 10 },
  banner: { backgroundColor: '#ffd400', color: '#000', fontSize: 22, fontWeight: 'bold', padding: 12, textAlign: 'center' },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8 },
  off: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  heading: { fontSize: 22, fontWeight: 'bold', color: '#000', marginTop: 8 },
  text: { fontSize: 18, color: '#000' },
  link: { fontSize: 18, color: '#0b5d1e', fontWeight: 'bold', paddingVertical: 16 },
});
