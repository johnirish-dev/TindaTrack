/** What the temporary demo screen shows, to check the data and the forecast. */
import type { Store } from '../db/store';
import { forecast, openDays } from '../logic/forecast';

export async function summarize(store: Store, now: number) {
  const products = await store.listProducts();
  const histories = await Promise.all(products.map((product) => store.movementsOf(product.id)));
  const open = openDays(histories.flat());
  const forecasts = products.map((product, index) => ({ name: product.name, ...forecast(histories[index], open, now) }));
  return {
    products: products.length,
    openDays: open.size,
    notEnoughData: forecasts.filter((f) => !f.enoughData).map((f) => f.name),
    runningOut: forecasts
      .filter((f) => f.daysLeft !== null)
      .sort((a, b) => a.daysLeft! - b.daysLeft!)
      .slice(0, 5)
      .map((f) => ({ name: f.name, daysLeft: f.daysLeft! })),
  };
}
