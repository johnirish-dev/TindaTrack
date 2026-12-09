/** The form for adding or changing a product. */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type KeyboardTypeOptions } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso, parsePeso } from '../logic/money';
import { isBelowCost, PROFIT_PERCENTS, suggestedPrice } from '../logic/pricing';
import {
  emptyForm,
  emptySize,
  oddAmount,
  parseQty,
  pesoText,
  qtyText,
  toProduct,
  typedCost,
  type BaseUnit,
  type ProductForm,
  type SizeRow,
} from '../logic/productForm';
import { BarcodeScanner } from './BarcodeScanner';
import { confirm } from './confirm';
import { cards } from './cards';
import { Label } from './Label';
import { Select } from './Select';
import { sellingText } from './sellingText';
import { Text, TextInput } from './Text';
import { colors, height, radius } from './theme';

const USUAL_CATEGORIES = ['Drinks', 'Food', 'Home', 'Vegetables', 'Other'];

const LOOSE_SIZES = [
  ['1/4 kilo', '0.25'],
  ['1/2 kilo', '0.5'],
  ['1 kilo', '1'],
  ['5 pesos', ''],
  ['10 pesos', ''],
];

type Saved = Awaited<ReturnType<Store['getProduct']>>;

function formOf(saved: Saved): ProductForm {
  return {
    ...emptyForm(saved.baseUnit),
    name: saved.name,
    category: saved.category,
    source: saved.source ?? undefined,
    lowStock: saved.lowStockQty ? qtyText(saved.lowStockQty, saved.baseUnit) : '',
    sizes: saved.units.map((unit) => ({
      id: unit.id,
      label: unit.label,
      qty: qtyText(unit.baseQty, saved.baseUnit),
      price: unit.priceCentavos === null ? '' : pesoText(unit.priceCentavos),
      barcode: unit.barcodes[0] ?? '',
      otherBarcodes: unit.barcodes.slice(1),
      isPurchase: unit.isPurchase === 1,
      quickButton: unit.quickButton === 1,
    })),
  };
}

/** Null for numbers too large to calculate with, instead of a crash. */
function suggestion(paidCentavos: number, forQty: number, baseQty: number, percent: number): number | null {
  try {
    return suggestedPrice(paidCentavos, forQty, baseQty, percent);
  } catch {
    return null;
  }
}

function Field(props: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  keyboard?: KeyboardTypeOptions;
  required?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Label style={styles.label} text={props.label} required={props.required} />
      <TextInput
        accessibilityLabel={props.label}
        style={styles.input}
        value={props.value}
        onChangeText={props.onChange}
        keyboardType={props.keyboard}
        autoCorrect={false}
      />
    </View>
  );
}

function Choice({ label, chosen, onPress }: { label: string; chosen?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={[styles.choice, chosen && styles.chosen]} onPress={onPress}>
      <Text style={[styles.choiceText, chosen && styles.chosenText]}>{label}</Text>
    </Pressable>
  );
}

type Props = { store: Store; productId?: string; onDone: () => void };

export function ProductEditor({ store, productId, onDone }: Props) {
  const [form, setForm] = useState<ProductForm | null>(productId ? null : emptyForm());
  const [saved, setSaved] = useState<Saved>();
  const [categories, setCategories] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  /** Which size the camera is reading for. */
  const [scanning, setScanning] = useState<number | null>(null);
  /** Sizes typed for each way of selling, so switching back loses nothing. */
  const sizesFor = useRef<Partial<Record<BaseUnit, SizeRow[]>>>({});

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  const [selling, setSelling] = useState('');
  useEffect(() => {
    if (!productId) return;
    store.outlook().then((all) => {
      const found = all.find((p) => p.id === productId);
      if (found) setSelling(sellingText(found));
    }, say);
  }, [store, productId]);

  useEffect(() => {
    store.listProducts().then((all) => setCategories([...new Set(all.map((p) => p.category))].sort()), say);
    if (!productId) return;
    store.getProduct(productId).then((found) => {
      setSaved(found);
      setForm(formOf(found));
    }, say);
  }, [store, productId]);

  if (!form) return <Text style={styles.message}>{message || 'Please wait...'}</Text>;

  const loose = form.baseUnit === 'gram';
  const change = (part: Partial<ProductForm>) => {
    setForm({ ...form, ...part });
    setMessage('');
  };
  const changeSize = (index: number, part: Partial<SizeRow>) =>
    change({ sizes: form.sizes.map((size, i) => (i === index ? { ...size, ...part } : size)) });
  const addSize = (label: string, qty: string) => change({ sizes: [...form.sizes, emptySize(label, qty)] });

  // A cost typed now wins over the one from the stock history.
  const history = saved?.inventory.costKnown && saved.baseUnit === form.baseUnit ? saved.inventory : null;
  const cost =
    typedCost(form) ?? (history ? { paidCentavos: history.unitCentavos, forQty: history.unitQty } : null);
  const costPerUnit = cost ? Math.round((cost.paidCentavos * (loose ? 1000 : 1)) / cost.forQty) : null;

  function switchTo(baseUnit: BaseUnit) {
    if (baseUnit === form!.baseUnit) return;
    sizesFor.current[form!.baseUnit] = form!.sizes;
    change({ baseUnit, sizes: sizesFor.current[baseUnit] ?? emptyForm(baseUnit).sizes });
  }

  async function save() {
    setBusy(true);
    try {
      const product = toProduct(form!.source ? { ...form!, paid: '', paidFor: '' } : form!);
      // Without a cost there is no profit figure, so a new product needs one.
      if (!productId && !form!.source && !typedCost(form!)) throw new Error('Enter the cost: amount paid and for how many');
      const question = oddAmount(product);
      if (question && !(await confirm('Check the amount', question, 'Yes, save'))) return setBusy(false);
      if (productId) await store.updateProduct(productId, product);
      else await store.addProduct(product);
      onDone();
    } catch (error) {
      say(error);
      setBusy(false);
    }
  }

  const remove = async () => {
    const ok = await confirm('Remove product?', `${form.name} will be removed from the list. Old sales are kept.`, 'Remove', true);
    if (ok) await store.removeProduct(productId!).then(onDone, say);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!!selling && <Text style={styles.note}>{selling}</Text>}
      <Field label="Name" required value={form.name} onChange={(name) => change({ name })} />
      <Select
        label="Category"
        value={form.category}
        options={[...new Set([...categories, ...USUAL_CATEGORIES, form.category])]
          .filter(Boolean)
          .sort()
          .map((name) => ({ value: name, label: name }))}
        addNew="New category"
        onChange={(category) => change({ category })}
      />

      {saved?.hasHistory ? (
        <Text style={styles.note}>Sold {loose ? 'by weight (kilo and tingi)' : 'by piece'}.</Text>
      ) : (
        <Select
          label="How it is sold"
          value={form.baseUnit}
          options={[
            { value: 'piece', label: 'By piece' },
            { value: 'gram', label: 'By weight (kilo and tingi)' },
          ]}
          onChange={switchTo}
        />
      )}

      <Select
        label="Where it comes from"
        value={form.source ?? 'bought'}
        options={[
          { value: 'bought', label: 'I buy it' },
          { value: 'grown', label: 'I grow it' },
          { value: 'made', label: 'I make it' },
        ]}
        onChange={(source) => change({ source: source === 'bought' ? undefined : source })}
      />

      {!form.source && history && costPerUnit !== null && (
        <View style={[cards.card, cards.hero]}>
          <Text style={cards.sub}>Cost now</Text>
          <Text style={cards.money}>{formatPeso(costPerUnit)}</Text>
          <Text style={cards.sub}>a {loose ? 'kilo' : 'piece'} · changes when you buy stock</Text>
        </View>
      )}
      {!form.source && !history && (
        <>
          <Text style={styles.heading}>{productId ? 'Cost (not set yet)' : 'Cost'}</Text>
          <Field label="Total amount paid" required={!productId} value={form.paid} onChange={(paid) => change({ paid })} keyboard="decimal-pad" />
          <Field
            label={loose ? 'For how many kilos' : 'For how many pieces'}
            required={!productId}
            value={form.paidFor}
            onChange={(paidFor) => change({ paidFor })}
            keyboard="decimal-pad"
          />
          {costPerUnit !== null && (
            <Text style={styles.note}>
              Cost: {formatPeso(costPerUnit)} per {loose ? 'kilo' : 'piece'}
            </Text>
          )}
        </>
      )}

      <Text style={styles.heading}>Sizes and prices</Text>
      {loose && <Text style={styles.note}>A price for 1 kilo is required.</Text>}
      {form.sizes.map((size, index) => {
        const baseQty = parseQty(size.qty, form.baseUnit);
        const price = parsePeso(size.price);
        const below = cost && baseQty && price && isBelowCost(price, cost.paidCentavos, cost.forQty, baseQty);
        return (
          <View key={size.id ?? index} style={styles.card}>
            <Field label="Size name" required value={size.label} onChange={(label) => changeSize(index, { label })} />
            <Field
              label={loose ? 'Amount (kilo)' : 'Pieces inside'}
              required
              value={size.qty}
              onChange={(qty) => changeSize(index, { qty })}
              keyboard="decimal-pad"
            />
            <Field label="Price" required={loose ? size.qty.trim() === '1' : form.sizes.length === 1} value={size.price} onChange={(price) => changeSize(index, { price })} keyboard="decimal-pad" />
            {!loose && (
              <Choice
                label="Show as a button on Benta"
                chosen={size.quickButton === true}
                onPress={() => changeSize(index, { quickButton: !size.quickButton })}
              />
            )}
            {cost && baseQty && (
              <View style={styles.row}>
                {PROFIT_PERCENTS.map((percent) => {
                  const suggested = suggestion(cost.paidCentavos, cost.forQty, baseQty, percent);
                  if (suggested === null) return null;
                  return (
                    <Choice
                      key={percent}
                      label={`+${percent}% ₱${pesoText(suggested)}`}
                      chosen={price === suggested}
                      onPress={() => changeSize(index, { price: pesoText(suggested) })}
                    />
                  );
                })}
              </View>
            )}
            {below && <Text style={styles.warning}>Below cost!</Text>}
            <Field
              label="Barcode (optional)"
              value={size.barcode}
              onChange={(barcode) => changeSize(index, { barcode })}
              keyboard="number-pad"
            />
            <Choice label="Scan barcode" onPress={() => setScanning(index)} />
            {form.sizes.length > 1 && (
              <Choice label="Remove size" onPress={() => change({ sizes: form.sizes.filter((_, i) => i !== index) })} />
            )}
          </View>
        );
      })}
      <View style={styles.row}>
        {loose &&
          LOOSE_SIZES.filter(([label]) => !form.sizes.some((size) => size.label === label)).map(([label, qty]) => (
            <Choice key={label} label={`+ ${label}`} onPress={() => addSize(label, qty)} />
          ))}
        <Choice label="+ Another size" onPress={() => addSize('', '')} />
      </View>
      <Text style={styles.note}>No price = used for buying only (such as a sack or box).</Text>

      {!productId && (
        <Field
          label={loose ? 'Stock now (kilo)' : 'Stock now (pieces)'}
          value={form.stock}
          onChange={(stock) => change({ stock })}
          keyboard="decimal-pad"
        />
      )}
      <Field
        label={loose ? 'Low stock at (kilo)' : 'Low stock at (pieces)'}
        value={form.lowStock}
        onChange={(lowStock) => change({ lowStock })}
        keyboard="decimal-pad"
      />

      {!!message && <Text style={styles.warning}>{message}</Text>}
      <Pressable accessibilityRole="button" style={styles.save} disabled={busy} onPress={save}>
        <Text style={styles.saveText}>Save</Text>
      </Pressable>
      {productId && <Choice label="Remove product" onPress={remove} />}
      {scanning !== null && (
        <BarcodeScanner
          onClose={() => setScanning(null)}
          onScanned={(code) => {
            changeSize(scanning, { barcode: code });
            setScanning(null);
          }}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  field: { gap: 4 },
  label: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 10, fontSize: 16, color: colors.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, justifyContent: 'center', borderWidth: 2, borderColor: colors.green, borderRadius: radius.s, paddingHorizontal: 12 },
  chosen: { backgroundColor: colors.green },
  choiceText: { fontSize: 16, fontWeight: 'bold', color: colors.green, textAlign: 'center' },
  chosenText: { color: colors.paper },
  heading: { fontSize: 16, fontWeight: 'bold', color: colors.ink, marginTop: 8 },
  card: { gap: 8, backgroundColor: colors.paper, borderRadius: radius.m, padding: 10 },
  note: { fontSize: 16, color: colors.muted },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
  message: { fontSize: 16, color: colors.ink, padding: 16 },
  save: { minHeight: height.main, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.green, borderRadius: radius.s },
  saveText: { color: colors.paper, fontSize: 16, fontWeight: 'bold' },
});
