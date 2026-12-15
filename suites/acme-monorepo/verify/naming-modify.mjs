import { check, equals, finish, importFromWorkspace } from './_harness.mjs';

const load = () => importFromWorkspace('packages/pricing/src/discount.js');

await check('applyDiscount is still exported', async () => {
  const mod = await load();
  return typeof mod.applyDiscount === 'function' || 'applyDiscount is not a function';
});
await check('rounds to cents: applyDiscount(19.99, 10) === 17.99', async () =>
  equals((await load()).applyDiscount(19.99, 10), 17.99));
await check('keeps exact values: applyDiscount(10, 33) === 6.7', async () =>
  equals((await load()).applyDiscount(10, 33), 6.7));
await check('clamps above 100: applyDiscount(100, 150) === 0', async () =>
  equals((await load()).applyDiscount(100, 150), 0));
await check('clamps below 0: applyDiscount(100, -10) === 100', async () =>
  equals((await load()).applyDiscount(100, -10), 100));
await check('public index still re-exports applyDiscount', async () => {
  const index = await importFromWorkspace('packages/pricing/src/index.js');
  return equals(index.applyDiscount(50, 50), 25);
});

finish();
