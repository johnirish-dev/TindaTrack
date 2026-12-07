/** A full-screen panel over the current screen, with large buttons. */
import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Press } from './Press';
import { colors, height, radius, space } from './theme';
import { Text } from './Text';

export function BigButton(props: { label: string; onPress: () => void; plain?: boolean; disabled?: boolean }) {
  return (
    <Press
      accessibilityRole="button"
      disabled={props.disabled}
      accessibilityState={{ disabled: props.disabled }}
      style={[styles.button, props.plain && styles.plain]}
      onPress={props.onPress}
    >
      <Text style={[styles.text, props.plain && styles.plainText]}>{props.label}</Text>
    </Press>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{title}</Text>
          {children}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.s },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.ink },
  button: {
    minHeight: height.other,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: radius.s,
    paddingHorizontal: space.l,
  },
  plain: { backgroundColor: colors.tint },
  text: { color: colors.paper, fontSize: 16, fontWeight: 'bold', textAlign: 'center' },
  plainText: { color: colors.greenDeep },
});
