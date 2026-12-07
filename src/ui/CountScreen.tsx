/** Count what is really on the shelf; the difference is saved as a count entry. */
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { oddAmount, parseQty } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { confirm } from './confirm';
import { PickProduct } from './PickProduct';
import { BigButton } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

type Row = { productId: string; name: string; baseUnit: 'piece' | 'gram'; expected: number; typed: string };

const REASON = 'Stock count';

/** "+2", "-3" or "same", in the way stock is shown. */
function differenceText(row: Row): string {
  const counted = parseQty(row.typed, row.baseUnit);
  if (counted === null) return '';
  const diff = counted - row.expected;
  if (diff === 0) return 'Matches the app';
  return `${diff > 0 ? '+' : '-'}${formatStock(Math.abs(diff), row.baseUnit)} compared with the app`;
}

export function CountScreen({ store, onDone }: { store: Store; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(0);
  /** The item picked last, which the camera screen asks about. */
  const [lastId, setLastId] = useState('');
  const now = useRef<Row[]>([]);
  const saving = useRef(false);

  const keep = (next: Row[]) => {
    now.current = next;
    setRows(next);
    setMessage('');
  };

  async function pick(productId: string): Promise<string> {
    setLastId(productId);
    if (now.current.some((row) => row.productId === productId)) {
      setMessage('Already in the list');
      return 'Already in the list';
    }
    const product = await store.getProduct(productId);
    keep([
      ...now.current,
      { productId, name: product.name, baseUnit: product.baseUnit, expected: product.inventory.qty, typed: '' },
    ]);
    return `Added ${product.name}`;
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      const counted = now.current.filter((row) => row.typed.trim());
      if (!counted.length) throw new Error('Type the number you counted');
      for (const row of counted) {
        if (parseQty(row.typed, row.baseUnit) === null) throw new Error(`The count for ${row.name} is not valid`);
      }
      const odd = counted
        .map((row) => oddAmount({ baseUnit: row.baseUnit, lowStockQty: parseQty(row.typed, row.baseUnit)!, units: [], name: '', category: '' }))
        .find(Boolean);
      if (odd && !(await confirm('Check the amount', odd, 'Yes, save'))) return;
      for (const row of counted) await store.recordCount(row.productId, parseQty(row.typed, row.baseUnit)!, REASON);
      keep(now.current.filter((row) => !row.typed.trim()));
      setSaved((before) => before + counted.length);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      saving.current = false;
    }
  }

  const type = (productId: string, typed: string) =>
    keep(now.current.map((r) => (r.productId === productId ? { ...r, typed } : r)));

  const last = rows.find((row) => row.productId === lastId);

  const field = (row: Row, label: string) => (
    <TextInput
      accessibilityLabel={label}
      style={styles.input}
      value={row.typed}
      placeholder={row.baseUnit === 'gram' ? 'Kilos counted' : 'Pieces counted'}
      placeholderTextColor={colors.muted}
      keyboardType="decimal-pad"
      onChangeText={(typed) => type(row.productId, typed)}
    />
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PickProduct
          store={store}
          onPick={(id) => pick(id)}
          onCamera={
            last && (
              <View style={styles.card}>
                <Text style={styles.name}>{last.name}</Text>
                {field(last, `Count for ${last.name}`)}
                {!!differenceText(last) && <Text style={styles.text}>{differenceText(last)}</Text>}
              </View>
            )
          }
        />
        {rows.map((row) => (
          <View key={row.productId} style={styles.card}>
            <Text style={styles.name}>{row.name}</Text>
            <Text style={styles.text}>The app shows {row.expected < 0 ? 'less than zero' : formatStock(row.expected, row.baseUnit)}</Text>
            {field(row, `Counted ${row.name}`)}
            {!!differenceText(row) && <Text style={styles.text}>{differenceText(row)}</Text>}
            <BigButton plain label="Remove" onPress={() => keep(now.current.filter((r) => r.productId !== row.productId))} />
          </View>
        ))}
        {!!message && <Text style={styles.warning}>{message}</Text>}
        {saved > 0 && <Text style={styles.done}>Saved {saved} {saved === 1 ? 'count' : 'counts'}.</Text>}
      </ScrollView>
      <View style={styles.bar}>
        <BigButton label="Save counts" disabled={!rows.length} onPress={save} />
        <BigButton plain label="Done" onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: 12, paddingBottom: 16 },
  card: { gap: 8, backgroundColor: colors.paper, borderRadius: radius.m, padding: 10 },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 10, fontSize: 16, color: colors.ink },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
  done: { fontSize: 16, fontWeight: 'bold', color: colors.green },
  bar: { gap: 8, paddingVertical: 8, borderTopWidth: 2, borderColor: colors.ink },
});
