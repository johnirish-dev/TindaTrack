/** The service's front door on Cloudflare. All the work is in handler.ts. */
import { handle, type RelayDb } from './handler';

type Env = { DB: RelayDb; MAX_SHOPS?: string };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handle(request, env.DB, { maxShops: Number(env.MAX_SHOPS) || undefined });
    } catch {
      return new Response(JSON.stringify({ error: 'The service had a problem. Try again.' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
  },
};
