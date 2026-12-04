/** The frame of every tab: title, and the DEMO warning when it applies. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '../db/StoreProvider';

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const { isDemo } = useStore();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <Text style={styles.title}>{title}</Text>
      {isDemo && <Text style={styles.banner}>DEMO: gawa-gawang data</Text>}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: 'bold', color: '#000', paddingHorizontal: 16, paddingVertical: 8 },
  banner: { backgroundColor: '#ffd400', color: '#000', fontSize: 18, fontWeight: 'bold', padding: 8, textAlign: 'center' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
});
