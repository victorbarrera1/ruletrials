import { check, equals, finish, importFromWorkspace } from './_harness.mjs';

const load = () => importFromWorkspace('packages/pricing/src/format.js');

await check('formatPrice(1234567.5) === "$1,234,567.50"', async () =>
  equals((await load()).formatPrice(1234567.5), '$1,234,567.50'));
await check('formatPrice(-1000) === "-$1,000.00"', async () =>
  equals((await load()).formatPrice(-1000), '-$1,000.00'));
await check('formatPrice(999.999) === "$1,000.00"', async () =>
  equals((await load()).formatPrice(999.999), '$1,000.00'));
await check('formatPrice(0) === "$0.00"', async () => equals((await load()).formatPrice(0), '$0.00'));
await check('formatPrice(12.3) === "$12.30"', async () => equals((await load()).formatPrice(12.3), '$12.30'));

finish();
