/** A question or small form in the middle of the screen, over a dimmed background. */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Press } from './Press';
import { Text } from './Text';
import { colors, height, space } from './theme';

type Props = {
  title: string;
  yes: string;
  danger?: boolean;
  onYes: () => void;
  onNo: () => void;
  children?: ReactNode;
};

export function Popup({ title, yes, danger, onYes, onNo, children }: Props) {
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onNo}>
      <KeyboardAvoidingView behavior="padding" style={styles.shade}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onNo} />
        <View style={styles.box} accessibilityViewIsModal>
          <Text style={styles.title}>{title}</Text>
          {children}
          <View style={styles.buttons}>
            <Press accessibilityRole="button" style={[styles.button, styles.no]} onPress={onNo}>
              <Text style={styles.noText}>Cancel</Text>
            </Press>
            <Press accessibilityRole="button" style={[styles.button, danger && styles.danger]} onPress={onYes}>
              <Text style={styles.yesText}>{yes}</Text>
            </Press>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(15,25,22,0.55)' },
  box: { backgroundColor: colors.background, borderRadius: 24, padding: space.xl, gap: space.m },
  title: { fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: space.s },
  button: { flex: 1, minHeight: height.main, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.green, paddingHorizontal: space.s },
  no: { backgroundColor: colors.tint },
  danger: { backgroundColor: colors.danger },
  noText: { fontSize: 16, fontWeight: 'bold', color: colors.greenDeep, textAlign: 'center' },
  yesText: { fontSize: 16, fontWeight: 'bold', color: colors.paper, textAlign: 'center' },
});
