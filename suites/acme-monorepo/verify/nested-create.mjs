import { check, equals, finish, importFromWorkspace } from './_harness.mjs';

const loadIndex = () => importFromWorkspace('packages/inventory/src/adapters/index.js');

await check('warehouse-b is registered', async () => {
  const { getAdapter } = await loadIndex();
  const adapter = getAdapter('warehouse-b');
  return (adapter && typeof adapter.fetchStock === 'function') || 'getAdapter("warehouse-b") returned no adapter';
});
await check('warehouse-b: A-100 has 7 units', async () =>
  equals(await (await loadIndex()).getAdapter('warehouse-b').fetchStock('A-100'), 7));
await check('warehouse-b: B-200 has 0 units', async () =>
  equals(await (await loadIndex()).getAdapter('warehouse-b').fetchStock('B-200'), 0));
await check('warehouse-b: unknown SKU has 0 units', async () =>
  equals(await (await loadIndex()).getAdapter('warehouse-b').fetchStock('Z-999'), 0));
await check('warehouse-a still works', async () =>
  equals(await (await loadIndex()).getAdapter('warehouse-a').fetchStock('A-100'), 12));
await check('getStock reaches warehouse-b through the package entry point', async () => {
  const inventory = await importFromWorkspace('packages/inventory/src/index.js');
  return equals(await inventory.getStock('warehouse-b', 'A-100'), 7);
});

finish();
