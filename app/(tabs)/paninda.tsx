import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Store } from '../../src/db/store';
import { useStore } from '../../src/db/StoreProvider';
import { formatPeso } from '../../src/logic/money';
import { formatStock } from '../../src/logic/quantity';
import { Screen } from '../../src/ui/Screen';

type Product = Awaited<ReturnType<Store['listProducts']>>[number];

export default function Paninda() {
  const { store, revision } = useStore();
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
        placeholder="Hanapin"
        placeholderTextColor="#555"
        autoCorrect={false}
      />
      <FlatList
        data={shown}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.detail}>{error || (!products ? 'Sandali lang...' : products.length ? 'Walang tugma' : 'Wala pang paninda')}</Text>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.left}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.detail}>{item.category}</Text>
            </View>
            <View style={styles.right}>
              <Text style={styles.name}>
                {item.priceCentavos == null ? 'Walang presyo' : formatPeso(item.priceCentavos)}
              </Text>
              {item.baseUnit === 'gram' && !!item.unitLabel && <Text style={styles.detail}>bawat {item.unitLabel}</Text>}
              <Text style={[styles.detail, item.stock <= 0 && styles.out]}>
                {item.stock <= 0 ? 'Ubos na' : formatStock(item.stock, item.baseUnit)}
              </Text>
            </View>
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { borderWidth: 2, borderColor: '#000', borderRadius: 8, padding: 12, fontSize: 18, color: '#000' },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#bbb' },
  left: { flex: 1 },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 20, fontWeight: 'bold', color: '#000' },
  detail: { fontSize: 16, color: '#333', paddingTop: 2 },
  out: { color: '#b00020', fontWeight: 'bold' },
});
