// Temporary screen for checking the demo data on the phone.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useStore } from '../src/db/StoreProvider';
import { clearDemo, loadDemo } from '../src/demo/phone';
import { summarize } from '../src/demo/summary';

type Summary = Awaited<ReturnType<typeof summarize>>;

export default function Demo() {
  const { store, isDemo, revision, changeData } = useStore();
  const [summary, setSummary] = useState<Summary>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSummary(undefined);
    if (isDemo) summarize(store, Date.now()).then(setSummary, (error) => setMessage(`Something went wrong: ${String(error)}`));
  }, [store, isDemo, revision]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage('Please wait...');
    try {
      const started = Date.now();
      await changeData(work);
      setMessage(`Done (${Date.now() - started} ms)`);
    } catch (error) {
      setMessage(`Something went wrong: ${String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  const loaded = isDemo;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.banner}>DEMO: made-up data</Text>

        <Pressable
          style={[styles.button, busy && styles.off]}
          disabled={busy}
          onPress={() => run(loaded ? clearDemo : loadDemo)}
        >
          <Text style={styles.buttonText}>{loaded ? 'Clear demo data' : 'Create demo data'}</Text>
        </Pressable>
        <Text style={styles.text}>{message}</Text>

        {summary && loaded && (
          <>
            <Text style={styles.text}>Products: {summary.products}</Text>
            <Text style={styles.text}>Days open: {summary.openDays}</Text>
            <Text style={styles.heading}>Running low</Text>
            {summary.runningOut.map((item) => (
              <Text key={item.name} style={styles.text}>
                {item.name}: {item.daysLeft === 0 ? 'out of stock' : `${item.daysLeft.toFixed(1)} days`}
              </Text>
            ))}
            <Text style={styles.heading}>Not enough data yet</Text>
            <Text style={styles.text}>{summary.notEnoughData.join(', ') || 'none'}</Text>
          </>
        )}
      </ScrollView>
    </View>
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
});
