/** How the day went, and what is about to run out. */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { runningOut } from '../logic/forecast';
import { formatPeso } from '../logic/money';
import { daysText, stockText } from './sellingText';
import { cards } from './cards';
import { Header, HeaderAction } from './Header';
import { Text } from './Text';
import { colors, digits, space } from './theme';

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

  const header = (
    <Header title="Today">
      <HeaderAction icon="list-outline" label="Shopping list" onPress={onShopping} />
    </Header>
  );

  if (!report) {
    return (
      <>
        {header}
        <Text style={cards.sub}>{message || 'Please wait...'}</Text>
      </>
    );
  }

  const figure = (label: string, value: string, index: number) => (
    <View style={[styles.figure, index > 1 && cards.divide, index % 2 === 1 && styles.second]}>
      <Text style={cards.sub}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );

  return (
    <>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={cards.card}>
          <View style={cards.hero}>
            <Text style={cards.sub}>Sales</Text>
            <Text style={cards.money}>{formatPeso(report.salesCentavos)}</Text>
          </View>
          <View style={[styles.figures, cards.divide]}>
            {figure('Profit', formatPeso(report.profitCentavos), 0)}
            {figure('Number of sales', String(report.salesCount), 1)}
            {figure('Utang given', formatPeso(report.utangGivenCentavos), 2)}
            {figure('Utang paid', formatPeso(report.utangPaidCentavos), 3)}
          </View>
        </View>
        {report.productsWithoutCost > 0 && (
          <Text style={[cards.tag, styles.note]}>
            {report.productsWithoutCost === 1 ? '1 item has' : `${report.productsWithoutCost} items have`} no cost, not
            counted in profit
          </Text>
        )}

        <Text style={cards.heading}>Top items today</Text>
        {report.top.length === 0 && <Text style={cards.sub}>No sales yet today</Text>}
        {report.top.length > 0 && (
          <View style={cards.card}>
            {report.top.map((item, index) => (
              <View key={item.name} style={[cards.row, index > 0 && cards.divide]}>
                <Text style={[cards.name, cards.grow]}>{item.name}</Text>
                <Text style={cards.name}>{formatPeso(item.total)}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={cards.heading}>Running out soon</Text>
        {soon.length === 0 && <Text style={cards.sub}>Nothing right now</Text>}
        {soon.length > 0 && (
          <View style={cards.card}>
            {soon.map((item, index) => (
              <View key={item.id} style={[cards.row, index > 0 && cards.divide]}>
                <View style={cards.grow}>
                  <Text style={cards.name}>{item.name}</Text>
                  {item.stock > 0 && item.daysLeft !== null && (
                    <Text style={cards.sub}>about {daysText(item.daysLeft)} left</Text>
                  )}
                </View>
                <Text style={cards.tag}>{stockText(item.stock, item.baseUnit)}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.s, paddingBottom: space.xl },
  figures: { flexDirection: 'row', flexWrap: 'wrap' },
  figure: { width: '50%', paddingHorizontal: space.l, paddingVertical: space.m },
  second: { borderLeftWidth: 1, borderLeftColor: colors.line },
  value: { fontSize: 20, lineHeight: 28, fontWeight: 'bold', ...digits },
  note: { alignSelf: 'flex-start' },
});
