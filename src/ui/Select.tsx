/** A dropdown: the choices open in a panel from the bottom. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { cards } from './cards';
import { Press } from './Press';
import { Drawer } from './Sheet';
import { Text } from './Text';
import { colors } from './theme';

type Props<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  /** Just the box, for beside a search field. The label names the panel. */
  compact?: boolean;
};

export function Select<T extends string>({ label, value, options, onChange, compact }: Props<T>) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value)?.label ?? '';
  return (
    <View style={styles.box}>
      {!compact && <Text style={cards.sub}>{label}</Text>}
      <Press accessibilityRole="button" accessibilityLabel={`${label}: ${chosen}`} style={[styles.field, compact && styles.compact]} onPress={() => setOpen(true)}>
        <Text style={cards.name} numberOfLines={1}>
          {chosen}
        </Text>
        <Ionicons name="chevron-down" size={20} color={colors.muted} />
      </Press>
      {open && (
        <Drawer title={label} onClose={() => setOpen(false)}>
          <View style={cards.card}>
            {options.map((option, index) => (
              <Press
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: option.value === value }}
                style={[cards.row, index > 0 && cards.divide]}
                onPress={() => {
                  setOpen(false);
                  onChange(option.value);
                }}
              >
                <Text style={[cards.name, cards.grow]}>{option.label}</Text>
                {option.value === value && <Ionicons name="checkmark" size={24} color={colors.green} />}
              </Press>
            ))}
          </View>
        </Drawer>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 4 },
  compact: { gap: 4, maxWidth: 136, borderColor: colors.line },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.field, borderRadius: 12, backgroundColor: colors.paper },
});
