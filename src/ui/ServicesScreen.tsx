/** Cash-in, cash-out and load: a record of each, with the fee earned. */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Service, Store } from '../db/store';
import { formatPeso, parsePeso } from '../logic/money';
import { manilaDay } from '../logic/time';
import { cards } from './cards';
import { Label } from './Label';
import { Select } from './Select';
import { UndoReason } from './RecentSales';
import { BigButton } from './Sheet';
import { Text, TextInput } from './Text';
import { space } from './theme';

type Row = Awaited<ReturnType<Store['recentServices']>>[number];

const NAMES: Record<Service, string> = { cashin: 'Cash-in', cashout: 'Cash-out', load: 'Load' };

/** Who hands what to whom, so the money is not swapped by mistake. */
function summary(kind: Service, amount: number, fee: number): string {
  const total = formatPeso(amount + fee);
  if (kind === 'cashin') return `Customer gives you ${total} cash. You send ${formatPeso(amount)} by GCash.`;
  if (kind === 'cashout') return `Customer sends you ${total} by GCash. You give ${formatPeso(amount)} cash.`;
  return `Customer pays ${total} for ${formatPeso(amount)} load.`;
}

export function ServicesScreen({ store }: { store: Store }) {
  const [kind, setKind] = useState<Service>('cashin');
  const [amountText, setAmount] = useState('');
  const [feeText, setFee] = useState('');
  const [message, setMessage] = useState('');
  const [recent, setRecent] = useState<Row[]>([]);
  const [undoing, setUndoing] = useState<string | null>(null);
  const saving = useRef(false);
  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));

  const read = () => store.recentServices().then(setRecent, say);
  useEffect(() => {
    read();
  }, [store]);

  const amount = parsePeso(amountText);
  const fee = feeText.trim() ? parsePeso(feeText) : 0;

  async function save() {
    if (!amount) return setMessage('Type the amount');
    if (fee === null) return setMessage('Check the fee');
    if (saving.current) return;
    saving.current = true;
    try {
      await store.recordService(kind, amount, fee);
      setAmount('');
      setFee('');
      setMessage(`Saved. You earned ${formatPeso(fee)}.`);
      await read();
    } catch (error) {
      say(error);
    } finally {
      saving.current = false;
    }
  }

  const label = kind === 'load' ? 'Load amount' : 'Amount';
  const box = (name: string, value: string, set: (text: string) => void, required = false) => (
    <>
      <Label text={name} required={required} />
      <TextInput
        accessibilityLabel={name}
        style={cards.field}
        value={value}
        keyboardType="decimal-pad"
        onChangeText={(text) => {
          set(text);
          setMessage('');
        }}
      />
    </>
  );

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Select
        label="What is it?"
        value={kind}
        options={(Object.keys(NAMES) as Service[]).map((k) => ({ value: k, label: NAMES[k] }))}
        onChange={(next) => {
          setKind(next);
          setMessage('');
        }}
      />
      {box(label, amountText, setAmount, true)}
      {box('Your fee', feeText, setFee)}
      <View style={[cards.card, styles.pad]}>
        <Text style={cards.sub}>{amount && fee !== null ? summary(kind, amount, fee) : 'Type the amount.'}</Text>
      </View>
      <BigButton label="Save" onPress={save} />
      {!!message && <Text style={cards.tag}>{message}</Text>}
      <Text style={cards.sub}>Do the transfer in GCash first. This app only records it.</Text>

      {recent.length > 0 && <Text style={cards.heading}>Recent</Text>}
      {recent.length > 0 && (
        <View style={cards.card}>
          {recent.map((row, index) => (
            <View key={row.id} style={[cards.row, index > 0 && cards.divide]}>
              <View style={cards.grow}>
                <Text style={cards.name}>
                  {NAMES[row.kind]} {formatPeso(row.amountCentavos)}
                </Text>
                <Text style={cards.sub}>
                  {manilaDay(row.at)} · fee {formatPeso(row.feeCentavos)}
                </Text>
                {row.voidReason !== null && <Text style={cards.tag}>Undone: {row.voidReason}</Text>}
              </View>
              {row.voidReason === null && <BigButton plain label="Undo" onPress={() => setUndoing(row.id)} />}
            </View>
          ))}
        </View>
      )}
      {undoing && (
        <UndoReason
          title="Why undo this?"
          keepLabel="Keep it"
          reasons={['Wrong amount', 'Did not go through']}
          run={(reason) => store.voidService(undoing, reason)}
          onDone={async () => {
            setUndoing(null);
            setMessage('');
            await read();
          }}
          onClose={() => setUndoing(null)}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.s, paddingBottom: space.xl },
  pad: { padding: space.l },
});
