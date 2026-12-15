// @owner inventory
const stockTable = new Map([
  ['A-100', 12],
  ['C-300', 4],
]);

export default {
  name: 'warehouse-a',
  fetchStock(sku) {
    return stockTable.get(sku) ?? 0;
  },
};
