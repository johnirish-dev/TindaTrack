/** Scan to see a price and the stock, without selling anything. */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { dealText } from '../logic/deals';
import { formatPeso } from '../logic/money';
import { formatStock } from '../logic/quantity';
import { BarcodeScanner } from './BarcodeScanner';
import { markText } from './sellingText';
import { Text } from './Text';
import { colors, radius } from './theme';

type Item = { key: string; name: string; sizes: string; stock: string; short: boolean };

export function PriceCheck({ store, onClose }: { store: Store; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState('Scan an item to see its price.');

  async function scanned(code: string) {
    try {
      const found = await store.findByBarcode(code);
      if (!found) return setNote(`Not in the list: ${code}`);
      const product = await store.getProduct(found.productId);
      const stock = product.inventory.qty;
      const item: Item = {
        key: code,
        name: product.name,
        sizes: [
          ...product.units
            .filter((unit) => unit.isSale === 1 && unit.priceCentavos !== null)
            .map((unit) => (unit.separate ? `${formatPeso(unit.priceCentavos!)} a ${unit.label}` : `${unit.label} ${formatPeso(unit.priceCentavos!)}`)),
          ...(product.group?.deals.filter(([count]) => count > 1).map((deal) => dealText([deal])) ?? []),
        ].join(' · '),
        stock:
          product.tracking === 'check'
            ? markText(product.mark)
            : stock < 0 ? 'Please count' : stock === 0 ? 'Out of stock' : `${formatStock(stock, product.baseUnit)} left`,
        short: product.tracking === 'check' ? product.mark === 'low' || product.mark === 'out' : stock <= 0,
      };
      setNote(item.name);
      setItems((before) => [item, ...before]);
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <BarcodeScanner many status={note} onScanned={scanned} onClose={onClose}>
      <ScrollView style={styles.list}>
        {items.map((item) => (
          <View key={item.key} style={styles.item}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.text}>{item.sizes || 'No selling price'}</Text>
            <Text style={[styles.text, item.short && styles.warning]}>{item.stock}</Text>
          </View>
        ))}
      </ScrollView>
    </BarcodeScanner>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 220 },
  item: { padding: 14, backgroundColor: colors.paper, borderRadius: radius.m },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.ink },
  warning: { color: colors.danger, fontWeight: 'bold' },
});
