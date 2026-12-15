/**
 * One shopping trip: the budget, what to buy, confirming each thing bought,
 * then saving it all as one purchase.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ONE_OFF, RESTOCK_DRAFT, type Store } from '../db/store';
import { divideRounded, formatPeso, parsePeso } from '../logic/money';
import { parseQty, pesoText, qtyText } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { costOf, stillNeeded } from '../logic/shopping';
import { BarcodeScanner } from './BarcodeScanner';
import { markText } from './sellingText';
import { cards } from './cards';
import { Label } from './Label';
import { PriceSuggestions } from './PriceSuggestions';
import { QuickAdd } from './QuickAdd';
import { RecentRestocks } from './RecentRestocks';
import { BigButton, Drawer } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, height, radius, space } from './theme';

type Item = Awaited<ReturnType<Store['listShopping']>>[number];
type Product = Awaited<ReturnType<Store['outlook']>>[number];

/** Something already bought on this trip, not yet saved. */
type Got = {
  productId: string;
  name: string;
  baseUnit: 'piece' | 'gram';
  label: string;
  packQty: number;
  count: string;
  paid: string;
};
/** An item that is only checked: what was paid, and how much if it is known. */
type Checked = { productId: string; name: string; baseUnit: 'piece' | 'gram'; paid: string; amount: string };
type Trip = { budget: string; lines: Got[]; marked: Checked[] };
/** `always` makes a changed pack size the usual one from now on. */
type Confirming = { productId: string; count: number; per: string; paid: string; typed: boolean; always?: boolean };

const EMPTY: Trip = { budget: '', lines: [], marked: [] };

function readTrip(text: string | undefined): Trip {
  try {
    const saved = JSON.parse(text ?? '{}');
    const lines = (Array.isArray(saved.lines) ? (saved.lines as Got[]) : []).filter(
      (line) => line && typeof line.productId === 'string' && Number.isSafeInteger(line.packQty),
    );
    const marked = (Array.isArray(saved.marked) ? (saved.marked as Checked[]) : []).filter(
      (entry) => entry && typeof entry.productId === 'string' && typeof entry.paid === 'string' && typeof entry.amount === 'string',
    );
    return { budget: typeof saved.budget === 'string' ? saved.budget : '', lines, marked };
  } catch {
    return EMPTY;
  }
}

const packsText = (qty: number, packQty: number, unit: 'piece' | 'gram') => {
  const amount = formatStock(qty, unit);
  if (qty % packQty) return amount;
  const packs = qty / packQty;
  return `${packs} ${packs === 1 ? 'pack' : 'packs'} (${amount})`;
};

/** What the app expects it to cost, from the last price paid. */
const priceFor = (product: Product, qty: number) =>
  product.pack && qty > 0 ? pesoText(costOf(qty, product.pack.packQty, product.pack.packCostCentavos)) : '';

export function BuyScreen({ store, onDone }: { store: Store; onDone: () => void }) {
  const [ready, setReady] = useState(false);
  const [trip, setTrip] = useState<Trip>(EMPTY);
  const [items, setItems] = useState<Item[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [asking, setAsking] = useState(true);
  const [money, setMoney] = useState('');
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [camera, setCamera] = useState(false);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [saved, setSaved] = useState<{ total: number; productIds: string[] } | null>(null);
  const [marking, setMarking] = useState<Checked | null>(null);
  const current = useRef<Trip>(EMPTY);
  const saving = useRef(false);

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  async function read() {
    const list = await store.listShopping();
    const all = await store.outlook();
    setItems(list);
    setProducts(all);
    return all;
  }

  useEffect(() => {
    (async () => {
      const live = new Set((await read()).map((p) => p.id));
      const found = readTrip(await store.getSetting(RESTOCK_DRAFT));
      current.current = {
        ...found,
        lines: found.lines.filter((line) => live.has(line.productId)),
        marked: found.marked.filter((entry) => live.has(entry.productId)),
      };
      setTrip(current.current);
      setMoney(current.current.budget);
      setAsking(!current.current.budget);
      setReady(true);
    })().catch(say);
  }, [store]);

  function keep(next: Trip) {
    current.current = next;
    setTrip(next);
    setMessage('');
    store.setSetting(RESTOCK_DRAFT, JSON.stringify(next)).catch(say);
  }

  async function show() {
    const budget = parsePeso(money);
    if (!budget) return setMessage('Type your budget');
    try {
      const lines = current.current.lines;
      const { noCost } = await store.suggestShopping(budget, {
        productIds: lines.map((line) => line.productId),
        spentCentavos: [...lines, ...current.current.marked].reduce((sum, line) => sum + (parsePeso(line.paid) ?? 0), 0),
      });
      await read();
      keep({ ...current.current, budget: money.trim() });
      setAsking(false);
      if (noCost) setMessage(`${noCost} with no cost ${noCost === 1 ? 'was' : 'were'} left out.`);
    } catch (error) {
      say(error);
    }
  }

  function open(productId: string, all = products) {
    const product = all.find((p) => p.id === productId);
    if (!product) return;
    if (product.tracking === 'check') {
      const done = current.current.marked.find((entry) => entry.productId === productId);
      const usual = product.usualQty;
      setPicking(false);
      setMessage('');
      return setMarking({
        productId,
        name: product.name,
        baseUnit: product.baseUnit,
        paid: done?.paid ?? '',
        amount: done?.amount ?? (usual ? qtyText(usual, product.baseUnit) : ''),
      });
    }
    const got = current.current.lines.find((line) => line.productId === productId);
    const item = items.find((i) => i.productId === productId);
    const usual = product.pack?.packQty ?? product.usualQty ?? (product.baseUnit === 'gram' ? 1000 : 1);
    const need = item ? stillNeeded(item) : 0;
    const per = got ? got.packQty : need > 0 && need < usual ? need : usual;
    const count = got ? Number(got.count) : Math.max(1, Math.floor((need || usual) / per));
    setPicking(false);
    setMessage('');
    setConfirming({
      productId,
      count,
      per: qtyText(per, product.baseUnit),
      paid: got ? got.paid : priceFor(product, count * per),
      typed: !!got,
      always: !!got && got.label === 'pack' && got.packQty !== product.usualQty,
    });
  }

  /** The total follows the amount until the person types their own. */
  function change(product: Product, part: Partial<Confirming>) {
    setConfirming((was) => {
      if (!was) return was;
      const next = { ...was, ...part };
      if (!next.typed) next.paid = priceFor(product, next.count * (parseQty(next.per, product.baseUnit) ?? 0));
      return next;
    });
    setMessage('');
  }

  const dropMarked = (productId: string) => current.current.marked.filter((entry) => entry.productId !== productId);

  function confirmMarked(entry: Checked) {
    if (entry.paid.trim() && !parsePeso(entry.paid)) return setMessage('The total paid is not valid');
    if (entry.amount.trim() && !parseQty(entry.amount, entry.baseUnit)) return setMessage('The amount is not valid');
    keep({ ...current.current, marked: [...dropMarked(entry.productId), entry] });
    setMarking(null);
  }

  function confirmBought(product: Product, now: Confirming) {
    const packQty = parseQty(now.per, product.baseUnit);
    if (!packQty) return setMessage(product.baseUnit === 'gram' ? 'Enter the kilos in each pack' : 'Enter the pieces in each pack');
    if (!parsePeso(now.paid)) return setMessage('Enter the total paid');
    const label =
      product.usualQty === null ? 'pack' : packQty === product.usualQty ? product.usualLabel : now.always ? 'pack' : ONE_OFF;
    const line: Got = {
      productId: product.id,
      name: product.name,
      baseUnit: product.baseUnit,
      label,
      packQty,
      count: String(now.count),
      paid: now.paid,
    };
    const others = current.current.lines.filter((l) => l.productId !== product.id);
    keep({ ...current.current, lines: [...others, line] });
    setConfirming(null);
  }

  async function scanned(code: string) {
    setCamera(false);
    try {
      const found = await store.findByBarcode(code);
      if (!found) setNewCode(code);
      else if (products.find((p) => p.id === found.productId)?.source) setMessage('You grow or make this one.');
      else open(found.productId);
    } catch (error) {
      say(error);
    }
  }

  async function finish() {
    if (saving.current) return;
    saving.current = true;
    try {
      const lines = current.current.lines.map((line) => {
        const count = Number(line.count);
        const paid = parsePeso(line.paid);
        if (!count || !paid) throw new Error(`Check ${line.name}`);
        return {
          productId: line.productId,
          label: line.label,
          count,
          packQty: line.packQty,
          packCostCentavos: divideRounded(paid, count),
          paidCentavos: paid,
        };
      });
      // With the amount and the price known, the cost is updated; otherwise the item is only unmarked.
      const cleared: string[] = [];
      for (const entry of current.current.marked) {
        const qty = parseQty(entry.amount, entry.baseUnit);
        const paid = parsePeso(entry.paid);
        if (!qty || !paid) cleared.push(entry.productId);
        else lines.push({ productId: entry.productId, label: ONE_OFF, count: 1, packQty: qty, packCostCentavos: paid, paidCentavos: paid });
      }
      const total = [...current.current.lines, ...current.current.marked].reduce((sum, line) => sum + (parsePeso(line.paid) ?? 0), 0);
      await store.recordRestock({ place: 'Not stated', lines, cleared, clearSetting: RESTOCK_DRAFT });
      current.current = EMPTY;
      setTrip(EMPTY);
      setSaved({ total, productIds: lines.map((l) => l.productId) });
    } catch (error) {
      say(error);
    } finally {
      saving.current = false;
    }
  }

  if (saved) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{saved.productIds.length ? 'Added to your stock' : 'Bought'} · {formatPeso(saved.total)}</Text>
        <PriceSuggestions store={store} productIds={saved.productIds} />
        <BigButton label="Done" onPress={onDone} />
      </ScrollView>
    );
  }
  if (!ready) return <Text style={cards.sub}>{message || 'Please wait...'}</Text>;

  if (asking) {
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>How much is your budget?</Text>
        <Label text="Budget" required />
        <TextInput accessibilityLabel="Budget" style={cards.field} value={money} onChangeText={setMoney} keyboardType="decimal-pad" />
        <View style={styles.pair}>
          {[500, 1000, 2000].map((pesos) => (
            <View key={pesos} style={cards.grow}>
              <BigButton plain label={formatPeso(pesos * 100)} onPress={() => setMoney(String(pesos))} />
            </View>
          ))}
        </View>
        <BigButton label="Show what to buy" onPress={show} />
        {!!message && <Text style={cards.tag}>{message}</Text>}
        <BigButton plain label="Past purchases" onPress={() => setHistory(true)} />
        {history && (
          <RecentRestocks
            store={store}
            onClose={() => {
              setHistory(false);
              read().catch(say);
            }}
          />
        )}
      </ScrollView>
    );
  }

  const got = new Map(trip.lines.map((line) => [line.productId, line]));
  const checked = new Set(products.filter((p) => p.tracking === 'check').map((p) => p.id));
  const listed = items.filter((item) => !checked.has(item.productId) && (stillNeeded(item) > 0 || got.has(item.productId)));
  const bought = new Map(trip.marked.map((entry) => [entry.productId, entry]));
  /** What the family marked as low or out, and what was already bought of those. */
  const marked = products.filter((p) => !p.source && checked.has(p.id) && (p.mark === 'low' || p.mark === 'out' || bought.has(p.id)));
  const extra = trip.lines.filter((line) => !listed.some((item) => item.productId === line.productId));
  const spent = [...trip.lines, ...trip.marked].reduce((sum, line) => sum + (parsePeso(line.paid) ?? 0), 0);
  const left = (parsePeso(trip.budget) ?? 0) - spent;

  const row = (productId: string, name: string, line: string, done: boolean, index: number) => (
    <Pressable
      key={productId}
      accessibilityRole="button"
      accessibilityState={{ checked: done }}
      style={[cards.row, index > 0 && cards.divide, done && styles.done]}
      onPress={() => open(productId)}
    >
      <View style={cards.grow}>
        <Text style={cards.name}>{name}</Text>
        <Text style={cards.sub}>{line}</Text>
      </View>
      <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={colors.green} />
    </Pressable>
  );

  const boughtText = (line: Got) =>
    `${formatStock(Number(line.count) * line.packQty, line.baseUnit)} · paid ${formatPeso(parsePeso(line.paid) ?? 0)}`;

  /** What to say about a listed item not yet bought. */
  function planText(item: Item) {
    const need = stillNeeded(item);
    const plan = `${packsText(need, item.packQty, item.baseUnit)} · about ${formatPeso(costOf(need, item.packQty, item.packCostCentavos))}`;
    const product = products.find((p) => p.id === item.productId);
    if (!product) return plan;
    const why = product.stock <= 0 ? 'Out of stock' : product.avgPerDay === null ? 'Running low' : 'Running out';
    const earns = Math.round((product.avgPerDay ?? 0) * product.profitPerUnit);
    const still = item.boughtQty > 0 ? ' · still to buy' : '';
    return `${plan}${still}\n${why}${earns > 0 ? ` · earns about ${formatPeso(earns)} a day` : ''}`;
  }

  const rows = [
    ...listed.map((item, index) => {
      const line = got.get(item.productId);
      const short = line ? stillNeeded(item) - Number(line.count) * line.packQty : 0;
      const text = line
        ? boughtText(line) + (short > 0 ? ` · ${formatStock(short, item.baseUnit)} short` : '')
        : planText(item);
      return row(item.productId, item.name, text, !!line, index);
    }),
    ...extra.map((line, index) => row(line.productId, line.name, boughtText(line), true, listed.length + index)),
  ];

  const product = confirming && products.find((p) => p.id === confirming.productId);
  const perQty = product ? (parseQty(confirming!.per, product.baseUnit) ?? 0) : 0;
  const onList = product ? items.find((i) => i.productId === product.id && stillNeeded(i) > 0) : undefined;
  const perLabel = product?.baseUnit === 'gram' ? 'Kilos in each pack' : 'Pieces in each pack';
  const wanted = search.trim().toLowerCase();

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <Text style={cards.sub}>Budget {formatPeso(parsePeso(trip.budget) ?? 0)}</Text>
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => setAsking(true)}>
            <Text style={styles.linkText}>Change</Text>
          </Pressable>
        </View>
        {!!message && !confirming && <Text style={cards.tag}>{message}</Text>}
        {marked.length > 0 && (
          <>
            <Text style={cards.sub}>Marked by the family</Text>
            <View style={cards.card}>
              {marked.map((p, index) => {
                const entry = bought.get(p.id);
                const paid = entry && parsePeso(entry.paid);
                const line = entry ? `Bought${paid ? ` · paid ${formatPeso(paid)}` : ''}` : markText(p.mark);
                return row(p.id, p.name, line, !!entry, index);
              })}
            </View>
            {rows.length > 0 && <Text style={cards.sub}>Suggested</Text>}
          </>
        )}
        {rows.length > 0 && <View style={cards.card}>{rows}</View>}
        {!rows.length && !marked.length && <Text style={cards.sub}>Nothing needs buying within this budget.</Text>}
        <BigButton
          plain
          label="Add other item"
          onPress={() => {
            setSearch('');
            setPicking(true);
          }}
        />
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.top}>
          <Text style={styles.title}>
            {left < 0 ? 'Over' : 'Left'} {formatPeso(Math.abs(left))}
          </Text>
          <Text style={cards.sub}>Spent {formatPeso(spent)}</Text>
        </View>
        <View style={styles.pair}>
          <View style={cards.grow}>
            <BigButton label="Scan" onPress={() => setCamera(true)} />
          </View>
          <View style={cards.grow}>
            <BigButton plain label="Finish" disabled={!trip.lines.length && !trip.marked.length} onPress={finish} />
          </View>
        </View>
      </View>

      {product && confirming && (
        <Drawer title={product.name} onClose={() => setConfirming(null)}>
          <Text style={cards.sub}>
            {onList ? `On your list: ${packsText(stillNeeded(onList), onList.packQty, onList.baseUnit)}` : 'Not on your list'}
          </Text>
          <View style={styles.packs}>
            <Text style={cards.name}>Packs</Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fewer packs"
                style={styles.step}
                onPress={() => change(product, { count: Math.max(1, confirming.count - 1) })}
              >
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.stepText}>{confirming.count}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More packs"
                style={styles.step}
                onPress={() => change(product, { count: Math.min(999, confirming.count + 1) })}
              >
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          </View>
          <Label text={perLabel} required />
          <TextInput
            accessibilityLabel={perLabel}
            style={cards.field}
            value={confirming.per}
            keyboardType="decimal-pad"
            selectTextOnFocus
            onChangeText={(per) => change(product, { per })}
          />
          <Label text="Total paid" required />
          <TextInput
            accessibilityLabel="Total paid"
            style={cards.field}
            value={confirming.paid}
            keyboardType="decimal-pad"
            selectTextOnFocus
            onChangeText={(paid) => change(product, { paid, typed: true })}
          />
          {perQty > 0 && product.usualQty !== null && perQty !== product.usualQty && (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!confirming.always }}
              style={styles.always}
              onPress={() => change(product, { always: !confirming.always })}
            >
              <Ionicons name={confirming.always ? 'checkbox' : 'square-outline'} size={24} color={colors.green} />
              <Text style={cards.name}>Always this size</Text>
            </Pressable>
          )}
          <Text style={cards.name}>You get {formatStock(confirming.count * perQty, product.baseUnit)}</Text>
          {!!message && <Text style={cards.tag}>{message}</Text>}
          <BigButton label="Confirm" onPress={() => confirmBought(product, confirming)} />
          {got.has(product.id) && (
            <BigButton
              plain
              label="I did not buy this"
              onPress={() => {
                keep({ ...current.current, lines: current.current.lines.filter((l) => l.productId !== product.id) });
                setConfirming(null);
              }}
            />
          )}
          {onList && !got.has(product.id) && (
            <BigButton
              plain
              label="Remove from list"
              onPress={() => {
                setConfirming(null);
                store.setShoppingPacks(onList.id, 0).then(read).catch(say);
              }}
            />
          )}
          <BigButton plain label="Cancel" onPress={() => setConfirming(null)} />
        </Drawer>
      )}

      {marking && (
        <Drawer title={marking.name} onClose={() => setMarking(null)}>
          <Label text="Total paid, if you know it" />
          <TextInput
            accessibilityLabel="Total paid, if you know it"
            style={cards.field}
            value={marking.paid}
            keyboardType="decimal-pad"
            onChangeText={(paid) => setMarking({ ...marking, paid })}
          />
          <Label text={`How much did you buy, in ${marking.baseUnit === 'gram' ? 'kilos' : 'pieces'}? (only for the cost)`} />
          <TextInput
            accessibilityLabel="How much did you buy"
            style={cards.field}
            value={marking.amount}
            keyboardType="decimal-pad"
            selectTextOnFocus
            onChangeText={(amount) => setMarking({ ...marking, amount })}
          />
          {!!message && <Text style={cards.tag}>{message}</Text>}
          <BigButton label="Bought" onPress={() => confirmMarked(marking)} />
          {bought.has(marking.productId) && (
            <BigButton
              plain
              label="I did not buy this"
              onPress={() => {
                keep({ ...current.current, marked: dropMarked(marking.productId) });
                setMarking(null);
              }}
            />
          )}
          <BigButton plain label="Cancel" onPress={() => setMarking(null)} />
        </Drawer>
      )}

      {picking && (
        <Drawer title="Add other item" onClose={() => setPicking(false)}>
          <TextInput style={cards.field} value={search} onChangeText={setSearch} placeholder="Search" autoCorrect={false} />
          <ScrollView style={styles.picker} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {products
              .filter((p) => !p.source && p.name.toLowerCase().includes(wanted))
              .map((p, index) => (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  style={[cards.row, styles.choice, index > 0 && cards.divide]}
                  onPress={() => open(p.id)}
                >
                  <Text style={[cards.name, cards.grow]}>{p.name}</Text>
                  {p.usualQty !== null && <Text style={cards.sub}>{formatStock(p.usualQty, p.baseUnit)} a pack</Text>}
                </Pressable>
              ))}
          </ScrollView>
          <BigButton
            plain
            label="New product"
            onPress={() => {
              setPicking(false);
              setNewCode('');
            }}
          />
          <BigButton plain label="Cancel" onPress={() => setPicking(false)} />
        </Drawer>
      )}

      {camera && <BarcodeScanner onScanned={scanned} onClose={() => setCamera(false)} />}

      {newCode !== null && (
        <Modal visible animationType="slide" onRequestClose={() => setNewCode(null)}>
          <SafeAreaView style={styles.screen}>
            <QuickAdd
              store={store}
              barcode={newCode}
              noStock
              onDone={(productId) => {
                setNewCode(null);
                read()
                  .then((all) => open(productId, all))
                  .catch(say);
              }}
            />
            <BigButton plain label="Cancel" onPress={() => setNewCode(null)} />
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: space.s, paddingBottom: space.l },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.ink },
  pair: { flexDirection: 'row', gap: space.s },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { minHeight: height.other, justifyContent: 'center', paddingHorizontal: space.s },
  linkText: { fontSize: 16, fontWeight: 'bold', color: colors.green },
  done: { backgroundColor: colors.tint },
  bar: { gap: space.s, paddingTop: space.s, borderTopWidth: 1, borderTopColor: colors.line },
  packs: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    minHeight: 56,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  step: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 16, fontWeight: 'bold', color: colors.paper, minWidth: 24, textAlign: 'center' },
  always: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: height.other },
  picker: { maxHeight: 280, backgroundColor: colors.paper, borderRadius: radius.m },
  choice: { minHeight: 56 },
});
