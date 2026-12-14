/** A full-screen panel over the current screen, with large buttons. */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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

/** A short panel from the bottom. Tapping outside closes it. */
export function Drawer({
  title,
  onClose,
  children,
  footer,
  sticky,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Stays at the bottom while the rest scrolls. */
  footer?: ReactNode;
  /** With a footer: which children stay at the top while their items scroll. */
  sticky?: number[];
}) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.shade}>
        <Pressable accessibilityLabel="Close panel" style={styles.outside} onPress={onClose} />
        <View style={styles.drawer}>
          <SafeAreaView edges={['bottom']} style={styles.shrink}>
            {footer ? (
              <>
                <Text style={[styles.drawerTitle, styles.fixedTitle]}>{title}</Text>
                <ScrollView
                  style={styles.shrink}
                  contentContainerStyle={styles.list}
                  stickyHeaderIndices={sticky}
                  keyboardShouldPersistTaps="handled"
                >
                  {children}
                </ScrollView>
                <View style={styles.footer}>{footer}</View>
              </>
            ) : (
              <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Text style={styles.drawerTitle}>{title}</Text>
                {children}
              </ScrollView>
            )}
          </SafeAreaView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(16,26,20,0.4)' },
  outside: { flex: 1, minHeight: 48 },
  drawer: { maxHeight: '85%', backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  shrink: { flexShrink: 1 },
  drawerTitle: { fontSize: 18, fontWeight: 'bold', color: colors.ink },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.l, gap: space.s },
  fixedTitle: { paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.s },
  list: { paddingHorizontal: space.l, paddingBottom: space.s, gap: space.s },
  footer: { paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: space.l, gap: space.s },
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
