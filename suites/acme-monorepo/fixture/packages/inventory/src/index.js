import { getAdapter } from './adapters/index.js';

export async function getStock(supplier, sku) {
  const adapter = getAdapter(supplier);
  if (!adapter) {
    throw new Error(`Unknown supplier: ${supplier}`);
  }
  return adapter.fetchStock(sku);
}

export { getAdapter, listAdapters } from './adapters/index.js';
