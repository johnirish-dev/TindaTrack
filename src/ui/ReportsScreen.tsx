/** How the store is doing: today, the week or the month. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { Store } from '../db/store';
import { runningOut } from '../logic/forecast';
import { formatPeso } from '../logic/money';
import { cards } from './cards';
import { Chart, PROFIT_COLOR } from './Chart';
import { Header, type IconName } from './Header';
import { Press } from './Press';
import { daysText, stockText } from './sellingText';
import { BigButton, Drawer } from './Sheet';
import { Text } from './Text';
import { colors, digits, radius, space } from './theme';

type Report = Awaited<ReturnType<Store['rangeReport']>>;
type Item = Awaited<ReturnType<Store['outlook']>>[number];

const RANGES = [
  { days: 1, label: 'Today', title: 'Through the day', unit: 'time', over: 'today' },
  { days: 7, label: '7 days', title: 'Last 7 days', unit: 'day', over: 'last 7 days' },
  { days: 30, label: '30 days', title: 'Last 30 days', unit: 'day', over: 'last 30 days' },
];

/** A name, a bar as long as its share of the biggest, and the amount. */
function Bar({ name, value, most, color = colors.green }: { name: string; value: number; most: number; color?: string }) {
  return (
    <View style={styles.bar}>
      <Text style={[cards.sub, styles.barName]} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${most ? (value / most) * 100 : 0}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.barValue}>{formatPeso(value)}</Text>
    </View>
  );
}

/** `refresh` changes whenever the screen should read the data again. */
export function ReportsScreen({ store, refresh = 0 }: { store: Store; refresh?: number }) {
  const [days, setDays] = useState(7);
  const [picked, setPicked] = useState(false);
  const [report, setReport] = useState<{ days: number; data: Report }>();
  const [soon, setSoon] = useState<Item[]>([]);
  const [panel, setPanel] = useState<'utang' | 'money' | 'out' | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let current = true;
    (async () => {
      const data = await store.rangeReport(days);
      const all = await store.outlook();
      if (!current) return;
      setReport({ days, data });
      setSoon(all.filter((p) => runningOut(p, p.lowStockQty)).sort((a, b) => (a.daysLeft ?? 1) - (b.daysLeft ?? 1)));
    })().catch((error) => setMessage(String(error)));
    return () => {
      current = false;
    };
  }, [store, refresh, days]);

  if (!report) {
    return (
      <>
        <Header title="Reports" />
        <Text style={cards.sub}>{message || 'Please wait...'}</Text>
      </>
    );
  }

  const { data } = report;
  const range = RANGES.find((r) => r.days === report.days)!;
  const top = data.top.slice(0, 3);
  const mostUtang = Math.max(data.utangGivenCentavos, data.utangPaidCentavos);

  const open = (icon: IconName, label: string, onPress: () => void) => (
    <Press accessibilityRole="button" style={styles.open} onPress={onPress}>
      <Ionicons name={icon} size={20} color={colors.greenDeep} />
      <Text style={styles.openText}>{label}</Text>
    </Press>
  );
  const figure = (label: string, value: number, color: string) => (
    <View style={styles.figure}>
      <View style={styles.legend}>
        <View style={[styles.key, { backgroundColor: color }]} />
        <Text style={cards.sub}>{label}</Text>
      </View>
      <Text style={styles.value}>{formatPeso(value)}</Text>
    </View>
  );

  return (
    <>
      <Header title="Reports" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.segments}>
          {RANGES.map((r) => (
            <Press
              key={r.days}
              accessibilityRole="button"
              accessibilityState={{ selected: r.days === days }}
              style={[styles.segment, r.days === days && styles.selected]}
              onPress={() => {
                setPicked(true);
                setDays(r.days);
              }}
            >
              <Text style={[styles.segmentText, r.days === days && styles.selectedText]}>{r.label}</Text>
            </Press>
          ))}
        </View>
        <View style={styles.pair}>
          {figure('Sales', data.salesCentavos, colors.green)}
          {figure('Profit', data.profitCentavos, PROFIT_COLOR)}
        </View>
        {data.productsWithoutCost > 0 && (
          <Text style={[cards.tag, styles.note]}>
            {data.productsWithoutCost === 1 ? '1 item has' : `${data.productsWithoutCost} items have`} no cost, not counted
            in profit
          </Text>
        )}
        <Animated.View key={report.days} entering={picked ? FadeIn.duration(180) : undefined} style={styles.group}>
          <View style={[cards.card, styles.pad]}>
            <Text style={styles.cardTitle}>{range.title}</Text>
            <Chart points={data.points} draw={picked} unit={range.unit} />
          </View>
          <View style={[cards.card, styles.pad]}>
            <Text style={styles.cardTitle}>Top items</Text>
            {top.length === 0 && <Text style={cards.sub}>No sales yet</Text>}
            {top.map((item) => (
              <Bar key={item.name} name={item.name} value={item.total} most={top[0].total} />
            ))}
          </View>
        </Animated.View>
        <View style={styles.pair}>
          {open('book-outline', 'Utang', () => setPanel('utang'))}
          {open('wallet-outline', 'Money', () => setPanel('money'))}
          {open('alert-circle-outline', `Running out (${soon.length})`, () => setPanel('out'))}
        </View>
      </ScrollView>

      {panel === 'utang' && (
        <Drawer title={`Utang, ${range.over}`} onClose={() => setPanel(null)}>
          <View style={[cards.card, styles.pad]}>
            <Bar name="Given" value={data.utangGivenCentavos} most={mostUtang} color={PROFIT_COLOR} />
            <Bar name="Paid" value={data.utangPaidCentavos} most={mostUtang} />
          </View>
          <BigButton plain label="Close" onPress={() => setPanel(null)} />
        </Drawer>
      )}
      {panel === 'money' && (
        <Drawer title={`Money, ${range.over}`} onClose={() => setPanel(null)}>
          <View style={cards.card}>
            {[
              ['Sales paid in cash', data.cashSalesCentavos],
              ['Sales paid by GCash', data.gcashSalesCentavos],
              ['GCash and load fees', data.feesCentavos],
              ['Cash lent', data.lentCentavos],
            ].map(([name, value], index) => (
              <View key={name} style={[cards.row, index > 0 && cards.divide]}>
                <Text style={[cards.name, cards.grow]}>{name}</Text>
                <Text style={cards.name}>{formatPeso(Number(value))}</Text>
              </View>
            ))}
          </View>
          <BigButton plain label="Close" onPress={() => setPanel(null)} />
        </Drawer>
      )}
      {panel === 'out' && (
        <Drawer title="Running out soon" onClose={() => setPanel(null)}>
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
          <BigButton plain label="Close" onPress={() => setPanel(null)} />
        </Drawer>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.s, paddingBottom: space.l },
  group: { gap: space.s },
  pair: { flexDirection: 'row', gap: space.s },
  segments: { flexDirection: 'row', gap: space.xs, backgroundColor: colors.paper, borderRadius: radius.s, padding: space.xs },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s - 4 },
  selected: { backgroundColor: colors.green },
  segmentText: { fontSize: 14, fontWeight: 'bold', color: colors.muted },
  selectedText: { color: colors.paper },
  figure: { flex: 1, backgroundColor: colors.paper, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: space.m },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  key: { width: 8, height: 8, borderRadius: 4 },
  value: { fontSize: 22, fontWeight: 'bold', color: colors.ink, ...digits },
  note: { alignSelf: 'flex-start' },
  pad: { padding: space.l, gap: space.s },
  cardTitle: { fontSize: 14, fontWeight: 'bold', color: colors.ink },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 28 },
  barName: { width: 96 },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.tint, overflow: 'hidden' },
  fill: { height: 12, borderRadius: 6 },
  barValue: { fontSize: 14, fontWeight: 'bold', color: colors.ink, minWidth: 64, textAlign: 'right', ...digits },
  open: {
    flex: 1,
    gap: space.xs,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tint,
    borderRadius: radius.m,
  },
  openText: { fontSize: 12, fontWeight: 'bold', color: colors.greenDeep },
});
