/**
 * The shortest way to add a scanned item: name, price, and how it is sold.
 * Everything else can be filled in later by editing the product.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';

import type { Store } from '../db/store';
import { emptyForm, oddAmount, toProduct, type BaseUnit } from '../logic/productForm';
import { confirm } from './confirm';

type Props = {
  store: Store;
  barcode: string;
  onDone: (productId: string) => void;
  /** Set while restocking: the restock itself adds the stock. */
  noStock?: boolean;
};

export function QuickAdd({ store, barcode, onDone, noStock }: Props) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [paid, setPaid] = useState('');
  const [paidFor, setPaidFor] = useState('');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('piece');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const loose = baseUnit === 'gram';

  async function save() {
    setBusy(true);
    try {
      const form = emptyForm(baseUnit);
      const product = toProduct({ ...form, name, stock, paid, paidFor, sizes: [{ ...form.sizes[0], price, barcode }] });
      const question = oddAmount(product);
      if (question && !(await confirm('Check the amount', question, 'Yes, save'))) return setBusy(false);
      onDone(await store.addProduct(product));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  const field = (label: string, value: string, onChange: (text: string) => void, decimal = false) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        value={value}
        onChangeText={(text) => {
          onChange(text);
          setMessage('');
        }}
        keyboardType={decimal ? 'decimal-pad' : 'default'}
        autoCorrect={false}
      />
    </>
  );

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.label}>New barcode: {barcode}</Text>
      {field('Name', name, setName)}
      {(['piece', 'gram'] as BaseUnit[]).map((unit) => (
        <Pressable
          key={unit}
          accessibilityRole="button"
          accessibilityState={{ selected: unit === baseUnit }}
          style={[styles.choice, unit === baseUnit && styles.chosen]}
          onPress={() => setBaseUnit(unit)}
        >
          <Text style={[styles.choiceText, unit === baseUnit && styles.chosenText]}>
            {unit === 'piece' ? 'Per piece' : 'Loose (by kilo)'}
          </Text>
        </Pressable>
      ))}
      {field(loose ? 'Price for 1 kilo' : 'Price', price, setPrice, true)}
      {!noStock && field(loose ? 'Stock now (kilo, optional)' : 'Stock now (pieces, optional)', stock, setStock, true)}
      {!noStock && field('Total amount paid (optional)', paid, setPaid, true)}
      {!noStock && field(loose ? 'For how many kilos' : 'For how many pieces', paidFor, setPaidFor, true)}
      {!!message && <Text style={styles.warning}>{message}</Text>}
      <Pressable accessibilityRole="button" style={styles.save} disabled={busy} onPress={save}>
        <Text style={styles.chosenText}>Save</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  label: { fontSize: 18, color: '#000' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 20, color: '#000' },
  choice: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#0b5d1e', borderRadius: 8 },
  chosen: { backgroundColor: '#0b5d1e' },
  choiceText: { fontSize: 18, fontWeight: 'bold', color: '#0b5d1e' },
  chosenText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  warning: { fontSize: 18, fontWeight: 'bold', color: '#b00020' },
  save: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8 },
});
