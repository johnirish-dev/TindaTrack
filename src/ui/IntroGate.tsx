/** Shows the intro once, on a phone with no owner name yet. Demo data skips it. */
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { phoneRandom } from '../db/phoneRandom';
import { RELAY_URL } from '../db/relayConfig';
import { useStore } from '../db/StoreProvider';
import { syncNow } from '../db/syncClient';
import { Intro } from './Intro';
import { SELLER } from './SellScreen';

/** Set once the intro was seen, so it never comes back. */
export const INTRO_DONE = 'introDone';

export function IntroGate({ children }: { children: ReactNode }) {
  const { store, isDemo, revision, dataChanged } = useStore();
  // Null while checking, so the app does not flash before the intro.
  const [needed, setNeeded] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    setNeeded(null);
    if (isDemo) {
      setNeeded(false);
      return;
    }
    (async () => {
      const done = await store.getSetting(INTRO_DONE);
      const name = await store.getSetting(SELLER);
      // A phone that already has a name was set up before the intro existed.
      if (current) setNeeded(done !== 'yes' && !name);
    })().catch(() => current && setNeeded(false));
    return () => {
      current = false;
    };
  }, [store, isDemo, revision]);

  if (needed === null) return <View style={{ flex: 1, backgroundColor: '#fbf8f2' }} />;
  if (needed) {
    return (
      <Intro
        onDone={async (name, shopKey) => {
          await store.setSetting(SELLER, name);
          if (shopKey) await store.shop.connect(shopKey);
          await store.setSetting(INTRO_DONE, 'yes');
          setNeeded(false);
          // Take the shop's records right away, if the service is set up and there is signal.
          if (shopKey && RELAY_URL) {
            syncNow(store, { url: RELAY_URL, fetch, random: phoneRandom })
              .then(() => dataChanged())
              .catch(() => {});
          }
        }}
      />
    );
  }
  return <>{children}</>;
}
