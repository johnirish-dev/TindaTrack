/** Benta: build a sale by scanning, searching or tapping a button. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CART, type Store } from '../db/store';
import { addToCart, cartTotal, fromSale, keyOf, priceCart, readCart, refreshCart, setCount, toSaleLines, type CartLine, type Kind } from '../logic/cart';
import { dealText, howText, bestPrice } from '../logic/deals';
import { formatPeso } from '../logic/money';
import { changeFor, type SellOption } from '../logic/selling';
import { BarcodeScanner } from './BarcodeScanner';
import { cards } from './cards';
import { confirm } from './confirm';
import { CashSheet, UtangSheet } from './Payment';
import { Press } from './Press';
import { PriceCheck } from './PriceCheck';
import { QuickAdd } from './QuickAdd';
import { Select } from './Select';
import { RecentSales, UndoSale } from './RecentSales';
import { BigButton, Drawer } from './Sheet';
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
  /** The list of items, checked before paying. */
  const [checkout, setCheckout] = useState(false);
  const [category, setCategory] = useState('');
  /** Stops a double tap from saving the same sale twice. */
  const saving = useRef(false);
  // The latest values, for work that finishes after a scan.
  const cartNow = useRef<CartLine[]>([]);
  /** The line of each product that was added last: + and − work on it. */
  const lastKey = useRef(new Map<string, string>());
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
    lastKey.current.set(productId, keyOf(productId, option));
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
      const below = stock
        .filter((p) => p.stock < 0 && p.tracking !== 'check' && lines.some((line) => line.productId === p.id))
        .map((p) => p.name);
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
    setCheckout(false);
    const arrived = await confirm(`GCash ${formatPeso(total)}`, 'Check your GCash first: did the money arrive?', 'Yes, it arrived');
    if (arrived) await sell('cash', { cashCentavos: total, via: 'gcash' });
    else setCheckout(true);
  }

  const clear = async () => {
    setCheckout(false);
    if (await confirm('Clear the sale?', 'All items in this sale will be removed.', 'Clear', true)) keep([]);
    else setCheckout(true);
  };

  function payExact() {
    setCheckout(false);
    sell('cash', { cashCentavos: cartTotal(cartNow.current) });
  }

  if (!cart) return <Text style={styles.note}>{message || 'Please wait...'}</Text>;

  const wanted = search.trim().toLowerCase();
  // The usual sizes; other ways of selling are chosen inside the size panel.
  const sizes = units.filter((unit) => !unit.way);
  const products = [...new Map(sizes.map((unit) => [unit.productId, unit])).values()];
  const waysOf = (productId: string) => units.filter((unit) => unit.productId === productId && unit.way);
  /** Loose goods and items sold other ways have one box each, which opens the panel. */
  const hasPanel = (unit: SellUnit) => unit.baseUnit === 'gram' || waysOf(unit.productId).length > 0;
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();
  const only = categories.includes(category) ? category : '';
  const inCategory = (p: SellUnit) => !only || p.category === only;
  const results = wanted ? products.filter((p) => inCategory(p) && p.name.toLowerCase().includes(wanted)).slice(0, 8) : [];
  // Loose goods always have a button; other items only when switched on.
  const buttons = [
    ...products.filter(hasPanel),
    ...sizes.filter((u) => u.quickButton && !hasPanel(u)),
    // Items of a price group (candies) come first, together.
  ].sort((a, b) => Number(!a.pool?.name) - Number(!b.pool?.name));

  const change = (line: CartLine, count: number) => {
    keep(setCount(cartNow.current, line.key, count));
    if (!cartNow.current.length) setCheckout(false);
  };

  const round = (icon: 'add' | 'remove', label: string, onPress: () => void) => (
    <Press accessibilityRole="button" accessibilityLabel={label} style={styles.round} hitSlop={4} onPress={onPress}>
      <Ionicons name={icon} size={20} color={colors.greenDeep} />
    </Press>
  );

  /**
   * A box that adds on tap. Once in the sale it shows how many in a circle on
   * its corner, and the + becomes a − + pill.
   */
  const tile = (
    key: string,
    title: string,
    detail: string,
    onAdd: () => void,
    count = 0,
    onLess?: () => void,
    label = title,
    onMore = onAdd,
  ) => (
    <Animated.View key={key} layout={LinearTransition.duration(180)} style={[styles.tile, count > 0 && styles.picked]}>
      <Press accessibilityRole="button" style={styles.hit} onPress={onAdd}>
        <Text style={styles.tileText} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.tilePrice} numberOfLines={1}>
          {detail}
        </Text>
      </Press>
      {count > 0 && onLess ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.pill}>
          {round('remove', `Less ${label}`, onLess)}
          {round('add', `More ${label}`, onMore)}
        </Animated.View>
      ) : (
        <View style={styles.plus}>{round('add', `Add ${title}`, onAdd)}</View>
      )}
      {count > 0 && (
        <Animated.View key={count} entering={ZoomIn.duration(180)} pointerEvents="none" style={styles.badge}>
          <Text style={styles.badgeText} accessibilityLabel={`${count} of ${label}`}>
            {count}
          </Text>
        </Animated.View>
      )}
    </Animated.View>
  );

  const lineFor = (unit: SellUnit) => (hasPanel(unit) ? undefined : cart.find((line) => line.key === keyOf(unit.productId, unit)));
  const looseIds = new Set(buttons.filter(hasPanel).map((unit) => unit.productId));
  const onButtons = new Set(buttons.map((unit) => lineFor(unit)?.key));
  // Scanned and searched items have no button: they get a box of their own.
  const others = cart.filter((line) => !onButtons.has(line.key) && !looseIds.has(line.productId));
  const count = cart.reduce((sum, line) => sum + line.count, 0);

  const priced = priceCart(cart);
  const amountOf = (line: CartLine) => priced.lines.get(line.key)!;

  /** The price shown on a button and on a search result, with the first other way. */
  const priceOf = (product: SellUnit) => {
    const mine = sizes.filter((u) => u.productId === product.productId);
    const pooled = mine.find((u) => u.pool);
    const kilo = mine.find((u) => u.baseQty === 1000);
    const usual = pooled
      ? dealText(pooled.pool!.deals)
      : product.baseUnit === 'piece'
        ? formatPeso(product.priceCentavos)
        : kilo
          ? `${formatPeso(kilo.priceCentavos)} a kilo`
          : 'Choose amount';
    const way = waysOf(product.productId)[0];
    return way ? `${usual} · ${formatPeso(way.priceCentavos)} a ${way.way}` : usual;
  };

  const buttonTile = (unit: SellUnit) => {
    if (hasPanel(unit)) {
      const mine = cart.filter((line) => line.productId === unit.productId);
      const last = mine.find((line) => line.key === lastKey.current.get(unit.productId)) ?? mine.at(-1);
      return tile(
        unit.productId,
        unit.name,
        priceOf(unit),
        () => pick(unit.productId),
        mine.reduce((sum, line) => sum + line.count, 0),
        last && (() => change(last, last.count - 1)),
        unit.name,
        // With other ways, + adds one more of the last choice instead of asking again.
        last && waysOf(unit.productId).length ? () => change(last, last.count + 1) : undefined,
      );
    }
    const line = lineFor(unit);
    const title = unit.baseQty === 1 ? unit.name : `${unit.name} (${unit.label})`;
    return tile(
      unit.unitId,
      title,
      unit.pool ? dealText(unit.pool.deals) : formatPeso(unit.priceCentavos),
      () => add(unit.productId, unit),
      line?.count,
      line && (() => change(line, line.count - 1)),
      `${unit.name} ${unit.label}`,
    );
  };

  /** One line of the checkout list, with its own minus, number and plus. */
  const lineRow = (line: CartLine, detail: string | null, extra?: object) => (
    <Animated.View key={line.key} exiting={FadeOut.duration(120)} style={[cards.row, extra]}>
      <View style={cards.grow}>
        <Text style={cards.name}>{line.name}</Text>
        {!!detail && <Text style={cards.sub}>{detail}</Text>}
      </View>
      {round('remove', `Remove one ${line.name} ${line.label}`, () => change(line, line.count - 1))}
      <Count line={line} onChange={(next) => change(line, next)} />
      {round('add', `Add one ${line.name} ${line.label}`, () => change(line, line.count + 1))}
    </Animated.View>
  );

  /** What is under the name of a line that is not in a group box. */
  const detailOf = (line: CartLine) => {
    if (!line.pool) return `${line.label} · ${formatPeso(amountOf(line))}`;
    return `${howText(bestPrice(line.pool.deals, line.count).used)} = ${formatPeso(amountOf(line))}`;
  };

  /**
   * The checkout list by category: a heading, then one box for each price group
   * and one for the other items. `headings` says which children stay on top.
   */
  function checkoutList() {
    const ownCategory = (line: CartLine) => units.find((u) => u.productId === line.productId)?.category || 'Other';
    // A group whose items are in different categories still has one box, under the first one.
    const categoryOf = (line: CartLine) =>
      ownCategory(line.pool?.name ? cart!.find((other) => other.pool?.id === line.pool!.id)! : line);
    const inBox = (line: CartLine) => !!line.pool?.name;
    const children: ReactElement[] = [];
    const headings: number[] = [];
    for (const name of [...new Set(cart!.map(categoryOf))]) {
      const mine = cart!.filter((line) => categoryOf(line) === name);
      headings.push(children.length);
      children.push(
        <Text key={`heading ${name}`} style={styles.category}>
          {name}
        </Text>,
      );
      for (const pool of priced.pools.filter((p) => p.name && mine.some((line) => line.pool?.id === p.id))) {
        const pieces = `${pool.pieces} ${pool.pieces === 1 ? 'piece' : 'pieces'}`;
        children.push(
          <View key={`group ${pool.id}`} style={cards.card}>
            <View style={[cards.row, styles.groupHead]}>
              <View style={cards.grow}>
                <Text style={cards.name}>{pool.name === name ? pieces : `${pool.name}, ${pieces}`}</Text>
                <Text style={cards.sub}>{pool.how}</Text>
              </View>
              <Text style={cards.name}>{formatPeso(pool.total)}</Text>
            </View>
            {pool.keys.map((key) => {
              const line = cart!.find((l) => l.key === key)!;
              return lineRow(line, null, styles.groupRow);
            })}
          </View>,
        );
      }
      const rest = mine.filter((line) => !inBox(line));
      if (rest.length) {
        children.push(
          <View key={`items ${name}`} style={cards.card}>
            {rest.map((line, index) => lineRow(line, detailOf(line), index > 0 ? cards.divide : undefined))}
          </View>,
        );
      }
    }
    return { children, headings };
  }
  const list = checkout ? checkoutList() : null;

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
          <TextInput style={styles.searchText} value={search} onChangeText={setSearch} placeholder="Search" autoCorrect={false} />
        </View>
        <Select
          compact
          label="Category"
          value={only}
          options={[{ value: '', label: 'All' }, ...categories.map((name) => ({ value: name, label: name }))]}
          onChange={setCategory}
        />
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
            {results.map((p) => tile(p.productId, p.name, priceOf(p), () => pick(p.productId)))}
          </View>
        )}
        <View style={styles.tiles}>
          {others.map((line) =>
            tile(
              line.key,
              line.name,
              `${line.label} · ${formatPeso(amountOf(line))}`,
              () => change(line, line.count + 1),
              line.count,
              () => change(line, line.count - 1),
              `${line.name} ${line.label}`,
            ),
          )}
        </View>
        <View style={styles.tiles}>{buttons.filter(inCategory).map(buttonTile)}</View>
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

      {/* Within thumb reach: scan, then check the list and pay. */}
      <View style={styles.dock}>
        <Press
          accessibilityRole="button"
          style={styles.scan}
          onPress={() => {
            setScanNote('');
            setCamera(true);
          }}
        >
          <Ionicons name="barcode-outline" size={24} color={colors.greenDeep} />
          <Text style={styles.scanText}>Scan</Text>
        </Press>
        <Press accessibilityRole="button" style={styles.checkout} disabled={!count} onPress={() => setCheckout(true)}>
          <Text style={styles.checkoutText}>{count ? `Checkout (${count})` : 'Checkout'}</Text>
          <Text accessibilityLabel={`Total ${formatPeso(cartTotal(cart))}`} style={styles.checkoutTotal}>
            {formatPeso(cartTotal(cart))}
          </Text>
        </Press>
      </View>

      {list && (
        <Drawer
          title="Check the items"
          onClose={() => setCheckout(false)}
          sticky={list.headings}
          footer={
            <>
          <View style={styles.sum}>
            <Text style={cards.sub}>Total</Text>
            <Text style={cards.money}>{formatPeso(cartTotal(cart))}</Text>
          </View>
          <BigButton label="Exact cash" onPress={payExact} />
          <View style={styles.pay}>
            <Press
              accessibilityRole="button"
              style={styles.payButton}
              onPress={() => {
                setCheckout(false);
                setPaying('cash');
              }}
            >
              <Text style={styles.payText}>Cash</Text>
            </Press>
            <Press accessibilityRole="button" style={styles.payButton} onPress={payByGcash}>
              <Text style={styles.payText}>GCash</Text>
            </Press>
            <Press
              accessibilityRole="button"
              style={styles.payButton}
              onPress={() => {
                setCheckout(false);
                setPaying('utang');
              }}
            >
              <Text style={styles.payText}>Utang</Text>
            </Press>
          </View>
          <View style={styles.pay}>
            <Press accessibilityRole="button" style={styles.payButton} onPress={() => setCheckout(false)}>
              <Text style={styles.payText}>Add more</Text>
            </Press>
          </View>
          <Press accessibilityRole="button" style={styles.action} onPress={clear}>
            <Text style={styles.clearAll}>Clear all</Text>
          </Press>
            </>
          }
        >
          {list.children}
        </Drawer>
      )}

      {paying === 'cash' && (
        <CashSheet
          totalCentavos={cartTotal(cart)}
          onPay={(cashCentavos) => sell('cash', { cashCentavos })}
          onClose={() => {
            setPaying(null);
            setCheckout(true);
          }}
        />
      )}
      {paying === 'utang' && (
        <UtangSheet
          store={store}
          totalCentavos={cartTotal(cart)}
          onPick={(suki) => sell('utang', { suki })}
          onClose={() => {
            setPaying(null);
            setCheckout(true);
          }}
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
              label={`Checkout ${formatPeso(cartTotal(cart))}`}
              onPress={() => {
                setCamera(false);
                setCheckout(true);
              }}
            />
          )}
        </BarcodeScanner>
      )}
      {checking && <PriceCheck store={store} onClose={() => setChecking(false)} />}
      {choosing && (
        <SizeChooser
          units={sizesOf(choosing.productId).filter((unit) => !unit.way)}
          ways={sizesOf(choosing.productId).filter((unit) => unit.way)}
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
  // Reaches the screen edges so the count circles are not cut off.
  grow: { flex: 1, marginHorizontal: -space.l },
  content: { gap: space.m, paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.l },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.m },
  tile: { width: '48.2%', minHeight: 128, padding: 6, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.line, borderRadius: radius.m },
  picked: { borderColor: colors.green },
  hit: { flexGrow: 1, paddingHorizontal: space.xs, paddingTop: space.xs },
  tileText: { fontSize: text.small, lineHeight: 20, minHeight: 40, paddingRight: space.s },
  tilePrice: { fontSize: 18, lineHeight: 24, fontWeight: 'bold', ...digits },
  plus: { alignSelf: 'flex-end' },
  round: { width: 48, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.tint },
  pill: { flexDirection: 'row', justifyContent: 'space-between', borderRadius: 20, backgroundColor: colors.tint },
  badge: { position: 'absolute', top: -10, right: -8, minWidth: 28, height: 28, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 2, borderColor: colors.paper, backgroundColor: colors.accent },
  count: { minWidth: 40, height: 40, padding: 0, textAlign: 'center', fontSize: 16, fontWeight: 'bold', ...digits },
  badgeText: { fontSize: text.small, lineHeight: 20, fontWeight: '800', color: colors.paper, ...digits },
  note: { fontSize: text.small, fontWeight: '600', color: colors.muted, ...digits },
  warning: { fontSize: text.body, fontWeight: 'bold', color: colors.danger },
  sold: { gap: space.s, padding: space.m, marginBottom: space.s, backgroundColor: colors.tint, borderRadius: radius.m },
  total: { fontSize: text.money, fontWeight: 'bold', color: colors.greenDeep, ...digits },
  dock: { flexDirection: 'row', gap: space.s, marginHorizontal: -space.l, paddingHorizontal: space.l, paddingVertical: space.m, backgroundColor: colors.paper, borderTopWidth: 1, borderColor: colors.line },
  scan: { width: 112, minHeight: 56, flexDirection: 'row', gap: space.s, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: radius.s },
  scanText: { color: colors.greenDeep, fontSize: text.body, fontWeight: 'bold' },
  checkout: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.l, backgroundColor: colors.green, borderRadius: radius.s },
  checkoutText: { color: colors.paper, fontSize: text.body, fontWeight: 'bold' },
  checkoutTotal: { color: colors.paper, fontSize: 22, fontWeight: '800', ...digits },
  category: { fontSize: 12, fontWeight: 'bold', color: colors.muted, paddingVertical: space.xs, backgroundColor: colors.background },
  groupHead: { backgroundColor: colors.tint },
  groupRow: { minHeight: 52, paddingVertical: space.xs },
  sum: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pay: { flexDirection: 'row', gap: space.s },
  payButton: { flex: 1, minHeight: height.other, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: radius.s },
  payText: { fontSize: text.body, fontWeight: 'bold', color: colors.greenDeep },
  clearAll: { fontSize: text.small, fontWeight: '600', color: colors.danger },
  clear: { minHeight: height.other, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: colors.green, borderRadius: radius.s, paddingHorizontal: 20 },
  clearText: { color: colors.green, fontSize: 16, fontWeight: 'bold' },
});
