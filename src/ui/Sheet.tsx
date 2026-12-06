/** A full-screen panel over the current screen, with large buttons. */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function BigButton(props: { label: string; onPress: () => void; plain?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      accessibilityState={{ disabled: props.disabled }}
      style={[styles.button, props.plain && styles.plain, props.disabled && styles.off]}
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
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 26, fontWeight: 'bold', color: '#000' },
  button: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, paddingHorizontal: 16 },
  plain: { backgroundColor: '#fff', borderWidth: 2, borderColor: '#0b5d1e' },
  off: { opacity: 0.4 },
  text: { color: '#fff', fontSize: 19, fontWeight: 'bold', textAlign: 'center' },
  plainText: { color: '#0b5d1e' },
});
