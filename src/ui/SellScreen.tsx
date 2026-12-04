/** Benta: build a sale by scanning, searching or tapping a button. */
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Store } from '../db/store';
import { addToCart, cartTotal, keyOf, readCart, refreshCart, setCount, type CartLine, type Kind } from '../logic/cart';
import { formatPeso } from '../logic/money';
import type { SellOption } from '../logic/selling';
import { BarcodeScanner } from './BarcodeScanner';
import { confirm } from './confirm';
import { QuickAdd } from './QuickAdd';
import { SizeChooser, type SellUnit } from './SizeChooser';

const CART = 'cart';

/** The number of one line, which can be typed over. */
function Count({ line, onChange }: { line: CartLine; onChange: (count: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <TextInput
      accessibilityLabel={`How many ${line.name} ${line.label}`}
      style={styles.count}
      value={typed ?? String(line.count)}
      keyboardType="number-pad"
      selectTextOnFocus
      maxLength={4}
      onChangeText={(text) => {
        const digits = text.replace(/\D/g, '');
        setTyped(digits);
        if (Number(digits) > 0) onChange(Number(digits));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** focusKey changes whenever the screen should read the products again. */
export function SellScreen({ store, focusKey }: { store: Store; focusKey: number }) {
  const [units, setUnits] = useState<SellUnit[]>([]);
  const [cart, setCart] = useState<CartLine[] | null>(null);
  const [search, setSearch] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [camera, setCamera] = useState(false);
  /** The product whose sizes are being chosen, and a barcode that is new. */
  const [choosing, setChoosing] = useState<{ productId: string; note?: string } | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  // The latest values, for work that finishes after a scan.
  const cartNow = useRef<CartLine[]>([]);
  const unitsNow = useRef<SellUnit[]>([]);

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  function keep(next: CartLine[]) {
    cartNow.current = next;
    setCart(next);
    store.setSetting(CART, JSON.stringify(next)).catch(say);
  }

  async function load() {
    const found = await store.listSellUnits();
    const saved = await store.getSetting(CART);
    unitsNow.current = found;
    const fresh = refreshCart(readCart(saved), found);
    setUnits(found);
    keep(fresh.cart);
    if (fresh.removed.length) {
      setMessage(`Removed from the sale, its size or price changed: ${fresh.removed.join(', ')}`);
    }
  }

  useEffect(() => {
    load().catch(say);
  }, [store, focusKey]);

  const sizesOf = (productId: string) => unitsNow.current.filter((unit) => unit.productId === productId);

  function add(productId: string, option: SellOption, kind: Kind = 'size') {
    keep(addToCart(cartNow.current, productId, sizesOf(productId)[0].name, option, kind));
    setChoosing(null);
    setSearch('');
    setMessage('');
  }

  /** Adds right away when there is only one thing it could mean. */
  function pick(productId: string) {
    const sizes = sizesOf(productId);
    if (!sizes.length) return setMessage('This product has no selling price');
    if (sizes.length === 1 && sizes[0].baseUnit === 'piece') return add(productId, sizes[0]);
    setChoosing({ productId });
  }

  async function scanned(barcode: string) {
    setCamera(false);
    setMessage('');
    try {
      const found = await store.findByBarcode(barcode);
      if (!found) return setNewCode(barcode);
      const unit = unitsNow.current.find((u) => u.unitId === found.unitId);
      // A box that is only bought: never sell something else without asking.
      if (!unit) {
        if (!sizesOf(found.productId).length) return setMessage('This product has no selling price');
        return setChoosing({ productId: found.productId, note: 'This barcode has no selling price. Choose a size.' });
      }
      if (unit.baseUnit === 'gram') return pick(unit.productId);
      // A scan adds once; more of the same is set with + or by typing.
      if (cartNow.current.some((line) => line.key === keyOf(unit.productId, unit))) {
        return setMessage(`${unit.name} is already in the sale. Use + to add more.`);
      }
      add(unit.productId, unit);
    } catch (error) {
      say(error);
    }
  }

  async function quickAdded(productId: string) {
    setNewCode(null);
    try {
      await load();
      pick(productId);
    } catch (error) {
      say(error);
    }
  }

  const clear = async () => {
    if (await confirm('Clear the sale?', 'All items in this sale will be removed.', 'Clear')) keep([]);
  };

  if (!cart) return <Text style={styles.note}>{message || 'Please wait...'}</Text>;

  const wanted = search.trim().toLowerCase();
  const products = [...new Map(units.map((unit) => [unit.productId, unit])).values()];
  const results = wanted ? products.filter((p) => p.name.toLowerCase().includes(wanted)).slice(0, 8) : [];
  // Loose goods always have a button; other items only when switched on.
  const buttons = [
    ...products.filter((p) => p.baseUnit === 'gram'),
    ...units.filter((u) => u.baseUnit === 'piece' && u.quickButton),
  ];

  const tile = (key: string, title: string, detail: string, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="button" style={styles.tile} onPress={onPress}>
      <Text style={styles.tileText}>{title}</Text>
      <Text style={styles.tileDetail}>{detail}</Text>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" style={styles.main} onPress={() => setCamera(true)}>
          <Text style={styles.mainText}>Scan</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name"
          placeholderTextColor="#555"
          autoCorrect={false}
        />
        <View style={styles.tiles}>
          {results.map((p) => tile(p.productId, p.name, 'Add', () => pick(p.productId)))}
        </View>
        {!!message && <Text style={styles.warning}>{message}</Text>}

        {cart.map((line) => (
          <View key={line.key} style={styles.line}>
            <View style={styles.grow}>
              <Text style={styles.name}>{line.name}</Text>
              <Text style={styles.note}>
                {line.label} · {formatPeso(line.priceCentavos * line.count)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Less ${line.name} ${line.label}`}
              style={styles.step}
              onPress={() => keep(setCount(cartNow.current, line.key, line.count - 1))}
            >
              <Text style={styles.mainText}>−</Text>
            </Pressable>
            <Count line={line} onChange={(count) => keep(setCount(cartNow.current, line.key, count))} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`More ${line.name} ${line.label}`}
              style={styles.step}
              onPress={() => keep(setCount(cartNow.current, line.key, line.count + 1))}
            >
              <Text style={styles.mainText}>+</Text>
            </Pressable>
          </View>
        ))}

        <View style={styles.tiles}>
          {buttons.map((unit) =>
            unit.baseUnit === 'gram'
              ? tile(unit.productId, unit.name, 'Choose amount', () => pick(unit.productId))
              : tile(
                  unit.unitId,
                  unit.baseQty === 1 ? unit.name : `${unit.name} (${unit.label})`,
                  formatPeso(unit.priceCentavos),
                  () => add(unit.productId, unit),
                ),
          )}
        </View>

        <TextInput
          style={styles.input}
          value={code}
          onChangeText={setCode}
          onSubmitEditing={() => {
            const typed = code.trim();
            setCode('');
            if (typed) scanned(typed);
          }}
          submitBehavior="submit"
          placeholder="Tap here for an external scanner"
          placeholderTextColor="#555"
          autoCorrect={false}
        />
      </ScrollView>

      <View style={styles.totalBar}>
        <Text style={styles.total}>Total {formatPeso(cartTotal(cart))}</Text>
        {cart.length > 0 && (
          <Pressable accessibilityRole="button" style={styles.clear} onPress={clear}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        )}
      </View>

      {camera && <BarcodeScanner onScanned={scanned} onClose={() => setCamera(false)} />}
      {choosing && (
        <SizeChooser
          units={sizesOf(choosing.productId)}
          note={choosing.note}
          onChoose={(option, kind) => add(choosing.productId, option, kind)}
          onClose={() => setChoosing(null)}
        />
      )}
      {newCode !== null && (
        <Modal visible animationType="slide" onRequestClose={() => setNewCode(null)}>
          <SafeAreaView style={styles.screen}>
            <QuickAdd store={store} barcode={newCode} onDone={quickAdded} />
            <Pressable accessibilityRole="button" style={styles.clear} onPress={() => setNewCode(null)}>
              <Text style={styles.clearText}>Cancel</Text>
            </Pressable>
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { gap: 10, paddingBottom: 16 },
  main: { minHeight: 56, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8 },
  mainText: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  input: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderColor: '#bbb' },
  grow: { flex: 1 },
  name: { fontSize: 19, fontWeight: 'bold', color: '#000' },
  note: { fontSize: 16, color: '#333' },
  step: { width: 52, height: 52, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8 },
  count: { width: 64, borderWidth: 2, borderColor: '#000', borderRadius: 8, textAlign: 'center', fontSize: 20, color: '#000' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48%', minHeight: 64, justifyContent: 'center', padding: 8, borderWidth: 2, borderColor: '#0b5d1e', borderRadius: 8 },
  tileText: { fontSize: 17, fontWeight: 'bold', color: '#000' },
  tileDetail: { fontSize: 15, color: '#0b5d1e' },
  warning: { fontSize: 18, fontWeight: 'bold', color: '#b00020' },
  totalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 2, borderColor: '#000' },
  total: { fontSize: 28, fontWeight: 'bold', color: '#000' },
  clear: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#0b5d1e', borderRadius: 8, paddingHorizontal: 20 },
  clearText: { color: '#0b5d1e', fontSize: 18, fontWeight: 'bold' },
});
