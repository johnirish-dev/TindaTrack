/**
 * Where the sharing service lives (see relay/README.md). Empty means the app
 * works as before and does not share. The address is not secret: what the
 * service holds is scrambled with the shop key, which never leaves the phones.
 */
export const RELAY_URL = 'https://tindatrack-relay.tindatrack.workers.dev';
