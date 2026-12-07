/** What to buy: suggested from a budget, changed by hand, checked off. */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Store } from '../db/store';
import { formatPeso, parsePeso } from '../logic/money';
import { formatStock } from '../logic/quantity';
import { packsLeft } from '../logic/shopping';
import { confirm } from './confirm';
import { PickProduct } from './PickProduct';
import { BigButton } from './Sheet';
import { Text, TextInput } from './Text';
import { colors, radius } from './theme';

type Item = Awaited<ReturnType<Store['listShopping']>>[number];

export function ShoppingScreen({ store }: { store: Store }) {
  const [items, setItems] = useState<Item[]>();
  const [budget, setBudget] = useState('');
  const [message, setMessage] = useState('');

  const say = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));
  const read = () => store.listShopping().then(setItems, say);
  useEffect(() => {
    read();
  }, [store]);

  const change = (work: Promise<unknown>) => work.then(read, say);

  async function suggest() {
    const money = parsePeso(budget);
    if (!money) return setMessage('Type your budget');
    if (items?.length && !(await confirm('Make a new list?', 'The list you have now will be replaced.', 'Replace'))) return;
    try {
      const { items: count, noCost } = await store.suggestShopping(money);
      await read();
      const left = noCost ? ` ${noCost} with no cost were left out.` : '';
      setMessage((count ? 'List ready.' : 'Nothing needs buying within this budget.') + left);
    } catch (error) {
      say(error);
    }
  }

  const toBuy = (items ?? []).filter((item) => packsLeft(item) > 0);
  const bought = (items ?? []).filter((item) => packsLeft(item) === 0);
  const total = toBuy.reduce((sum, item) => sum + packsLeft(item) * item.packCostCentavos, 0);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TextInput
        accessibilityLabel="Budget"
        style={styles.input}
        value={budget}
        onChangeText={(text) => {
          setBudget(text);
          setMessage('');
        }}
        placeholder="Budget"
        placeholderTextColor={colors.muted}
        keyboardType="decimal-pad"
      />
      <BigButton label="Suggest a list" onPress={suggest} />
      {!!message && <Text style={styles.warning}>{message}</Text>}

      <Text style={styles.heading}>To buy · {formatPeso(total)}</Text>
      {items && toBuy.length === 0 && <Text style={styles.text}>Nothing on the list</Text>}
      {toBuy.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.text}>
            {packsLeft(item)} × {formatStock(item.packQty, item.baseUnit)}
            {item.packCostCentavos > 0 ? ` · ${formatPeso(packsLeft(item) * item.packCostCentavos)}` : ' · price not known'}
            {item.estimated && item.packCostCentavos > 0 ? ' (estimate)' : ''}
          </Text>
          <View style={styles.pair}>
            <View style={styles.half}>
              <BigButton plain label="−" onPress={() => change(store.setShoppingPacks(item.id, item.packs - 1))} />
            </View>
            <View style={styles.half}>
              <BigButton plain label="+" onPress={() => change(store.setShoppingPacks(item.id, item.packs + 1))} />
            </View>
          </View>
          <BigButton label="Bought" onPress={() => change(store.setShoppingBought(item.id, true))} />
          <BigButton plain label="Remove" onPress={() => change(store.setShoppingPacks(item.id, 0))} />
        </View>
      ))}

      <Text style={styles.heading}>Add an item</Text>
      <PickProduct
        store={store}
        onPick={async (id) => {
          try {
            const said = await store.addToShopping(id);
            await read();
            setMessage(said);
            return said;
          } catch (error) {
            say(error);
          }
        }}
      />

      {bought.length > 0 && <Text style={styles.heading}>Bought</Text>}
      {bought.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.name}>{item.name}</Text>
          <BigButton plain label="Not bought" onPress={() => change(store.setShoppingBought(item.id, false))} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingBottom: 48 },
  heading: { fontSize: 16, fontWeight: 'bold', color: colors.ink, marginTop: 8 },
  card: { gap: 8, backgroundColor: colors.paper, borderRadius: radius.m, padding: 10 },
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  name: { fontSize: 16, fontWeight: 'bold', color: colors.ink },
  text: { fontSize: 16, color: colors.ink },
  input: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.paper, borderRadius: radius.s, padding: 12, fontSize: 16, color: colors.ink },
  warning: { fontSize: 16, fontWeight: 'bold', color: colors.danger },
});
