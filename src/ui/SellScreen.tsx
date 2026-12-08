/** Benta: build a sale by scanning, searching or tapping a button. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CART, type Store } from '../db/store';
import { addToCart, cartTotal, fromSale, keyOf, readCart, refreshCart, setCount, toSaleLines, type CartLine, type Kind } from '../logic/cart';
import { formatPeso } from '../logic/money';
import { changeFor, type SellOption } from '../logic/selling';
import { BarcodeScanner } from './BarcodeScanner';
import { confirm } from './confirm';
import { CashSheet, UtangSheet } from './Payment';
import { Press } from './Press';
import { PriceCheck } from './PriceCheck';
import { QuickAdd } from './QuickAdd';
import { RecentSales, UndoSale } from './RecentSales';
import { BigButton } from './Sheet';
import { SizeChooser, type SellUnit } from './SizeChooser';
import { colors, digits, height, radius, space, text } from './theme';
import { Text, TextInput } from './Text';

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
export function SellScreen({ store, focusKey, onServices }: { store: Store; focusKey: number; onServices?: () => void }) {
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

  async function sell(
    payment: 'cash' | 'utang',
    extra: { cashCentavos?: number; suki?: { id: string; name: string }; via?: 'gcash' },
  ) {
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
        via: extra.via,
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
        title: extra.via
          ? `GCash ${formatPeso(total)}`
          : payment === 'cash'
            ? `Change ${formatPeso(change)}`
            : `Utang saved · ${formatPeso(total)}`,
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

  /** The app cannot see GCash, so the seller checks before it is saved. */
  async function payByGcash() {
    const total = cartTotal(cartNow.current);
    const arrived = await confirm(`GCash ${formatPeso(total)}`, 'Check your GCash first: did the money arrive?', 'Yes, it arrived');
    if (arrived) await sell('cash', { cashCentavos: total, via: 'gcash' });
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

  /** − number +, in the same place on every box. The number can be typed. */
  const stepper = (line: CartLine) => (
    <Animated.View entering={FadeIn.duration(160)} style={styles.stepper}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`Less ${line.name} ${line.label}`}
        style={styles.step}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => keep(setCount(cartNow.current, line.key, line.count - 1))}
      >
        <Ionicons name="remove" size={18} color={colors.paper} />
      </Press>
      <Count line={line} onChange={(count) => keep(setCount(cartNow.current, line.key, count))} />
      <Press
        accessibilityRole="button"
        accessibilityLabel={`More ${line.name} ${line.label}`}
        style={styles.step}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => keep(setCount(cartNow.current, line.key, line.count + 1))}
      >
        <Ionicons name="add" size={18} color={colors.paper} />
      </Press>
    </Animated.View>
  );

  /** A box that adds on tap. Once its item is in the sale it carries the stepper. */
  const tile = (key: string, title: string, detail: string, onPress: () => void, line?: CartLine) => (
    <View key={key} style={[styles.tile, line && styles.picked]}>
      <Press accessibilityRole="button" style={styles.hit} onPress={onPress}>
        <Text style={styles.tileText} numberOfLines={2}>
          {title}
        </Text>
        <Text style={detail.startsWith('₱') ? styles.tilePrice : styles.tileHint}>{detail}</Text>
      </Press>
      {line ? (
        stepper(line)
      ) : (
        <Press accessibilityRole="button" accessibilityLabel={`Add ${title}`} style={styles.add} hitSlop={8} onPress={onPress}>
          <Ionicons name="add" size={18} color={colors.greenDeep} />
        </Press>
      )}
    </View>
  );

  const lineFor = (unit: SellUnit) =>
    unit.baseUnit === 'piece' ? cart.find((line) => line.key === keyOf(unit.productId, unit)) : undefined;
  const onButtons = new Set(buttons.map((unit) => lineFor(unit)?.key));
  // Scanned, searched and loose items have no button: they get a box of their own.
  const others = cart.filter((line) => !onButtons.has(line.key));
  const count = cart.reduce((sum, line) => sum + line.count, 0);

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Text style={styles.heading}>Benta</Text>
        <Press accessibilityRole="button" style={styles.action} onPress={() => onServices?.()}>
          <Ionicons name="swap-horizontal-outline" size={20} color={colors.greenDeep} />
          <Text style={styles.actionText}>GCash, load</Text>
        </Press>
        <Press accessibilityRole="button" accessibilityLabel="Price check" style={styles.action} onPress={() => setChecking(true)}>
          <Ionicons name="pricetag-outline" size={24} color={colors.greenDeep} />
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Recent sales"
          style={styles.action}
          onPress={() => setHistory(true)}
        >
          <Ionicons name="time-outline" size={24} color={colors.greenDeep} />
        </Press>
      </View>
      <View style={styles.find}>
        <View style={styles.search}>
          <Ionicons name="search" size={20} color={colors.muted} />
          <TextInput
            style={styles.searchText}
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name"
            autoCorrect={false}
          />
        </View>
        <Press
          accessibilityRole="button"
          style={styles.scan}
          onPress={() => {
            setScanNote('');
            setCamera(true);
          }}
        >
          <Ionicons name="barcode-outline" size={24} color={colors.paper} />
          <Text style={styles.scanText}>Scan</Text>
        </Press>
      </View>
      {sold && (
        <Animated.View entering={FadeInDown.duration(220)} style={styles.sold}>
          <Text style={styles.total}>{sold.title}</Text>
          <Text style={styles.note}>{sold.detail}</Text>
          <BigButton plain label="Undo this sale" onPress={() => setUndoing(true)} />
        </Animated.View>
      )}
      <ScrollView style={styles.grow} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!!message && <Text style={styles.warning}>{message}</Text>}
        {!!wanted && (
          <View style={styles.tiles}>
            {results.map((p) => tile(p.productId, p.name, 'Add', () => pick(p.productId)))}
          </View>
        )}
        <View style={styles.tiles}>
          {others.map((line) => (
            <Animated.View
              key={line.key}
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(120)}
              layout={LinearTransition.duration(180)}
              style={[styles.tile, styles.picked]}
            >
              <View style={styles.hit}>
                <Text style={styles.tileText} numberOfLines={2}>
                  {line.name}
                </Text>
                <Text style={styles.lineDetail}>
                  {line.label} · {formatPeso(line.priceCentavos * line.count)}
                </Text>
              </View>
              {stepper(line)}
            </Animated.View>
          ))}
        </View>
        <View style={styles.tiles}>
          {buttons.map((unit) =>
            unit.baseUnit === 'gram'
              ? tile(unit.productId, unit.name, 'Choose amount', () => pick(unit.productId))
              : tile(
                  unit.unitId,
                  unit.baseQty === 1 ? unit.name : `${unit.name} (${unit.label})`,
                  formatPeso(unit.priceCentavos),
                  () => add(unit.productId, unit),
                  lineFor(unit),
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
          autoCorrect={false}
        />
      </ScrollView>

      {/* The counter: what to collect, then how it is paid. */}
      <View style={styles.counter}>
        <View style={styles.sum}>
          {cart.length > 0 ? (
            <View style={styles.left}>
              <Text style={styles.note}>{count === 1 ? '1 item' : `${count} items`}</Text>
              <Press accessibilityRole="button" style={styles.action} onPress={clear}>
                <Text style={styles.actionText}>Clear</Text>
              </Press>
            </View>
          ) : (
            <Text style={styles.note}>No items yet</Text>
          )}
          <Text accessibilityLabel={`Total ${formatPeso(cartTotal(cart))}`} style={styles.counterTotal}>
            {formatPeso(cartTotal(cart))}
          </Text>
        </View>
        {cart.length > 0 && (
          <View style={styles.pay}>
            <Press
              accessibilityRole="button"
              style={[styles.payButton, styles.exact]}
              onPress={() => sell('cash', { cashCentavos: cartTotal(cartNow.current) })}
            >
              <Text style={styles.exactText}>Exact</Text>
            </Press>
            <Press accessibilityRole="button" style={styles.payButton} onPress={() => setPaying('cash')}>
              <Text style={styles.payText}>Cash</Text>
            </Press>
            <Press accessibilityRole="button" style={styles.payButton} onPress={payByGcash}>
              <Text style={styles.payText}>GCash</Text>
            </Press>
            <Press accessibilityRole="button" style={styles.payButton} onPress={() => setPaying('utang')}>
              <Text style={styles.payText}>Utang</Text>
            </Press>
          </View>
        )}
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
          <SafeAreaView style={styles.modal}>
            <QuickAdd store={store} barcode={newCode} onDone={quickAdded} />
            <Press accessibilityRole="button" style={styles.clear} onPress={() => setNewCode(null)}>
              <Text style={styles.clearText}>Cancel</Text>
            </Press>
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

// 4dp grid: 16 at the edges (from Screen), 8 between things, 48 for every control.
const styles = StyleSheet.create({
  screen: { flex: 1 },
  modal: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: height.other },
  heading: { flex: 1, fontSize: 22, fontWeight: 'bold' },
  action: { flexDirection: 'row', gap: space.s, minWidth: height.other, minHeight: height.other, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.m },
  actionText: { fontSize: text.small, fontWeight: '600', color: colors.greenDeep },
  find: { flexDirection: 'row', gap: space.s, marginTop: space.s, marginBottom: space.m },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: height.other, paddingHorizontal: space.m, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: radius.s },
  searchText: { flex: 1, padding: 0, fontSize: text.body },
  input: { minHeight: height.other, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, paddingHorizontal: space.m, fontSize: text.body },
  scan: { flexDirection: 'row', gap: space.s, minHeight: height.other, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.l, backgroundColor: colors.green, borderRadius: radius.s },
  scanText: { color: colors.paper, fontSize: text.body, fontWeight: 'bold' },
  grow: { flex: 1 },
  content: { gap: space.s, paddingBottom: space.l },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.s },
  tile: { width: '48.7%', minHeight: 120, padding: 6, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.paper, borderRadius: radius.m },
  picked: { backgroundColor: colors.tint, borderColor: colors.green },
  hit: { flexGrow: 1, paddingHorizontal: space.xs, paddingTop: space.xs },
  tileText: { fontSize: text.small, lineHeight: 20, minHeight: 40, color: colors.muted },
  tilePrice: { fontSize: 18, lineHeight: 24, fontWeight: 'bold', ...digits },
  tileHint: { fontSize: text.small, lineHeight: 24, fontWeight: '600', color: colors.green },
  lineDetail: { fontSize: text.small, lineHeight: 24, fontWeight: 'bold', ...digits },
  add: { alignSelf: 'flex-end', width: 36, height: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: 8 },
  stepper: { alignSelf: 'flex-end', width: 112, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.green, borderRadius: 8 },
  step: { width: 36, height: 32, alignItems: 'center', justifyContent: 'center' },
  count: { flex: 1, height: 32, padding: 0, textAlign: 'center', fontSize: 16, fontWeight: 'bold', color: colors.paper, ...digits },
  note: { fontSize: text.small, fontWeight: '600', color: colors.muted, ...digits },
  warning: { fontSize: text.body, fontWeight: 'bold', color: colors.danger },
  sold: { gap: space.s, padding: space.m, marginBottom: space.s, backgroundColor: colors.tint, borderRadius: radius.m },
  total: { fontSize: text.money, fontWeight: 'bold', color: colors.greenDeep, ...digits },
  counter: { marginHorizontal: -space.l, paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: space.m, backgroundColor: colors.paper, borderTopWidth: 1, borderColor: colors.line },
  sum: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: height.other },
  left: { flexDirection: 'row', alignItems: 'center' },
  counterTotal: { fontSize: 30, fontWeight: '800', ...digits },
  pay: { flexDirection: 'row', gap: space.s },
  payButton: { flex: 1, minHeight: height.other, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: radius.s },
  payText: { fontSize: text.body, fontWeight: 'bold', color: colors.greenDeep },
  exact: { flex: 1.5, backgroundColor: colors.gold },
  exactText: { fontSize: text.body, fontWeight: 'bold', color: colors.onGold },
  clear: { minHeight: height.other, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: colors.green, borderRadius: radius.s, paddingHorizontal: 20 },
  clearText: { color: colors.green, fontSize: 16, fontWeight: 'bold' },
});
