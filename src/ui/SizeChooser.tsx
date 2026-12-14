/** Pick a size. Loose goods: type the kilos or pesos and the price is worked out. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import type { Kind } from '../logic/cart';
import { formatPeso, parsePeso } from '../logic/money';
import { parseQty } from '../logic/productForm';
import { optionForAmount, optionForQuantity, type SellOption } from '../logic/selling';
import { cards } from './cards';
import { Press } from './Press';
import { BigButton, Drawer } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, digits, radius, space } from './theme';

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
  const [by, setBy] = useState<'kilos' | 'pesos'>('kilos');
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  const options = units.map(({ label, baseQty, priceCentavos, pool }) => ({ label, baseQty, priceCentavos, ...(pool && { pool }) }));
  const perKilo = units[0].baseUnit === 'gram' ? options.find((option) => option.baseQty === 1000) : undefined;
  const label = by === 'kilos' ? 'Other kilos' : 'Peso amount';

  /** What the typed number would sell, or why it cannot. */
  function work(): SellOption {
    if (by === 'pesos') {
      const centavos = parsePeso(typed);
      if (!centavos) throw new Error('Enter the peso amount');
      return optionForAmount(options, perKilo!, centavos);
    }
    const grams = parseQty(typed, 'gram');
    if (!grams) throw new Error('Enter the kilos, such as 0.75 or 3/4');
    const option = optionForQuantity(options, perKilo!, grams);
    return options.includes(option) ? option : { ...option, label: `${grams / 1000} kilo` };
  }

  let preview: SellOption | null = null;
  if (perKilo && typed) {
    try {
      preview = work();
    } catch {
      preview = null;
    }
  }

  function add() {
    try {
      const option = work();
      // Typing the amount of a priced size is the same as tapping it.
      onChoose(option, options.includes(option) ? 'size' : by);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <Drawer title={units[0].name} onClose={onClose}>
      {!!note && <Text style={cards.warning}>{note}</Text>}
      {perKilo && (
        <>
          <View style={styles.two}>
            {(['kilos', 'pesos'] as const).map((way) => (
              <Press
                key={way}
                accessibilityRole="button"
                accessibilityState={{ selected: by === way }}
                style={[styles.way, by === way && styles.chosen]}
                onPress={() => {
                  setBy(way);
                  setTyped('');
                  setMessage('');
                }}
              >
                <Text style={[styles.wayText, by === way && styles.chosenText]}>{way === 'kilos' ? 'By kilo' : 'By pesos'}</Text>
              </Press>
            ))}
          </View>
          <TextInput
            accessibilityLabel={label}
            placeholder={by === 'kilos' ? 'How many kilos?' : 'How many pesos?'}
            style={styles.input}
            value={typed}
            keyboardType="decimal-pad"
            onChangeText={(text) => {
              setTyped(text);
              setMessage('');
            }}
          />
          <Text style={styles.price}>
            {by === 'kilos'
              ? formatPeso(preview?.priceCentavos ?? 0)
              : `About ${(preview?.baseQty ?? 0) / 1000} kilo`}
          </Text>
          <Press accessibilityRole="button" accessibilityLabel={`Add ${label}`} style={styles.add} onPress={add}>
            <Text style={styles.chosenText}>Add</Text>
          </Press>
        </>
      )}
      {/* The priced sizes add with one tap. */}
      <View style={styles.sizes}>
        {options.map((option) => (
          <Press key={`${option.label}${option.baseQty}`} accessibilityRole="button" style={styles.size} onPress={() => onChoose(option, 'size')}>
            <Text style={styles.sizeText}>
              {option.label} · {formatPeso(option.priceCentavos)}
            </Text>
          </Press>
        ))}
      </View>
      {!!message && <Text style={cards.warning}>{message}</Text>}
      <BigButton plain label="Cancel" onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  two: { flexDirection: 'row', gap: space.xs, padding: space.xs, backgroundColor: colors.paper, borderRadius: radius.s },
  way: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s - 4 },
  wayText: { fontSize: 14, fontWeight: 'bold', color: colors.muted },
  chosen: { backgroundColor: colors.green },
  chosenText: { fontSize: 16, fontWeight: 'bold', color: colors.paper },
  input: { minHeight: 64, textAlign: 'center', fontSize: 22, fontWeight: 'bold', backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.field, borderRadius: radius.m },
  price: { fontSize: 30, lineHeight: 40, fontWeight: '800', textAlign: 'center', ...digits },
  add: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  size: { flexGrow: 1, minWidth: '30%', minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s, backgroundColor: colors.tint, borderRadius: radius.s },
  sizeText: { fontSize: 14, fontWeight: 'bold', color: colors.greenDeep, ...digits },
});
