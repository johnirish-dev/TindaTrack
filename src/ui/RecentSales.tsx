/** The latest sales, and undoing a wrong one with a reason. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso } from '../logic/money';
import { manilaDay } from '../logic/time';
import { BigButton, Sheet } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

const REASONS = ['Wrong item or amount', 'Customer cancelled'];

/** Asks why, then undoes the sale: stock and utang go back. */
export function UndoSale(props: { store: Store; saleId: string; onDone: () => void; onClose: () => void }) {
  return (
    <UndoReason
      title="Why undo this sale?"
      keepLabel="Keep the sale"
      reasons={REASONS}
      run={(reason) => props.store.voidSale(props.saleId, reason)}
      onDone={props.onDone}
      onClose={props.onClose}
    />
  );
}

/** Asks for a reason, then runs the undo. */
export function UndoReason(props: {
  title: string;
  keepLabel: string;
  /** Common reasons, one tap each. */
  reasons: string[];
  run: (reason: string) => Promise<void>;
  onDone: () => void;
  onClose: () => void;
}) {
  const [other, setOther] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function undo(reason: string) {
    setBusy(true);
    try {
      await props.run(reason);
      props.onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  return (
    <Sheet title={props.title} onClose={props.onClose}>
      {props.reasons.map((reason) => (
        <BigButton key={reason} label={reason} disabled={busy} onPress={() => undo(reason)} />
      ))}
      <TextInput
        accessibilityLabel="Other reason"
        placeholder="Other reason"
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={other}
        onChangeText={setOther}
      />
      <BigButton label="Undo with this reason" disabled={busy || !other.trim()} onPress={() => undo(other)} />
      {!!message && <Text style={styles.warning}>{message}</Text>}
      <BigButton plain label={props.keepLabel} onPress={props.onClose} />
    </Sheet>
  );
}

type Sale = Awaited<ReturnType<Store['recentSales']>>[number];

const clock = (at: number) => new Date(at + 8 * 60 * 60 * 1000).toISOString().slice(11, 16);

export function RecentSales(props: { store: Store; onUndone: (saleId: string) => void; onClose: () => void }) {
  const { store, onClose } = props;
  const [sales, setSales] = useState<Sale[]>();
  const [undoing, setUndoing] = useState<string | null>(null);

  useEffect(() => {
    store.recentSales().then(setSales);
  }, [store]);

  if (undoing) {
    return (
      <UndoSale
        store={store}
        saleId={undoing}
        onClose={() => setUndoing(null)}
        onDone={() => props.onUndone(undoing)}
      />
    );
  }

  return (
    <Sheet title="Recent sales" onClose={onClose}>
      <BigButton plain label="Back" onPress={onClose} />
      {sales?.length === 0 && <Text style={styles.text}>No sales yet</Text>}
      {sales?.map((sale) => (
        <View key={sale.id} style={styles.sale}>
          <Text style={styles.total}>{formatPeso(sale.totalCentavos)}</Text>
          <Text style={styles.text}>
            {manilaDay(sale.at)} {clock(sale.at)} · {sale.via === 'gcash' ? 'GCash' : sale.payment} ·{' '}
            {sale.userName}
          </Text>
          <Text style={styles.text}>{sale.items}</Text>
          {sale.voidedAt === null ? (
            <BigButton plain label="Undo" onPress={() => setUndoing(sale.id)} />
          ) : (
            <Text style={styles.warning}>Undone: {sale.voidReason}</Text>
          )}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sale: { gap: 4, padding: 14, backgroundColor: colors.paper, borderRadius: radius.m },
  total: { fontSize: 18, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.muted },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
});
