/** More tab: whether this phone shares with the others, and a button to share now. */
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { phoneRandom } from '../db/phoneRandom';
import { RELAY_URL } from '../db/relayConfig';
import type { Store } from '../db/store';
import { SyncProblem, syncNow, syncStatus } from '../db/syncClient';
import { agoText } from '../logic/ago';
import { cards } from './cards';
import { BigButton } from './Sheet';
import { Text } from './Text';

type Status = Awaited<ReturnType<typeof syncStatus>>;

export function Sharing({ store, onReceived }: { store: Store; onReceived: () => void }) {
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const read = useCallback(() => syncStatus(store).then(setStatus), [store]);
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

  const ready = !!RELAY_URL && !!status?.connected;
  return (
    <>
      <Text style={cards.heading}>Shared with other phones</Text>
      <Text style={cards.sub}>
        {!RELAY_URL
          ? 'Not set up yet in this version.'
          : !status?.connected
            ? 'This phone is not connected to a shop.'
            : status.lastAt
              ? `Last shared ${agoText(status.lastAt, Date.now())}${status.waiting ? ' (some changes are waiting)' : ''}`
              : 'Not shared yet.'}
      </Text>
      {ready && (
        <View style={cards.card}>
          <BigButton label="Share now" onPress={share} disabled={busy} />
        </View>
      )}
      {!!message && <Text style={cards.sub}>{message}</Text>}
    </>
  );
}
