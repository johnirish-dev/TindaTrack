/** A full-screen panel over the current screen, with large buttons. */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, pressedStyle, radius, space } from './theme';

export function BigButton(props: { label: string; onPress: () => void; plain?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      accessibilityState={{ disabled: props.disabled }}
      style={({ pressed }) => [
        styles.button,
        props.plain && styles.plain,
        props.disabled && styles.off,
        pressed && pressedStyle,
      ]}
      onPress={props.onPress}
    >
      <Text style={[styles.text, props.plain && styles.plainText]}>{props.label}</Text>
    </Pressable>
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
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { padding: space.l, gap: space.m },
  title: { fontSize: 26, fontWeight: 'bold', color: colors.ink },
  button: {
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: radius.s,
    paddingHorizontal: space.l,
  },
  plain: { backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.green },
  off: { opacity: 0.4 },
  text: { color: colors.paper, fontSize: 19, fontWeight: 'bold', textAlign: 'center' },
  plainText: { color: colors.green },
});
