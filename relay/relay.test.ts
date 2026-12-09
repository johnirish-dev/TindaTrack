/**
 * @jest-environment node
 */
import { describe, expect, test } from '@jest/globals';

import { pretendRelay } from '../src/db/testing/pretendRelay';

const SHOP = 'a'.repeat(32);
const TOKEN = 'b'.repeat(64);
const headers = (shop = SHOP, token = TOKEN) => ({ 'x-shop': shop, authorization: `Bearer ${token}`, 'content-type': 'application/json' });
const push = (relay: ReturnType<typeof pretendRelay>, batches: unknown[], extra: Record<string, string> = {}, device = 'phone1') =>
  relay.fetch('https://relay.test/v1/push', { method: 'POST', headers: { ...headers(), ...extra }, body: JSON.stringify({ device, batches }) });
const pull = (relay: ReturnType<typeof pretendRelay>, query = '', extra: Record<string, string> = {}) =>
  relay.fetch(`https://relay.test/v1/pull${query}`, { headers: { ...headers(), ...extra } });

describe('the relay service', () => {
  test('answers hello, and nothing else it does not know', async () => {
    const relay = pretendRelay();
    expect(await (await relay.fetch('https://relay.test/v1/hello')).json()).toMatchObject({ ok: true });
    expect((await relay.fetch('https://relay.test/other')).status).toBe(404);
  });

  test('batches pushed by one phone are pulled by another, in order, once', async () => {
    const relay = pretendRelay();
    expect((await push(relay, ['AAA', 'BBB'])).status).toBe(200);
    expect((await push(relay, ['CCC'], {}, 'phone2')).status).toBe(200);
    const first = await (await pull(relay)).json();
    expect(first.batches.map((b: { body: string }) => b.body)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(first.batches.map((b: { device: string }) => b.device)).toEqual(['phone1', 'phone1', 'phone2']);
    expect(first.more).toBe(false);
    const next = await (await pull(relay, `?after=${first.batches[1].n}`)).json();
    expect(next.batches.map((b: { body: string }) => b.body)).toEqual(['CCC']);
    expect((await (await pull(relay, `?after=${first.last}`)).json()).batches).toEqual([]);
  });

  test('pages: more says there is more', async () => {
    const relay = pretendRelay();
    await push(relay, ['A1', 'A2', 'A3']);
    const page = await (await pull(relay, '?limit=2')).json();
    expect(page).toMatchObject({ more: true });
    expect(page.batches).toHaveLength(2);
    expect((await (await pull(relay, `?after=${page.last}&limit=2`)).json())).toMatchObject({ more: false });
  });

  test('a shop is made by the first push, never by asking', async () => {
    const relay = pretendRelay();
    const missing = await pull(relay);
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toMatch(/No shop/);
    expect((await pull(relay)).status).toBe(404);
    await push(relay, ['AAA']);
    expect((await pull(relay)).status).toBe(200);
  });

  test('a phone with the wrong token is refused, for pulling and pushing', async () => {
    const relay = pretendRelay();
    await push(relay, ['AAA']);
    const wrong = { authorization: `Bearer ${'c'.repeat(64)}` };
    expect((await pull(relay, '', wrong)).status).toBe(403);
    expect((await push(relay, ['ZZZ'], wrong)).status).toBe(403);
    expect((await (await pull(relay)).json()).batches).toHaveLength(1);
  });

  test('shops are kept apart', async () => {
    const relay = pretendRelay();
    await push(relay, ['AAA']);
    const other = await relay.fetch('https://relay.test/v1/push', {
      method: 'POST',
      headers: headers('d'.repeat(32), 'e'.repeat(64)),
      body: JSON.stringify({ device: 'x', batches: ['SECRET'] }),
    });
    expect(other.status).toBe(200);
    const mine = await (await pull(relay)).json();
    expect(mine.batches.map((b: { body: string }) => b.body)).toEqual(['AAA']);
  });

  test('refuses anything that is not scrambled text, or too big, or badly formed', async () => {
    const relay = pretendRelay();
    for (const bad of [['has space'], ['{"name":"Juan"}'], [''], [5], [], 'AAA', Array(21).fill('A'), ['A'.repeat(600_001)]]) {
      expect((await push(relay, bad as unknown[])).status).toBe(400);
    }
    expect((await push(relay, ['AAA'], {}, 'bad device!')).status).toBe(400);
    expect((await relay.fetch('https://relay.test/v1/push', { method: 'POST', headers: headers(), body: 'nope' })).status).toBe(400);
    expect((await pull(relay, '', { 'x-shop': 'short' })).status).toBe(400);
    expect((await relay.fetch('https://relay.test/v1/pull')).status).toBe(400);
    expect((await pull(relay)).status).toBe(404);
  });

  test('stops strangers from filling it with shops, and a shop from using too much space', async () => {
    const relay = pretendRelay({ maxShops: 1, maxShopSize: 10 });
    expect((await push(relay, ['AAAAAA'])).status).toBe(200);
    const stranger = await relay.fetch('https://relay.test/v1/push', {
      method: 'POST',
      headers: headers('d'.repeat(32), 'e'.repeat(64)),
      body: JSON.stringify({ device: 'x', batches: ['A'] }),
    });
    expect(stranger.status).toBe(403);
    expect((await push(relay, ['BBBBBBBB'])).status).toBe(413);
    expect((await push(relay, ['BB'])).status).toBe(200);
  });

  test('keeps only text it cannot read, and not the token', async () => {
    const relay = pretendRelay();
    await push(relay, ['AAA']);
    const held = await relay.everything();
    expect(held).not.toContain(TOKEN);
    expect(held).toContain('tokenHash');
  });
});
