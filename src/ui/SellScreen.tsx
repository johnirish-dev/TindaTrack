/** Benta: build a sale by scanning, searching or tapping a button. */
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CART, type Store } from '../db/store';
import { addToCart, cartTotal, fromSale, keyOf, readCart, refreshCart, setCount, toSaleLines, type CartLine, type Kind } from '../logic/cart';
import { formatPeso } from '../logic/money';
import { changeFor, type SellOption } from '../logic/selling';
import { BarcodeScanner } from './BarcodeScanner';
import { confirm } from './confirm';
import { CashSheet, UtangSheet } from './Payment';
import { PriceCheck } from './PriceCheck';
import { QuickAdd } from './QuickAdd';
import { RecentSales, UndoSale } from './RecentSales';
import { BigButton } from './Sheet';
import { SizeChooser, type SellUnit } from './SizeChooser';

export const SELLER = 'sellerName';

type Sold = { saleId: string; title: string; detail: string };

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
  const [scanNote, setScanNote] = useState('');
  const [checking, setChecking] = useState(false);
  /** The product whose sizes are being chosen, and a barcode that is new. */
  const [choosing, setChoosing] = useState<{ productId: string; note?: string } | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [paying, setPaying] = useState<'cash' | 'utang' | null>(null);
  const [sold, setSold] = useState<Sold | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [history, setHistory] = useState(false);
  /** Stops a double tap from saving the same sale twice. */
  const saving = useRef(false);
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
    setSold(null);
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

  // The camera stays open unless something else needs the screen.
  function note(text: string) {
    setMessage(text);
    setScanNote(text);
  }

  async function scanned(barcode: string) {
    setMessage('');
    try {
      const found = await store.findByBarcode(barcode);
      if (!found) {
        setCamera(false);
        return setNewCode(barcode);
      }
      const unit = unitsNow.current.find((u) => u.unitId === found.unitId);
      // A box that is only bought: never sell something else without asking.
      if (!unit) {
        if (!sizesOf(found.productId).length) return note('This product has no selling price');
        setCamera(false);
        return setChoosing({ productId: found.productId, note: 'This barcode has no selling price. Choose a size.' });
      }
      if (unit.baseUnit === 'gram') {
        setCamera(false);
        return pick(unit.productId);
      }
      // A scan adds once; more of the same is set with + or by typing.
      if (cartNow.current.some((line) => line.key === keyOf(unit.productId, unit))) {
        return note(`${unit.name} is already in the sale. Use + to add more.`);
      }
      add(unit.productId, unit);
      setScanNote(`Added ${unit.name}`);
    } catch (error) {
      setCamera(false);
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

  /** After an undo, the items come back so they can be corrected and sold again. */
  async function undone(saleId: string) {
    setUndoing(false);
    setHistory(false);
    setSold(null);
    try {
      const lines = fromSale(await store.saleLines(saleId), unitsNow.current);
      keep(refreshCart([...cartNow.current, ...lines], unitsNow.current).cart);
      setMessage('The sale was undone. Its items are back in the list.');
    } catch (error) {
      say(error);
    }
  }

  async function sell(payment: 'cash' | 'utang', extra: { cashCentavos?: number; suki?: { id: string; name: string } }) {
    const lines = cartNow.current;
    if (saving.current || !lines.length) return;
    saving.current = true;
    setPaying(null);
    setMessage('');
    try {
      const total = cartTotal(lines);
      const change = payment === 'cash' ? changeFor(total, extra.cashCentavos!) : 0;
      const saleId = await store.recordSale({
        payment,
        sukiId: extra.suki?.id,
        userName: (await store.getSetting(SELLER)) || 'Owner',
        lines: toSaleLines(lines),
        clearCart: true,
      });
      cartNow.current = [];
      setCart([]);
      const stock = await store.listProducts();
      const below = stock.filter((p) => p.stock < 0 && lines.some((line) => line.productId === p.id)).map((p) => p.name);
      setSold({
        saleId,
        title: payment === 'cash' ? `Change ${formatPeso(change)}` : `Utang saved for ${extra.suki!.name}`,
        detail:
          `Sale of ${formatPeso(total)} saved.` +
          (below.length ? ` Please count: ${below.join(', ')} (the app shows less than zero).` : ''),
      });
    } catch (error) {
      say(error);
    } finally {
      saving.current = false;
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
      {sold && (
        <View style={styles.sold}>
          <Text style={styles.total}>{sold.title}</Text>
          <Text style={styles.note}>{sold.detail}</Text>
          <BigButton plain label="Undo this sale" onPress={() => setUndoing(true)} />
        </View>
      )}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" style={styles.main}
          onPress={() => {
            setScanNote('');
            setCamera(true);
          }}
        >
          <Text style={styles.mainText}>Scan</Text>
        </Pressable>
        <BigButton plain label="Price check (no sale)" onPress={() => setChecking(true)} />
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

      {cart.length > 0 && (
        <View style={styles.pay}>
          <View style={styles.grow}>
            <BigButton label="Exact" onPress={() => sell('cash', { cashCentavos: cartTotal(cartNow.current) })} />
          </View>
          <View style={styles.grow}>
            <BigButton label="Cash" onPress={() => setPaying('cash')} />
          </View>
          <View style={styles.grow}>
            <BigButton label="Utang" onPress={() => setPaying('utang')} />
          </View>
        </View>
      )}

      <View style={styles.totalBar}>
        <Text style={styles.total}>Total {formatPeso(cartTotal(cart))}</Text>
        <Pressable accessibilityRole="button" style={styles.clear} onPress={cart.length > 0 ? clear : () => setHistory(true)}>
          <Text style={styles.clearText}>{cart.length > 0 ? 'Clear' : 'Recent sales'}</Text>
        </Pressable>
      </View>

      {paying === 'cash' && (
        <CashSheet
          totalCentavos={cartTotal(cart)}
          onPay={(cashCentavos) => sell('cash', { cashCentavos })}
          onClose={() => setPaying(null)}
        />
      )}
      {paying === 'utang' && (
        <UtangSheet
          store={store}
          totalCentavos={cartTotal(cart)}
          onPick={(suki) => sell('utang', { suki })}
          onClose={() => setPaying(null)}
        />
      )}
      {sold && undoing && (
        <UndoSale
          store={store}
          saleId={sold.saleId}
          onClose={() => setUndoing(false)}
          onDone={() => undone(sold.saleId)}
        />
      )}
      {history && <RecentSales store={store} onUndone={undone} onClose={() => setHistory(false)} />}
      {camera && (
        <BarcodeScanner many status={scanNote} onScanned={scanned} onClose={() => setCamera(false)}>
          {cart.length > 0 && (
            <BigButton
              label={`Exact ${formatPeso(cartTotal(cart))}`}
              onPress={() => {
                setCamera(false);
                sell('cash', { cashCentavos: cartTotal(cartNow.current) });
              }}
            />
          )}
        </BarcodeScanner>
      )}
      {checking && <PriceCheck store={store} onClose={() => setChecking(false)} />}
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
  sold: { gap: 6, padding: 10, marginBottom: 8, borderWidth: 3, borderColor: '#0b5d1e', borderRadius: 8 },
  pay: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  totalBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: 2, borderColor: '#000' },
  total: { fontSize: 28, fontWeight: 'bold', color: '#000' },
  clear: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#0b5d1e', borderRadius: 8, paddingHorizontal: 20 },
  clearText: { color: '#0b5d1e', fontSize: 18, fontWeight: 'bold' },
});
