/**
 * The stock of one product. Counted items: what the family took, or the number
 * that is really there. Checked items: running low or out.
 */
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Mark, Store } from '../db/store';
import { parseQty } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { cards } from './cards';
import { Label } from './Label';
import { Press } from './Press';
import { BigButton, Drawer } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, space } from './theme';

type Props = {
  store: Store;
  product: { id: string; name: string; baseUnit: 'piece' | 'gram'; stock: number; tracking?: string | null; mark?: string | null };
  onSaved: () => void;
  onClose: () => void;
};

const MARKS: [Mark, string][] = [
  ['ok', 'Still enough'],
  ['low', 'Running low'],
  ['out', 'Out'],
];

export function CountDrawer({ store, product, onSaved, onClose }: Props) {
  const [seen, setSeen] = useState('');
  const [took, setTook] = useState(1);
  const [kilos, setKilos] = useState('');
  const [message, setMessage] = useState('');
  const saving = useRef(false);
  const loose = product.baseUnit === 'gram';
  const question = loose ? 'How many kilos do you see?' : 'How many pieces do you see?';

  /** Saves once, however fast it is tapped. */
  async function once(work: () => Promise<unknown>) {
    if (saving.current) return;
    saving.current = true;
    try {
      await work();
      onSaved();
    } catch (error) {
      saving.current = false;
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  if (product.tracking === 'check') {
    const now = product.mark ?? 'ok';
    return (
      <Drawer title={product.name} onClose={onClose}>
        <Text style={cards.sub}>No number is kept. Tap what you see.</Text>
        {MARKS.map(([mark, label]) => (
          <BigButton key={mark} plain={now !== mark} label={label} onPress={() => once(() => store.markStock(product.id, mark))} />
        ))}
        {!!message && <Text style={cards.tag}>{message}</Text>}
        <BigButton plain label="Cancel" onPress={onClose} />
      </Drawer>
    );
  }

  function save() {
    const qty = parseQty(seen, product.baseUnit);
    if (qty === null) return setMessage('Type what you see');
    once(() => store.recordCount(product.id, qty, 'Counted'));
  }

  function takeHome() {
    const qty = loose ? parseQty(kilos, 'gram') : took;
    if (!qty) return setMessage('Type how much you took');
    once(() => store.takeHome(product.id, qty));
  }

  const step = (label: string, sign: string, by: number) => (
    <Press accessibilityRole="button" accessibilityLabel={label} style={styles.step} onPress={() => setTook(Math.max(1, took + by))}>
      <Text style={styles.sign}>{sign}</Text>
    </Press>
  );

  return (
    <Drawer title={product.name} onClose={onClose}>
      <Text style={cards.sub}>
        {product.stock < 0 ? 'The app is not sure how many are left.' : `The app shows ${formatStock(product.stock, product.baseUnit)}.`}
      </Text>
      {loose ? (
        <>
          <Label text="Took for home (kilos)" />
          <TextInput accessibilityLabel="Took for home (kilos)" style={cards.field} value={kilos} onChangeText={setKilos} keyboardType="decimal-pad" />
        </>
      ) : (
        <View style={styles.took}>
          <Text style={cards.name}>Took for home</Text>
          <View style={styles.stepper}>
            {step('Less', '−', -1)}
            <Text style={cards.name}>{took}</Text>
            {step('More', '+', 1)}
          </View>
        </View>
      )}
      <BigButton label="Save what we took" onPress={takeHome} />
      <Label text={question} />
      <TextInput accessibilityLabel={question} style={cards.field} value={seen} onChangeText={setSeen} keyboardType="decimal-pad" />
      {!!message && <Text style={cards.tag}>{message}</Text>}
      <BigButton plain label="Save count" onPress={save} />
      <BigButton plain label="Cancel" onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  took: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: 12 },
  sign: { fontSize: 22, fontWeight: 'bold', color: colors.greenDeep },
});
