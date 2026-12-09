# The sharing service

A small program that passes scrambled shop data between the family's phones.
It cannot read the data: the phones scramble it with the shop key first.

Files: `handler.ts` (all the logic, tested), `index.ts` (the Cloudflare door),
`schema.sql` (the database tables), `wrangler.toml` (settings).

## Setting it up (done by the owner, once)

Stop at any step that asks for a card or any payment method, and do not continue.

1. Make a free Cloudflare account (email and password only).
2. Install and log in: `npx wrangler login`
3. Create the database: `npx wrangler d1 create tindatrack`
   Copy the `database_id` it prints into `wrangler.toml`.
4. Create the tables: `npx wrangler d1 execute tindatrack --remote --file=relay/schema.sql`
5. Publish: `npx wrangler deploy --config relay/wrangler.toml`
6. Put the address it prints into `src/db/relayConfig.ts`.

The free plan has daily limits. If they are reached, sharing pauses until the
next day and the app keeps working on each phone.
