/** The frame of every tab: title and content. */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from './Text';
import { colors } from './theme';


export function Screen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {!!title && <Text style={styles.title}>{title}</Text>}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.ink, paddingHorizontal: 16, paddingVertical: 8 },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
});
