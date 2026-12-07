/** Benta: build a sale by scanning, searching or tapping a button. */
import Ionicons from '@expo/vector-icons/Ionicons';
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
import { colors, digits, pressedStyle, radius, space, text } from './theme';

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
        title: payment === 'cash' ? `Change ${formatPeso(change)}` : `Utang saved · ${formatPeso(total)}`,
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
    <Pressable
      key={key}
      accessibilityRole="button"
      style={({ pressed }) => [styles.tile, pressed && pressedStyle]}
      onPress={onPress}
    >
      <Text style={styles.tileText} numberOfLines={2}>
        {title}
      </Text>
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
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.main, pressed && pressedStyle]}
          onPress={() => {
            setScanNote('');
            setCamera(true);
          }}
        >
          <Ionicons name="barcode-outline" size={32} color={colors.paper} />
          <Text style={styles.mainText}>Scan</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.link} onPress={() => setChecking(true)}>
          <Text style={styles.linkText}>Price check (no sale)</Text>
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
        {cart.length === 0 && !wanted && <Text style={styles.empty}>Scan or tap an item to start a sale.</Text>}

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
              <Text style={styles.stepText}>−</Text>
            </Pressable>
            <Count line={line} onChange={(count) => keep(setCount(cartNow.current, line.key, count))} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`More ${line.name} ${line.label}`}
              style={styles.step}
              onPress={() => keep(setCount(cartNow.current, line.key, line.count + 1))}
            >
              <Text style={styles.stepText}>+</Text>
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

      {/* The counter: what to collect, then how it is paid. */}
      <View style={styles.counter}>
        <Text style={styles.counterTotal}>Total {formatPeso(cartTotal(cart))}</Text>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.counterButton, pressed && pressedStyle]}
          onPress={cart.length > 0 ? clear : () => setHistory(true)}
        >
          <Text style={styles.counterButtonText}>{cart.length > 0 ? 'Clear' : 'Recent sales'}</Text>
        </Pressable>
      </View>

      {cart.length > 0 && (
        <View style={styles.pay}>
          <View style={styles.exact}>
            <BigButton label="Exact" onPress={() => sell('cash', { cashCentavos: cartTotal(cartNow.current) })} />
          </View>
          <View style={styles.grow}>
            <BigButton plain label="Cash" onPress={() => setPaying('cash')} />
          </View>
          <View style={styles.grow}>
            <BigButton plain label="Utang" onPress={() => setPaying('utang')} />
          </View>
        </View>
      )}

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
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { gap: space.m, paddingBottom: space.l },
  main: { flexDirection: 'row', gap: space.m, minHeight: 68, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.m },
  mainText: { color: colors.paper, fontSize: 24, fontWeight: 'bold' },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: space.l },
  linkText: { color: colors.green, fontSize: text.body, fontWeight: 'bold', textDecorationLine: 'underline' },
  input: { borderWidth: 1.5, borderColor: colors.field, borderRadius: radius.s, padding: space.m, fontSize: 18, color: colors.ink },
  empty: { fontSize: text.body, color: colors.muted, textAlign: 'center', paddingVertical: space.s },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.m, borderBottomWidth: 1, borderColor: colors.line },
  grow: { flex: 1 },
  name: { fontSize: 19, fontWeight: 'bold', color: colors.ink },
  note: { fontSize: text.body, color: colors.muted, ...digits },
  step: { width: 52, height: 52, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.tint, borderRadius: 26 },
  stepText: { color: colors.greenDeep, fontSize: 26, fontWeight: 'bold' },
  count: { width: 60, borderBottomWidth: 2, borderColor: colors.field, textAlign: 'center', fontSize: 22, fontWeight: 'bold', color: colors.ink },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  tile: { width: '48%', flexGrow: 1, minHeight: 76, justifyContent: 'space-between', gap: space.xs, padding: space.m, backgroundColor: colors.tint, borderRadius: radius.m },
  tileText: { fontSize: text.body, fontWeight: 'bold', color: colors.ink },
  tileDetail: { fontSize: text.body, fontWeight: 'bold', color: colors.green, ...digits },
  warning: { fontSize: 18, fontWeight: 'bold', color: colors.danger },
  sold: { gap: space.s, padding: space.m, marginBottom: space.s, backgroundColor: colors.tint, borderRadius: radius.m },
  total: { fontSize: text.money, fontWeight: 'bold', color: colors.greenDeep, ...digits },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.m,
    marginHorizontal: -space.l,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    backgroundColor: colors.greenDeep,
  },
  counterTotal: { flex: 1, fontSize: text.money, fontWeight: 'bold', color: colors.paper, ...digits },
  counterButton: { minHeight: 48, justifyContent: 'center', borderWidth: 2, borderColor: colors.paper, borderRadius: radius.s, paddingHorizontal: space.l },
  counterButtonText: { color: colors.paper, fontSize: text.body, fontWeight: 'bold' },
  pay: { flexDirection: 'row', gap: space.s, paddingVertical: space.s },
  exact: { flex: 1.4 },
  clear: { minHeight: 52, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: colors.green, borderRadius: radius.s, paddingHorizontal: 20 },
  clearText: { color: colors.green, fontSize: 18, fontWeight: 'bold' },
});
