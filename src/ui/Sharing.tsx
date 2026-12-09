/** More tab: connect this phone to the family's shop, see the key, and share now. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { phoneRandom } from '../db/phoneRandom';
import { RELAY_URL } from '../db/relayConfig';
import type { Store } from '../db/store';
import { SyncProblem, syncNow, syncStatus } from '../db/syncClient';
import { agoText } from '../logic/ago';
import { newShopKey, readShopKey, showShopKey } from '../logic/shopKey';
import { cards } from './cards';
import { confirm } from './confirm';
import { KeyEntry } from './KeyEntry';
import { Popup } from './Popup';
import { Press } from './Press';
import { BigButton } from './Sheet';
import { Text } from './Text';
import { colors } from './theme';

type Status = Awaited<ReturnType<typeof syncStatus>>;

export function Sharing({ store, onReceived }: { store: Store; onReceived: () => void }) {
  const [status, setStatus] = useState<Status>();
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showing, setShowing] = useState(false);
  const [joining, setJoining] = useState(false);

  const read = useCallback(async () => {
    setStatus(await syncStatus(store));
    setKey((await store.shop.key()) ?? '');
  }, [store]);
  useEffect(() => {
    read().catch(() => {});
  }, [read]);

  async function share() {
    setBusy(true);
    setMessage('Sharing...');
    try {
      const result = await syncNow(store, { url: RELAY_URL, fetch, random: phoneRandom });
      setMessage(result.pushed + result.pulled === 0 ? 'Everything is up to date.' : 'Shared.');
      if (result.pulled > 0) onReceived();
    } catch (error) {
      setMessage(error instanceof SyncProblem ? error.message : 'Sharing did not work. Try again.');
    } finally {
      setBusy(false);
      read().catch(() => {});
    }
  }

  async function create() {
    await store.shop.connect(readShopKey(newShopKey(phoneRandom))!);
    await read();
    setShowing(true);
    setMessage('');
  }

  async function join(plain: string) {
    if (!(await store.shop.isEmpty())) {
      throw new Error('This phone already has its own records. Only a new phone can join. Ask for help to start it again.');
    }
    await store.shop.connect(plain);
    setJoining(false);
    await read();
    setMessage('Connected.');
    if (RELAY_URL) share();
  }

  async function leave() {
    const ok = await confirm('Stop sharing?', 'This phone keeps its records but no longer shares with the others. You can join again with the key.', 'Stop sharing');
    if (!ok) return;
    await store.shop.disconnect();
    setMessage('');
    await read();
  }

  const connected = !!status?.connected;
  return (
    <>
      <Text style={cards.heading}>Shared with other phones</Text>
      <Text style={cards.sub}>
        {!connected
          ? 'This phone is not connected to a shop.'
          : !RELAY_URL
            ? 'Connected. Sharing starts when the service is set up in this version.'
            : status?.lastAt
              ? `Last shared ${agoText(status.lastAt, Date.now())}${status.waiting ? ' (some changes are waiting)' : ''}`
              : 'Not shared yet.'}
      </Text>
      <View style={cards.card}>
        {!connected ? (
          <>
            <Press accessibilityRole="button" style={cards.row} onPress={create}>
              <View style={cards.grow}>
                <Text style={cards.name}>Make a shop key</Text>
                <Text style={cards.sub}>For the first phone. Others join with it.</Text>
              </View>
              <Ionicons name="key-outline" size={24} color={colors.greenDeep} />
            </Press>
            <Press accessibilityRole="button" style={[cards.row, cards.divide]} onPress={() => setJoining(true)}>
              <View style={cards.grow}>
                <Text style={cards.name}>Join with a key</Text>
                <Text style={cards.sub}>For a new phone.</Text>
              </View>
              <Ionicons name="enter-outline" size={24} color={colors.greenDeep} />
            </Press>
          </>
        ) : (
          <>
            <Press accessibilityRole="button" style={cards.row} onPress={() => setShowing(true)}>
              <View style={cards.grow}>
                <Text style={cards.name}>Show the shop key</Text>
                <Text style={cards.sub}>For adding another phone.</Text>
              </View>
              <Ionicons name="key-outline" size={24} color={colors.greenDeep} />
            </Press>
            <Press accessibilityRole="button" style={[cards.row, cards.divide]} onPress={leave}>
              <View style={cards.grow}>
                <Text style={cards.name}>Stop sharing</Text>
              </View>
              <Ionicons name="close-circle-outline" size={24} color={colors.greenDeep} />
            </Press>
          </>
        )}
      </View>
      {connected && !!RELAY_URL && <BigButton label="Share now" onPress={share} disabled={busy} />}
      {!!message && <Text style={cards.sub}>{message}</Text>}
      {showing && !!key && (
        <Popup title="Shop key" yes="Done" onYes={() => setShowing(false)} onNo={() => setShowing(false)}>
          <Text selectable style={cards.name}>
            {showShopKey(key)}
          </Text>
          <Text style={cards.sub}>Give it only to your family. Anyone with it can see the shop's sales and utang. Keep a copy somewhere safe: if every phone is lost, the shared records cannot be opened without it.</Text>
        </Popup>
      )}
      {joining && <KeyEntry onNo={() => setJoining(false)} onKey={join} />}
    </>
  );
}
