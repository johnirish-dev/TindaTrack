/** A tab's title with its main action beside it. */
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Press } from './Press';
import { Text } from './Text';
import { colors, height, space, text } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Header({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.top}>
      <Text style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

export function HeaderAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Press accessibilityRole="button" style={styles.action} onPress={onPress}>
      <Ionicons name={icon} size={20} color={colors.greenDeep} />
      <Text style={styles.actionText}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', minHeight: height.other, marginBottom: space.s },
  title: { flex: 1, fontSize: 22, fontWeight: 'bold' },
  action: { flexDirection: 'row', gap: space.s, alignItems: 'center', minHeight: height.other, paddingHorizontal: space.m },
  actionText: { fontSize: text.small, fontWeight: '600', color: colors.greenDeep },
});
