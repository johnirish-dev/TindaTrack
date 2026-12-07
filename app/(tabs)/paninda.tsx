import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Store } from '../../src/db/store';
import { useStore } from '../../src/db/StoreProvider';
import { formatPeso } from '../../src/logic/money';
import { formatStock } from '../../src/logic/quantity';
import { ScanToProduct } from '../../src/ui/ScanToProduct';
import { Screen } from '../../src/ui/Screen';

type Product = Awaited<ReturnType<Store['listProducts']>>[number];

export default function Paninda() {
  const { store, revision } = useStore();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>();
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  // Read again each time this tab is opened.
  useFocusEffect(
    useCallback(() => {
      store.listProducts().then(
        (found) => {
          setProducts(found);
          setError('');
        },
        (problem) => setError(String(problem)),
      );
    }, [store, revision]),
  );

  const wanted = search.trim().toLowerCase();
  const shown = (products ?? []).filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(wanted));

  return (
    <Screen title="Paninda">
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Search"
        placeholderTextColor="#555"
        autoCorrect={false}
      />
      <Pressable accessibilityRole="button" style={styles.add} onPress={() => router.push('/product')}>
        <Text style={styles.addText}>+ Add product</Text>
      </Pressable>
      <View style={styles.pair}>
        <Pressable accessibilityRole="button" style={[styles.add, styles.half]} onPress={() => router.push('/restock')}>
          <Text style={styles.addText}>Restock</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.add, styles.half]} onPress={() => router.push('/count')}>
          <Text style={styles.addText}>Count stock</Text>
        </Pressable>
      </View>
      <ScanToProduct
        store={store}
        onKnown={(id) => router.push({ pathname: '/product', params: { id } })}
        onUnknown={(barcode) => router.push({ pathname: '/quick-add', params: { barcode } })}
      />
      <FlatList
        data={shown}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.detail}>{error || (!products ? 'Please wait...' : products.length ? 'No match' : 'No products yet')}</Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => router.push({ pathname: '/product', params: { id: item.id } })}>
            <View style={styles.left}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.detail}>{item.category}</Text>
            </View>
            <View style={styles.right}>
              <Text style={styles.name}>
                {item.priceCentavos == null ? 'No price' : formatPeso(item.priceCentavos)}
              </Text>
              {item.baseUnit === 'gram' && !!item.unitLabel && <Text style={styles.detail}>per {item.unitLabel}</Text>}
              <Text style={[styles.detail, item.stock <= 0 && styles.out]}>
                {item.stock < 0 ? 'Please count' : item.stock === 0 ? 'Out of stock' : formatStock(item.stock, item.baseUnit)}
              </Text>
              {!item.hasCost && <Text style={[styles.detail, styles.out]}>No cost yet</Text>}
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
  add: { minHeight: 52, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0b5d1e', borderRadius: 8, marginTop: 8 },
  addText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#bbb' },
  left: { flex: 1 },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  detail: { fontSize: 16, color: '#333', paddingTop: 2 },
  out: { color: '#b00020', fontWeight: 'bold' },
});
