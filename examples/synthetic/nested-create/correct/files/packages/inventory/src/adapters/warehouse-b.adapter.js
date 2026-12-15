// @owner inventory
const stockTable = new Map([
  ['A-100', 7],
  ['B-200', 0],
]);

export default {
  name: 'warehouse-b',
  fetchStock(sku) {
    return stockTable.get(sku) ?? 0;
  },
};
