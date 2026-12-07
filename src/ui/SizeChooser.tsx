/** Pick a size, or for loose goods any weight or peso amount. */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Store } from '../db/store';
import type { Kind } from '../logic/cart';
import { formatPeso, parsePeso } from '../logic/money';
import { parseQty } from '../logic/productForm';
import { optionForAmount, optionForQuantity, type SellOption } from '../logic/selling';
import { Text, TextInput } from './Text';
import { colors, height, radius } from './theme';

export type SellUnit = Awaited<ReturnType<Store['listSellUnits']>>[number];

type Props = {
  /** Every size of one product that has a price. */
  units: SellUnit[];
  onChoose: (option: SellOption, kind: Kind) => void;
  /** Why the person is being asked, when that is not obvious. */
  note?: string;
  onClose: () => void;
};

export function SizeChooser({ units, note, onChoose, onClose }: Props) {
  const [kilos, setKilos] = useState('');
  const [pesos, setPesos] = useState('');
  const [message, setMessage] = useState('');
  const options = units.map(({ label, baseQty, priceCentavos }) => ({ label, baseQty, priceCentavos }));
  const perKilo = units[0].baseUnit === 'gram' ? options.find((option) => option.baseQty === 1000) : undefined;

  function choose(kind: Kind, work: () => SellOption) {
    try {
      const option = work();
      // Typing the amount of a priced size is the same as tapping it.
      onChoose(option, options.includes(option) ? 'size' : kind);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  const byWeight = () => {
    const grams = parseQty(kilos, 'gram');
    if (!grams) throw new Error('Enter the kilos, such as 0.75 or 3/4');
    const option = optionForQuantity(options, perKilo!, grams);
    return options.includes(option) ? option : { ...option, label: `${grams / 1000} kilo` };
  };

  const byAmount = () => {
    const centavos = parsePeso(pesos);
    if (!centavos) throw new Error('Enter the peso amount');
    return optionForAmount(options, perKilo!, centavos);
  };

  const custom = (kind: Kind, label: string, value: string, onChange: (text: string) => void, work: () => SellOption) => (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={value}
        onChangeText={(text) => {
          onChange(text);
          setMessage('');
        }}
        keyboardType="decimal-pad"
      />
      <Pressable accessibilityRole="button" accessibilityLabel={`Add ${label}`} style={styles.add} onPress={() => choose(kind, work)}>
        <Text style={styles.addText}>Add</Text>
      </Pressable>
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{units[0].name}</Text>
          {!!note && <Text style={styles.warning}>{note}</Text>}
          {options.map((option) => (
            <Pressable key={`${option.label}${option.baseQty}`} accessibilityRole="button" style={styles.size} onPress={() => onChoose(option, 'size')}>
              <Text style={styles.sizeText}>
                {option.label} · {formatPeso(option.priceCentavos)}
              </Text>
            </Pressable>
          ))}
          {perKilo && custom('kilos', 'Other kilos', kilos, setKilos, byWeight)}
          {perKilo && custom('pesos', 'Peso amount', pesos, setPesos, byAmount)}
          {!!message && <Text style={styles.warning}>{message}</Text>}
          <Pressable accessibilityRole="button" style={styles.close} onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.ink },
  size: { minHeight: 60, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  sizeText: { color: colors.paper, fontSize: 16, fontWeight: 'bold' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
  add: { minWidth: 88, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  addText: { color: colors.paper, fontSize: 16, fontWeight: 'bold' },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
  close: { minHeight: height.main, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: colors.green, borderRadius: radius.s },
  closeText: { color: colors.green, fontSize: 16, fontWeight: 'bold' },
});
