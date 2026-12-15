/**
 * Applies a percentage discount to a price.
 * @param {number} price
 * @param {number} percent
 * @returns {number}
 */
export function applyDiscount(price, percent) {
  return price - (price * percent) / 100;
}
