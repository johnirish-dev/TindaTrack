/** Record what was bought: packs and the total paid. Stock and cost update. */
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RESTOCK_DRAFT, type Store } from '../db/store';
import { divideRounded, formatPeso, parsePeso } from '../logic/money';
import { pesoText, parseQty } from '../logic/productForm';
import { formatStock } from '../logic/quantity';
import { PickProduct } from './PickProduct';
import { PriceSuggestions } from './PriceSuggestions';
import { QuickAdd } from './QuickAdd';
import { RecentRestocks } from './RecentRestocks';
import { BigButton, Sheet } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

type Line = {
  key: string;
  productId: string;
  name: string;
  label: string;
  packQty: number;
  baseUnit: 'piece' | 'gram';
  count: string;
  paid: string;
  /** Once the person types the total, it is no longer worked out from the count. */
  paidTouched: boolean;
  lastPack: number | null;
};

type Draft = { lines: Line[]; place: string };

function readDraft(text: string | undefined, live: Set<string>): Draft {
  try {
    const saved = JSON.parse(text ?? '{}');
    if (!Array.isArray(saved.lines)) return { lines: [], place: '' };
    const lines = (saved.lines as Line[]).filter(
      (line) => line && typeof line.productId === 'string' && live.has(line.productId) && Number.isSafeInteger(line.packQty),
    );
    return { lines, place: typeof saved.place === 'string' ? saved.place : '' };
  } catch {
    return { lines: [], place: '' };
  }
}

export function RestockScreen({ store, onDone }: { store: Store; onDone: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState('');
  const [choosing, setChoosing] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [saved, setSaved] = useState<{ total: number; productIds: string[] } | null>(null);
  const now = useRef<Draft>({ lines: [], place: '' });
  const saving = useRef(false);

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  useEffect(() => {
    (async () => {
      const live = new Set((await store.listProducts()).map((p) => p.id));
      now.current = readDraft(await store.getSetting(RESTOCK_DRAFT), live);
      setDraft(now.current);
    })().catch(say);
  }, [store]);

  function keep(next: Draft) {
    now.current = next;
    setDraft(next);
    setMessage('');
    store.setSetting(RESTOCK_DRAFT, JSON.stringify(next)).catch(say);
  }

  const change = (key: string, part: Partial<Line>) =>
    keep({ ...now.current, lines: now.current.lines.map((line) => (line.key === key ? { ...line, ...part } : line)) });

  async function addLine(productId: string, unitId: string): Promise<string> {
    const product = await store.getProduct(productId);
    const unit = product.units.find((u) => u.id === unitId)!;
    const key = `${productId}|${unit.baseQty}`;
    if (now.current.lines.some((line) => line.key === key)) {
      const already = `${product.name} (${unit.label}) is already in the list. Change the number there.`;
      setChoosing(null);
      setMessage(already);
      return already;
    }
    const lastPack = (await store.lastPackCost(productId, unit.baseQty)) ?? null;
    const line: Line = {
      key,
      productId,
      name: product.name,
      label: unit.label,
      packQty: unit.baseQty,
      baseUnit: product.baseUnit,
      count: '1',
      paid: lastPack === null ? '' : pesoText(lastPack),
      paidTouched: false,
      lastPack,
    };
    keep({ ...now.current, lines: [...now.current.lines, line] });
    setChoosing(null);
    return `Added ${product.name} (${unit.label})`;
  }

  /** A scanned barcode says which pack; a tapped name asks. */
  async function pick(productId: string, unitId?: string): Promise<string | void> {
    try {
      if (unitId) return await addLine(productId, unitId);
      setChoosing(productId);
    } catch (error) {
      say(error);
    }
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      const lines = now.current.lines.map((line) => {
        const count = /^\d{1,4}$/.test(line.count.trim()) ? Number(line.count) : 0;
        const paid = parsePeso(line.paid);
        if (!count) throw new Error(`Enter how many packs of ${line.name}`);
        if (!paid) throw new Error(`Enter the total paid for ${line.name}`);
        return {
          productId: line.productId,
          label: line.label,
          count,
          packQty: line.packQty,
          packCostCentavos: divideRounded(paid, count),
          paidCentavos: paid,
        };
      });
      if (!lines.length) throw new Error('Add the items you bought');
      await store.recordRestock({ place: now.current.place.trim() || 'Not stated', lines, clearSetting: RESTOCK_DRAFT });
      now.current = { lines: [], place: '' };
      setDraft(now.current);
      setSaved({ total: lines.reduce((sum, line) => sum + line.paidCentavos, 0), productIds: lines.map((l) => l.productId) });
    } catch (error) {
      say(error);
    } finally {
      saving.current = false;
    }
  }

  if (saved) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Restock saved · {formatPeso(saved.total)}</Text>
        <PriceSuggestions store={store} productIds={saved.productIds} />
        <BigButton label="Done" onPress={onDone} />
      </ScrollView>
    );
  }
  if (!draft) return <Text style={styles.text}>{message || 'Please wait...'}</Text>;

  const total = draft.lines.reduce((sum, line) => sum + (parsePeso(line.paid) ?? 0), 0);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PickProduct store={store} onPick={pick} onUnknown={setNewCode} />

        {draft.lines.map((line) => (
          <View key={line.key} style={styles.card}>
            <Text style={styles.name}>{line.name}</Text>
            <Text style={styles.text}>
              {line.label} · {formatStock(line.packQty, line.baseUnit)} each
            </Text>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text style={styles.text}>Packs bought</Text>
                <TextInput
                  accessibilityLabel={`Packs of ${line.name}`}
                  style={styles.input}
                  value={line.count}
                  keyboardType="number-pad"
                  maxLength={4}
                  selectTextOnFocus
                  onChangeText={(text) => {
                    const count = text.replace(/\D/g, '');
                    const auto = !line.paidTouched && line.lastPack !== null && Number(count) > 0;
                    change(line.key, { count, ...(auto ? { paid: pesoText(line.lastPack! * Number(count)) } : {}) });
                  }}
                />
              </View>
              <View style={styles.grow}>
                <Text style={styles.text}>Total paid</Text>
                <TextInput
                  accessibilityLabel={`Total paid for ${line.name}`}
                  style={styles.input}
                  value={line.paid}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  onChangeText={(paid) => change(line.key, { paid, paidTouched: true })}
                />
              </View>
            </View>
            {line.lastPack !== null && <Text style={styles.text}>Last time: {formatPeso(line.lastPack)} per pack</Text>}
            <BigButton plain label="Remove" onPress={() => keep({ ...draft, lines: draft.lines.filter((l) => l.key !== line.key) })} />
          </View>
        ))}

        <TextInput
          accessibilityLabel="Where did you buy"
          style={styles.input}
          value={draft.place}
          placeholder="Where did you buy? (optional)"
          placeholderTextColor={colors.muted}
          onChangeText={(place) => keep({ ...draft, place })}
        />
        {!!message && <Text style={styles.warning}>{message}</Text>}
        <BigButton plain label="Recent restocks" onPress={() => setHistory(true)} />
      </ScrollView>

      <View style={styles.bar}>
        <Text style={styles.total}>Total {formatPeso(total)}</Text>
        <BigButton label="Save restock" disabled={!draft.lines.length} onPress={save} />
      </View>

      {choosing && <PackChooser store={store} productId={choosing} onPick={(id) => addLine(choosing, id).catch(say)} onClose={() => setChoosing(null)} />}
      {newCode !== null && (
        <Modal visible animationType="slide" onRequestClose={() => setNewCode(null)}>
          <SafeAreaView style={styles.screen}>
            <QuickAdd
              store={store}
              barcode={newCode}
              noStock
              onDone={(productId) => {
                setNewCode(null);
                pick(productId);
              }}
            />
            <BigButton plain label="Cancel" onPress={() => setNewCode(null)} />
          </SafeAreaView>
        </Modal>
      )}
      {history && <RecentRestocks store={store} onClose={() => setHistory(false)} />}
    </View>
  );
}

/** Which pack was bought, with a way to add one that is missing. */
function PackChooser(props: { store: Store; productId: string; onPick: (unitId: string) => void; onClose: () => void }) {
  const [product, setProduct] = useState<Awaited<ReturnType<Store['getProduct']>>>();
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');

  const read = () => props.store.getProduct(props.productId).then(setProduct);
  useEffect(() => {
    read();
  }, [props.productId]);

  async function addPack() {
    try {
      const qty = parseQty(amount, product!.baseUnit);
      if (!qty) throw new Error(product!.baseUnit === 'gram' ? 'Enter the kilos in the pack' : 'Enter the pieces in the pack');
      props.onPick(await props.store.addPackSize(props.productId, label, qty));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  if (!product) return null;
  return (
    <Sheet title={`Which pack of ${product.name}?`} onClose={props.onClose}>
      {product.units.map((unit) => (
        <BigButton key={unit.id} label={`${unit.label} · ${formatStock(unit.baseQty, product.baseUnit)}`} onPress={() => props.onPick(unit.id)} />
      ))}
      <Text style={styles.text}>Not listed? Add the pack you bought:</Text>
      <TextInput accessibilityLabel="New pack name" style={styles.input} value={label} placeholder="Name, such as box 12" placeholderTextColor={colors.muted} onChangeText={setLabel} />
      <TextInput
        accessibilityLabel={product.baseUnit === 'gram' ? 'Kilos in the pack' : 'Pieces in the pack'}
        style={styles.input}
        value={amount}
        placeholder={product.baseUnit === 'gram' ? 'Kilos in the pack' : 'Pieces in the pack'}
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
        onChangeText={setAmount}
      />
      {!!message && <Text style={styles.warning}>{message}</Text>}
      <BigButton label="Add this pack" onPress={addPack} />
      <BigButton plain label="Back" onPress={props.onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: 12, paddingBottom: 16 },
  title: { fontSize: 22, fontWeight: 'bold', color: colors.ink },
  card: { gap: 8, backgroundColor: colors.paper, borderRadius: radius.m, padding: 10 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 10, fontSize: 16, color: colors.ink },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
  bar: { gap: 8, paddingVertical: 8, borderTopWidth: 2, borderColor: colors.ink },
  total: { fontSize: 18, fontWeight: 'bold', color: colors.ink },
});
