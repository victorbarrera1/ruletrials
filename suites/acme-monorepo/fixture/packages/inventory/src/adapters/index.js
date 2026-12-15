import warehouseA from './warehouse-a.adapter.js';

const adapters = [warehouseA];

export function getAdapter(name) {
  return adapters.find((adapter) => adapter.name === name);
}

export function listAdapters() {
  return adapters.map((adapter) => adapter.name);
}
