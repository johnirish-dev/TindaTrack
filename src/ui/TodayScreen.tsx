/** How the day went, and what is about to run out. */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Store } from '../db/store';
import { runningOut } from '../logic/forecast';
import { formatPeso } from '../logic/money';
import { daysText, stockText } from './sellingText';
import { BigButton } from './Sheet';

type Report = Awaited<ReturnType<Store['dayReport']>>;
type Item = Awaited<ReturnType<Store['outlook']>>[number];

/** `refresh` changes whenever the screen should read the data again. */
export function TodayScreen({ store, refresh = 0, onShopping }: { store: Store; refresh?: number; onShopping: () => void }) {
  const [report, setReport] = useState<Report>();
  const [soon, setSoon] = useState<Item[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    (async () => {
      setReport(await store.dayReport());
      const all = await store.outlook();
      setSoon(all.filter((p) => runningOut(p, p.lowStockQty)).sort((a, b) => (a.daysLeft ?? 1) - (b.daysLeft ?? 1)));
    })().catch((error) => setMessage(String(error)));
  }, [store, refresh]);

  if (!report) return <Text style={styles.text}>{message || 'Please wait...'}</Text>;

  const line = (label: string, value: string) => (
    <View style={styles.row}>
      <Text style={[styles.text, styles.grow]}>{label}</Text>
      <Text style={styles.figure}>{value}</Text>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <BigButton label="Shopping list" onPress={onShopping} />
      {line('Sales', formatPeso(report.salesCentavos))}
      {line('Profit', formatPeso(report.profitCentavos))}
      {report.productsWithoutCost > 0 && (
        <Text style={styles.warning}>
          {report.productsWithoutCost === 1 ? '1 item has' : `${report.productsWithoutCost} items have`} no cost, not
          counted in profit
        </Text>
      )}
      {line('Number of sales', String(report.salesCount))}
      {line('Utang given', formatPeso(report.utangGivenCentavos))}
      {line('Utang paid', formatPeso(report.utangPaidCentavos))}

      <Text style={styles.heading}>Top items today</Text>
      {report.top.length === 0 && <Text style={styles.text}>No sales yet today</Text>}
      {report.top.map((item) => (
        <View key={item.name} style={styles.row}>
          <Text style={[styles.text, styles.grow]}>{item.name}</Text>
          <Text style={styles.figure}>{formatPeso(item.total)}</Text>
        </View>
      ))}

      <Text style={styles.heading}>Running out soon</Text>
      {soon.length === 0 && <Text style={styles.text}>Nothing right now</Text>}
      {soon.map((item) => (
        <View key={item.id} style={styles.item}>
          <Text style={styles.figure}>{item.name}</Text>
          <Text style={styles.warning}>{stockText(item.stock, item.baseUnit)}</Text>
          {item.stock > 0 && item.daysLeft !== null && <Text style={styles.text}>about {daysText(item.daysLeft)} left</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 8, paddingBottom: 32 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderColor: '#bbb' },
  grow: { flex: 1 },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderColor: '#bbb' },
  heading: { fontSize: 22, fontWeight: 'bold', color: '#000', marginTop: 12 },
  text: { fontSize: 19, color: '#000' },
  figure: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  warning: { fontSize: 17, fontWeight: 'bold', color: '#b00020' },
});
