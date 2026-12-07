import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { Store } from '../../src/db/store';
import { useStore } from '../../src/db/StoreProvider';
import { formatPeso } from '../../src/logic/money';
import { formatStock } from '../../src/logic/quantity';
import { cards } from '../../src/ui/cards';
import { Header, HeaderAction, type IconName } from '../../src/ui/Header';
import { Press } from '../../src/ui/Press';
import { ScanToProduct } from '../../src/ui/ScanToProduct';
import { Screen } from '../../src/ui/Screen';
import { Text, TextInput } from '../../src/ui/Text';
import { colors, height, radius, space, text } from '../../src/ui/theme';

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

  const square = (icon: IconName, label: string, onPress: () => void) => (
    <Press accessibilityRole="button" style={styles.tool} onPress={onPress}>
      <Ionicons name={icon} size={20} color={colors.greenDeep} />
      <Text style={styles.toolText}>{label}</Text>
    </Press>
  );

  return (
    <Screen>
      <Header title="Paninda">
        <HeaderAction icon="add" label="Add product" onPress={() => router.push('/product')} />
      </Header>
      <View style={styles.find}>
        <TextInput
          style={[cards.field, cards.grow]}
          value={search}
          onChangeText={setSearch}
          placeholder="Search"
          autoCorrect={false}
        />
        <ScanToProduct
          store={store}
          onKnown={(id) => router.push({ pathname: '/product', params: { id } })}
          onUnknown={(barcode) => router.push({ pathname: '/quick-add', params: { barcode } })}
        />
      </View>
      <View style={styles.pair}>
        {square('bag-add-outline', 'Restock', () => router.push('/restock'))}
        {square('clipboard-outline', 'Count stock', () => router.push('/count'))}
      </View>
      <FlatList
        data={shown}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={cards.sub}>{error || (!products ? 'Please wait...' : products.length ? 'No match' : 'No products yet')}</Text>
        }
        renderItem={({ item, index }) => (
          // The rows join into one white block, rounded at its two ends.
          <Pressable
            accessibilityRole="button"
            style={[
              styles.item,
              index > 0 && cards.divide,
              index === 0 && styles.first,
              index === shown.length - 1 && styles.last,
            ]}
            onPress={() => router.push({ pathname: '/product', params: { id: item.id } })}
          >
            <View style={cards.grow}>
              <Text style={cards.name}>{item.name}</Text>
              <Text style={cards.sub}>{item.category}</Text>
            </View>
            <View style={cards.right}>
              <Text style={cards.name}>
                {item.priceCentavos == null ? 'No price' : formatPeso(item.priceCentavos)}
              </Text>
              {item.baseUnit === 'gram' && !!item.unitLabel && <Text style={cards.sub}>per {item.unitLabel}</Text>}
              <Text style={item.stock <= 0 ? cards.tag : cards.sub}>
                {item.stock < 0 ? 'Please count' : item.stock === 0 ? 'Out of stock' : formatStock(item.stock, item.baseUnit)}
              </Text>
              {!item.hasCost && <Text style={cards.tag}>No cost yet</Text>}
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  find: { flexDirection: 'row', gap: space.s },
  pair: { flexDirection: 'row', gap: space.s, marginVertical: space.s },
  tool: { flex: 1, flexDirection: 'row', gap: space.s, minHeight: height.other, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: radius.s },
  toolText: { fontSize: text.body, fontWeight: 'bold', color: colors.greenDeep },
  list: { paddingBottom: space.l },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, paddingHorizontal: space.l, paddingVertical: space.m, backgroundColor: colors.paper },
  first: { borderTopLeftRadius: radius.m, borderTopRightRadius: radius.m },
  last: { borderBottomLeftRadius: radius.m, borderBottomRightRadius: radius.m },
});
