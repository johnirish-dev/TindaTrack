/** Taking payment: cash with change, or utang for a named customer. */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso, parsePeso } from '../logic/money';
import { BigButton, Sheet } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

const BILLS = [20, 50, 100, 200, 500, 1000];

export function CashSheet(props: { totalCentavos: number; onPay: (cashCentavos: number) => void; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const cash = parsePeso(typed);
  return (
    <Sheet title={`Total ${formatPeso(props.totalCentavos)}`} onClose={props.onClose}>
      <Text style={styles.text}>Money received</Text>
      {BILLS.filter((bill) => bill * 100 >= props.totalCentavos).map((bill) => (
        <BigButton key={bill} label={`₱${bill}`} onPress={() => props.onPay(bill * 100)} />
      ))}
      <TextInput
        accessibilityLabel="Other amount"
        placeholder="Other amount"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={typed}
        onChangeText={setTyped}
        keyboardType="decimal-pad"
      />
      {cash !== null && cash < props.totalCentavos && <Text style={styles.warning}>Not enough cash</Text>}
      <BigButton
        label="Take this amount"
        disabled={cash === null || cash < props.totalCentavos}
        onPress={() => props.onPay(cash!)}
      />
      <BigButton plain label="Back" onPress={props.onClose} />
    </Sheet>
  );
}

type Suki = Awaited<ReturnType<Store['listSuki']>>[number];

export function UtangSheet(props: {
  store: Store;
  totalCentavos: number;
  onPick: (suki: { id: string; name: string }) => void;
  onClose: () => void;
}) {
  const [suki, setSuki] = useState<Suki[]>([]);
  const [typed, setTyped] = useState('');
  /** No id yet for a name that is not stored. */
  const [chosen, setChosen] = useState<{ id?: string; name: string; owedCentavos?: number } | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    props.store.listSuki().then(setSuki, (error) => setMessage(String(error)));
  }, [props.store]);

  const name = typed.trim();
  const matches = suki.filter((s) => s.name.toLowerCase().includes(name.toLowerCase()));
  const exists = suki.some((s) => s.name.toLowerCase() === name.toLowerCase());

  const confirming = useRef(false);

  // Stored only here, so pressing Back keeps no name.
  async function confirmUtang(suki: { id?: string; name: string }) {
    // A double tap must not add the same customer twice.
    if (confirming.current) return;
    confirming.current = true;
    try {
      props.onPick({ id: suki.id ?? (await props.store.addSuki(suki.name)), name: suki.name });
    } catch (error) {
      confirming.current = false;
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  // Utang names a person, so confirm before putting it on them.
  if (chosen) {
    return (
      <Sheet title={`Put ${formatPeso(props.totalCentavos)} on ${chosen.name}'s utang?`} onClose={props.onClose}>
        {!!chosen.owedCentavos && (
          <Text style={styles.text}>
            Owes {formatPeso(chosen.owedCentavos)} now, {formatPeso(chosen.owedCentavos + props.totalCentavos)} after this.
          </Text>
        )}
        <BigButton label="Yes, save as utang" onPress={() => confirmUtang(chosen)} />
        {!!message && <Text style={styles.warning}>{message}</Text>}
        <BigButton plain label="Back" onPress={() => setChosen(null)} />
      </Sheet>
    );
  }

  return (
    <Sheet title="Who is it for?" onClose={props.onClose}>
      <TextInput
        accessibilityLabel="Customer name"
        placeholder="Search or type a new name"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={typed}
        onChangeText={setTyped}
        autoCorrect={false}
      />
      {matches.map((s) => (
        <BigButton
          key={s.id}
          plain
          // No amounts here: a waiting customer must not see others' debts.
          label={s.name}
          onPress={() => setChosen(s)}
        />
      ))}
      {!!name && !exists && <BigButton label={`Add new customer "${name}"`} onPress={() => setChosen({ name })} />}
      {!!message && <Text style={styles.warning}>{message}</Text>}
      <BigButton plain label="Back" onPress={props.onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
});
