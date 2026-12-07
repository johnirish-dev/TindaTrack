/** The latest restocks, and undoing a wrong one with a reason. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso } from '../logic/money';
import { manilaDay } from '../logic/time';
import { UndoReason } from './RecentSales';
import { BigButton, Sheet } from './Sheet';
import { Text } from './Text';
import { colors, radius } from './theme';

type Restock = Awaited<ReturnType<Store['recentRestocks']>>[number];

export function RecentRestocks({ store, onClose }: { store: Store; onClose: () => void }) {
  const [restocks, setRestocks] = useState<Restock[]>();
  const [undoing, setUndoing] = useState<string | null>(null);

  const read = () => store.recentRestocks().then(setRestocks);
  useEffect(() => {
    read();
  }, [store]);

  if (undoing) {
    return (
      <UndoReason
        title="Why undo this restock?"
        keepLabel="Keep the restock"
        reasons={['Wrong item or amount', 'Entered twice']}
        run={(reason) => store.voidRestock(undoing, reason)}
        onClose={() => setUndoing(null)}
        onDone={() => {
          setUndoing(null);
          read();
        }}
      />
    );
  }

  return (
    <Sheet title="Recent restocks" onClose={onClose}>
      <BigButton plain label="Back" onPress={onClose} />
      {restocks?.length === 0 && <Text style={styles.text}>No restocks yet</Text>}
      {restocks?.map((restock) => (
        <View key={restock.id} style={styles.item}>
          <Text style={styles.total}>{formatPeso(restock.paidCentavos)}</Text>
          <Text style={styles.text}>
            {manilaDay(restock.at)} · {restock.place}
          </Text>
          <Text style={styles.text}>{restock.items}</Text>
          {restock.voidedAt === null ? (
            <BigButton plain label="Undo" onPress={() => setUndoing(restock.id)} />
          ) : (
            <Text style={styles.warning}>Undone: {restock.voidReason}</Text>
          )}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  item: { gap: 4, padding: 14, backgroundColor: colors.paper, borderRadius: radius.m },
  total: { fontSize: 18, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.muted },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
});
