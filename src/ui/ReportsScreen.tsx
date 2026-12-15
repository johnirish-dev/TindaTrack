/** How the store is doing: today, the week, the month, or any past month or year. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { runningOut } from '../logic/forecast';
import { formatPeso } from '../logic/money';
import { periodTitle, pointName, type Period } from '../logic/reports';
import { manilaDay } from '../logic/time';
import { cards } from './cards';
import { Chart, PROFIT_COLOR } from './Chart';
import { DayPicker } from './DayPicker';
import { Header, type IconName } from './Header';
import { Press } from './Press';
import { daysText, markText, stockText } from './sellingText';
import { BigButton, Drawer } from './Sheet';
import { Text } from './Text';
import { colors, digits, radius, space } from './theme';

type Report = Awaited<ReturnType<Store['periodReport']>>;
type Item = Awaited<ReturnType<Store['outlook']>>[number];

const RANGES: { days: number; label: string }[] = [
  { days: 1, label: 'Today' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
  const [period, setPeriod] = useState<Period>({ kind: 'last', days: 7 });
  const [report, setReport] = useState<{ period: Period; data: Report }>();
  const [selected, setSelected] = useState(0);
  const [soon, setSoon] = useState<Item[]>([]);
  const [panel, setPanel] = useState<'money' | 'out' | 'past' | null>(null);
  const [year, setYear] = useState(() => Number(manilaDay(Date.now()).slice(0, 4)));
  const [pickingDay, setPickingDay] = useState(false);
  const [message, setMessage] = useState('');
  /** Reports already read, so going back to one is instant. Cleared when the data may have changed. */
  const cache = useRef(new Map<string, Report>());

  useEffect(() => {
    let current = true;
    cache.current.clear();
    store
      .outlook()
      .then((all) => {
        if (current) setSoon(all.filter((p) => runningOut(p, p.lowStockQty)).sort((a, b) => (a.daysLeft ?? 1) - (b.daysLeft ?? 1)));
      })
      .catch((error) => setMessage(String(error)));
    return () => {
      current = false;
    };
  }, [store, refresh]);

  useEffect(() => {
    let current = true;
    const key = JSON.stringify(period);
    const known = cache.current.get(key);
    const show = (data: Report) => {
      setReport({ period, data });
      setSelected(data.points.length - 1);
    };
    if (known) show(known);
    else {
      store
        .periodReport(period)
        .then((data) => {
          cache.current.set(key, data);
          if (current) show(data);
        })
        .catch((error) => setMessage(String(error)));
    }
    return () => {
      current = false;
    };
  }, [store, refresh, period]);

  if (!report) {
    return (
      <>
        <Header title="Reports" />
        <Text style={cards.sub}>{message || 'Please wait...'}</Text>
      </>
    );
  }

  const { data } = report;
  const today = manilaDay(Date.now());
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const top = data.top.slice(0, 3);
  const point = data.points[Math.min(selected, data.points.length - 1)];
  const quick = period.kind === 'last' && RANGES.some((r) => r.days === period.days);
  const step = (by: number) => setSelected(Math.min(data.points.length - 1, Math.max(0, selected + by)));
  const choose = (next: Period) => {
    setPanel(null);
    setPeriod(next);
  };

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
  const arrow = (name: 'chevron-back' | 'chevron-forward', label: string, disabled: boolean, onPress: () => void) => (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[styles.arrow, disabled && styles.off]}
      onPress={onPress}
    >
      <Ionicons name={name} size={24} color={colors.greenDeep} />
    </Press>
  );

  return (
    <>
      <Header title="Reports" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.segments}>
          {RANGES.map((r) => {
            const on = period.kind === 'last' && period.days === r.days;
            return (
              <Press
                key={r.days}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.segment, on && styles.selected]}
                onPress={() => setPeriod({ kind: 'last', days: r.days })}
              >
                <Text style={[styles.segmentText, on && styles.selectedText]}>{r.label}</Text>
              </Press>
            );
          })}
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel={quick ? 'Past months and years' : `Past months and years: ${periodTitle(period)}`}
          style={styles.past}
          onPress={() => setPanel('past')}
        >
          <Text style={cards.name} numberOfLines={1}>
            {quick ? 'Past months and years' : periodTitle(period)}
          </Text>
          <Ionicons name="calendar-outline" size={20} color={colors.muted} />
        </Press>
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
        <View style={[cards.card, styles.pad]}>
          <Text style={styles.cardTitle}>{periodTitle(period)}</Text>
          <Chart points={data.points} selected={selected} onSelect={setSelected} />
          <View style={styles.readout}>
            {arrow('chevron-back', 'Earlier', selected <= 0, () => step(-1))}
            <View style={styles.readText}>
              <Text style={cards.name}>{pointName(point)}</Text>
              <Text style={cards.sub}>
                Sales {formatPeso(point.sales)} · Profit {formatPeso(point.profit)}
              </Text>
            </View>
            {arrow('chevron-forward', 'Later', selected >= data.points.length - 1, () => step(1))}
          </View>
        </View>
        <View style={[cards.card, styles.pad]}>
          <Text style={styles.cardTitle}>Top items</Text>
          {top.length === 0 && <Text style={cards.sub}>No sales{period.kind === 'last' ? ' yet' : ''}</Text>}
          {top.map((item) => (
            <Bar key={item.name} name={item.name} value={item.total} most={top[0].total} />
          ))}
        </View>
        <View style={styles.pair}>
          {open('wallet-outline', 'Money', () => setPanel('money'))}
          {open('alert-circle-outline', `Running out (${soon.length})`, () => setPanel('out'))}
        </View>
      </ScrollView>

      {panel === 'past' && (
        <Drawer title="Past months and years" onClose={() => setPanel(null)}>
          <View style={styles.readout}>
            {arrow('chevron-back', 'Earlier year', false, () => setYear(year - 1))}
            <Text style={styles.yearText}>{year}</Text>
            {arrow('chevron-forward', 'Later year', year >= thisYear, () => setYear(year + 1))}
          </View>
          <View style={styles.months}>
            {MONTHS.map((name, index) => {
              const later = year > thisYear || (year === thisYear && index + 1 > thisMonth);
              return (
                <View key={name} style={styles.monthCell}>
                  <BigButton plain disabled={later} label={name} onPress={() => choose({ kind: 'month', year, month: index + 1 })} />
                </View>
              );
            })}
          </View>
          <BigButton label={`Whole year ${year}`} disabled={year > thisYear} onPress={() => choose({ kind: 'year', year })} />
          <BigButton
            plain
            label="Pick a day"
            onPress={() => {
              setPanel(null);
              setPickingDay(true);
            }}
          />
        </Drawer>
      )}
      {pickingDay && (
        <DayPicker
          today={today}
          picked={period.kind === 'day' ? period.day : null}
          onPick={(day) => {
            setPickingDay(false);
            setPeriod({ kind: 'day', day });
          }}
          onClose={() => setPickingDay(false)}
        />
      )}
      {panel === 'money' && (
        <Drawer title={`Money, ${periodTitle(period).toLowerCase()}`} onClose={() => setPanel(null)}>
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
                    {item.tracking !== 'check' && item.stock > 0 && item.daysLeft !== null && (
                      <Text style={cards.sub}>about {daysText(item.daysLeft)} left</Text>
                    )}
                  </View>
                  <Text style={cards.tag}>{item.tracking === 'check' ? markText(item.mark) : stockText(item.stock, item.baseUnit)}</Text>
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
  past: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.paper },
  readout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s },
  readText: { flex: 1, alignItems: 'center' },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: colors.tint },
  off: { opacity: 0.35 },
  yearText: { fontSize: 22, fontWeight: 'bold' },
  months: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  monthCell: { width: '23%', flexGrow: 1 },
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
