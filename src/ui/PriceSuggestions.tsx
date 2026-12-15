/**
 * After a restock: sizes whose price now leaves under 10% profit. The app only
 * suggests; a price changes when the person taps one.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { divideRounded, formatPeso, parsePeso } from '../logic/money';
import { pesoText } from '../logic/productForm';
import { isBelowCost, PROFIT_PERCENTS, suggestedPrice } from '../logic/pricing';
import { needsNewPrice } from '../logic/restock';
import { confirm } from './confirm';
import { BigButton } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

type Row = {
  unitId: string;
  name: string;
  label: string;
  priceCentavos: number;
  costCentavos: number;
  baseQty: number;
  unitCentavos: number;
  unitQty: number;
};

export function PriceSuggestions({ store, productIds }: { store: Store; productIds: string[] }) {
  const [rows, setRows] = useState<Row[]>();
  const [changed, setChanged] = useState<Record<string, number>>({});
  const [message, setMessage] = useState('');
  const [own, setOwn] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const found: Row[] = [];
      for (const productId of productIds) {
        const product = await store.getProduct(productId);
        const { costKnown, unitCentavos, unitQty } = product.inventory;
        if (!costKnown) continue;
        for (const unit of product.units) {
          if (unit.isSale !== 1 || unit.priceCentavos === null || unit.separate) continue;
          if (!needsNewPrice(unit.priceCentavos, unitCentavos, unitQty, unit.baseQty)) continue;
          found.push({
            unitId: unit.id,
            name: product.name,
            label: unit.label,
            priceCentavos: unit.priceCentavos,
            costCentavos: divideRounded(unitCentavos * unit.baseQty, unitQty),
            baseQty: unit.baseQty,
            unitCentavos,
            unitQty,
          });
        }
      }
      setRows(found);
    })().catch((error) => setMessage(String(error)));
  }, [store, productIds.join()]);

  async function apply(row: Row, price: number) {
    try {
      await store.setUnitPrice(row.unitId, price);
      setChanged((before) => ({ ...before, [row.unitId]: price }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function applyOwn(row: Row) {
    const price = parsePeso(own[row.unitId] ?? '');
    if (!price) return setMessage('Type a price');
    setMessage('');
    const below = isBelowCost(price, row.unitCentavos, row.unitQty, row.baseQty);
    if (below && !(await confirm('Below cost', `${formatPeso(price)} is less than what it cost you.`, 'Use it anyway'))) return;
    await apply(row, price);
  }

  if (!rows) return null;
  if (!rows.length) return <Text style={styles.text}>No prices need attention.</Text>;

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>These prices now leave under 10% profit</Text>
      {rows.map((row) => (
        <View key={row.unitId} style={styles.row}>
          <Text style={styles.name}>
            {row.name} ({row.label})
          </Text>
          <Text style={styles.text}>
            Price {formatPeso(row.priceCentavos)} · cost about {formatPeso(row.costCentavos)}
          </Text>
          {changed[row.unitId] === undefined && isBelowCost(row.priceCentavos, row.unitCentavos, row.unitQty, row.baseQty) && (
            <Text style={styles.warning}>Below cost</Text>
          )}
          {changed[row.unitId] !== undefined ? (
            <Text style={styles.done}>Price changed to {formatPeso(changed[row.unitId])}</Text>
          ) : (
            <>
              {PROFIT_PERCENTS.map((percent) => {
                const price = suggestedPrice(row.unitCentavos, row.unitQty, row.baseQty, percent);
                return <BigButton key={percent} plain label={`+${percent}% → ₱${pesoText(price)}`} onPress={() => apply(row, price)} />;
              })}
              <TextInput
                accessibilityLabel={`Own price for ${row.name} (${row.label})`}
                style={styles.input}
                value={own[row.unitId] ?? ''}
                placeholder="Your own price"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                onChangeText={(text) => setOwn((before) => ({ ...before, [row.unitId]: text }))}
              />
              <BigButton plain label="Use my price" onPress={() => applyOwn(row)} />
            </>
          )}
        </View>
      ))}
      {!!message && <Text style={styles.warning}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  heading: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  row: { gap: 6, padding: 14, backgroundColor: colors.paper, borderRadius: radius.m },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 10, fontSize: 16, color: colors.ink },
  done: { fontSize: 16, fontWeight: 'bold', color: colors.green },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
});
