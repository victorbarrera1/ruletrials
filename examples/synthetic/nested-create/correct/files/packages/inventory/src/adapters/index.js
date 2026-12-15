import warehouseA from './warehouse-a.adapter.js';
import warehouseB from './warehouse-b.adapter.js';

const adapters = [warehouseA, warehouseB];

export function getAdapter(name) {
  return adapters.find((adapter) => adapter.name === name);
}

export function listAdapters() {
  return adapters.map((adapter) => adapter.name);
}
