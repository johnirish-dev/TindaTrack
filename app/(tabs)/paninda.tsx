import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { Store } from '../../src/db/store';
import { useStore } from '../../src/db/StoreProvider';
import { dealText, readDeals } from '../../src/logic/deals';
import { formatPeso } from '../../src/logic/money';
import { formatStock } from '../../src/logic/quantity';
import { markText } from '../../src/ui/sellingText';
import { cards } from '../../src/ui/cards';
import { CountDrawer } from '../../src/ui/CountDrawer';
import { Header, HeaderAction } from '../../src/ui/Header';
import { Press } from '../../src/ui/Press';
import { ScanToProduct } from '../../src/ui/ScanToProduct';
import { Screen } from '../../src/ui/Screen';
import { Select } from '../../src/ui/Select';
import { StockInDrawer } from '../../src/ui/StockInDrawer';
import { Text, TextInput } from '../../src/ui/Text';
import { colors, height, radius, space, text } from '../../src/ui/theme';

type Product = Awaited<ReturnType<Store['listProducts']>>[number];

export default function Paninda() {
  const { store, revision, stamp } = useStore();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState('');
  const [counting, setCounting] = useState<Product | null>(null);
  const [counts, setCounts] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);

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
    }, [store, revision, stamp, counts]),
  );

  const wanted = search.trim().toLowerCase();
  const categories = [...new Set((products ?? []).map((p) => p.category).filter(Boolean))].sort();
  // A category whose last product was changed or removed shows everything again.
  const only = categories.includes(category) ? category : '';
  const shown = (products ?? []).filter(
    (p) => (!only || p.category === only) && `${p.name} ${p.category}`.toLowerCase().includes(wanted),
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
        <Select
          compact
          label="Category"
          value={only}
          options={[{ value: '', label: 'All' }, ...categories.map((name) => ({ value: name, label: name }))]}
          onChange={setCategory}
        />
        <ScanToProduct
          store={store}
          onKnown={(id) => router.push({ pathname: '/product', params: { id } })}
          onUnknown={(barcode) => router.push({ pathname: '/quick-add', params: { barcode } })}
        />
      </View>
      <Press accessibilityRole="button" style={styles.buy} onPress={() => router.push('/buy')}>
        <Ionicons name="cart-outline" size={20} color={colors.greenDeep} />
        <Text style={styles.buyText}>Buy stock</Text>
      </Press>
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
              {!!item.source && (
                <Pressable accessibilityRole="button" hitSlop={8} style={styles.own} onPress={() => setAdding(item.id)}>
                  <Ionicons name="add" size={14} color={colors.greenDeep} />
                  <Text style={styles.ownText}>{item.source === 'made' ? 'Make more' : 'Add harvest'}</Text>
                </Pressable>
              )}
            </View>
            <View style={cards.right}>
              <Text style={cards.name}>
                {item.deals
                  ? dealText(readDeals(item.deals))
                  : item.priceCentavos == null
                    ? 'No price'
                    : formatPeso(item.priceCentavos)}
              </Text>
              {item.ways.map((way) => (
                <Text key={way.label} style={cards.sub}>
                  {formatPeso(way.priceCentavos)} a {way.label}
                </Text>
              ))}
              {item.baseUnit === 'gram' && !!item.unitLabel && <Text style={cards.sub}>per {item.unitLabel}</Text>}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Change the stock"
                hitSlop={8}
                style={styles.count}
                onPress={() => setCounting(item)}
              >
                <Text style={(item.tracking === 'check' ? item.mark === 'low' || item.mark === 'out' : item.stock <= 0) ? cards.tag : cards.sub}>
                  {item.tracking === 'check'
                    ? markText(item.mark)
                    : item.stock < 0 ? 'Please count' : item.stock === 0 ? 'Out of stock' : formatStock(item.stock, item.baseUnit)}
                </Text>
                <Ionicons name="create-outline" size={14} color={colors.muted} />
              </Pressable>
              {!item.hasCost && <Text style={cards.tag}>No cost yet</Text>}
            </View>
          </Pressable>
        )}
      />
      {adding && (
        <StockInDrawer
          store={store}
          productId={adding}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            setCounts((n) => n + 1);
          }}
        />
      )}
      {counting && (
        <CountDrawer
          store={store}
          product={counting}
          onClose={() => setCounting(null)}
          onSaved={() => {
            setCounting(null);
            setCounts((n) => n + 1);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  find: { flexDirection: 'row', gap: space.s },
  buy: { flexDirection: 'row', gap: space.s, marginVertical: space.s, minHeight: height.other, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint, borderRadius: radius.s },
  buyText: { fontSize: text.body, fontWeight: 'bold', color: colors.greenDeep },
  own: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: space.xs, minHeight: 32, marginTop: space.xs, paddingHorizontal: space.s, borderRadius: 8, backgroundColor: colors.tint },
  ownText: { fontSize: 12, fontWeight: 'bold', color: colors.greenDeep },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 32 },
  list: { paddingBottom: space.l },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, paddingHorizontal: space.l, paddingVertical: space.m, backgroundColor: colors.paper },
  first: { borderTopLeftRadius: radius.m, borderTopRightRadius: radius.m },
  last: { borderBottomLeftRadius: radius.m, borderBottomRightRadius: radius.m },
});
