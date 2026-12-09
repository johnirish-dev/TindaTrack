/** Stock that is not bought: a harvest, or something made from another item. */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import type { Store } from '../db/store';
import { parseQty, qtyText } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { manilaDay } from '../logic/time';
import { cards } from './cards';
import { confirm } from './confirm';
import { Label } from './Label';
import { BigButton, Drawer } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

type Product = Awaited<ReturnType<Store['outlook']>>[number];
type Batch = Awaited<ReturnType<Store['lastBatch']>>;

type Props = { store: Store; productId: string; onSaved: () => void; onClose: () => void };

export function StockInDrawer({ store, productId, onSaved, onClose }: Props) {
  const [products, setProducts] = useState<Product[]>([]);
  const [fromId, setFromId] = useState<string | null>(null);
  const [last, setLast] = useState<Batch>();
  const [used, setUsed] = useState('1');
  const [made, setMade] = useState('');
  const [typed, setTyped] = useState(false);
  const [message, setMessage] = useState('');
  const saving = useRef(false);
  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  useEffect(() => {
    (async () => {
      const all = await store.outlook();
      const batch = await store.lastBatch(productId);
      setProducts(all);
      setLast(batch);
      const product = all.find((p) => p.id === productId);
      setFromId(product?.madeFrom && all.some((p) => p.id === product.madeFrom) ? product.madeFrom : null);
    })().catch(say);
  }, [store, productId]);

  const product = products.find((p) => p.id === productId);
  if (!product) return null;
  const making = product.source === 'made';
  const from = products.find((p) => p.id === fromId);
  /** What came out of one unit last time, to fill in the next. */
  const rate = from && last?.usedQty ? last.qty / last.usedQty : null;
  const usedQty = from ? parseQty(used, from.baseUnit) : null;
  const shownMade = typed || !rate || !usedQty ? made : qtyText(Math.round(rate * usedQty), product.baseUnit);

  async function save() {
    const madeQty = parseQty(making ? shownMade : made, product!.baseUnit);
    if (making && !from) return setMessage('Choose what it is made from');
    if (!madeQty || (making && !usedQty)) return setMessage('Type how many');
    if (saving.current) return;
    saving.current = true;
    try {
      if (making) await store.makeProduct({ productId, fromId: from!.id, usedQty: usedQty!, madeQty });
      else await store.addHarvest(productId, madeQty);
      onSaved();
    } catch (error) {
      saving.current = false;
      say(error);
    }
  }

  async function undo() {
    const ok = await confirm('Undo the last one?', `${formatStock(last!.qty, product!.baseUnit)} on ${manilaDay(last!.at)} will be taken back.`, 'Undo', true);
    if (ok) await store.undoBatch(last!.batchId, 'Wrong entry').then(onSaved, say);
  }

  const box = (name: string, value: string, set: (text: string) => void) => (
    <>
      <Label text={name} required />
      <TextInput
        accessibilityLabel={name}
        style={cards.field}
        value={value}
        keyboardType="decimal-pad"
        selectTextOnFocus
        onChangeText={(text) => {
          set(text);
          setMessage('');
        }}
      />
    </>
  );
  const unit = (p: Product) => (p.baseUnit === 'gram' ? 'Kilos' : 'Pieces');

  return (
    <Drawer title={making ? `Make ${product.name}` : `Add harvest: ${product.name}`} onClose={onClose}>
      {making && !from && (
        <>
          <Text style={cards.sub}>What is it made from?</Text>
          <ScrollView style={styles.picker} nestedScrollEnabled>
            {products
              .filter((p) => p.id !== productId)
              .map((p, index) => (
                <Pressable key={p.id} accessibilityRole="button" style={[cards.row, index > 0 && cards.divide]} onPress={() => setFromId(p.id)}>
                  <Text style={cards.name}>{p.name}</Text>
                </Pressable>
              ))}
          </ScrollView>
        </>
      )}
      {making && from && (
        <>
          {box(`${unit(from)} of ${from.name} used`, used, setUsed)}
          <Text style={cards.sub}>In stock: {formatStock(from.stock, from.baseUnit)}</Text>
          {box(`${unit(product)} made`, shownMade, (text) => {
            setTyped(true);
            setMade(text);
          })}
          <BigButton plain label={`Not made from ${from.name}`} onPress={() => setFromId(null)} />
        </>
      )}
      {!making && box(`${unit(product)} picked`, made, setMade)}
      {!!message && <Text style={cards.tag}>{message}</Text>}
      <BigButton label="Save" onPress={save} />
      {last && <BigButton plain label={`Undo last: ${formatStock(last.qty, product.baseUnit)}`} onPress={undo} />}
      <BigButton plain label="Cancel" onPress={onClose} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  picker: { maxHeight: 224, backgroundColor: colors.paper, borderRadius: radius.m },
});
