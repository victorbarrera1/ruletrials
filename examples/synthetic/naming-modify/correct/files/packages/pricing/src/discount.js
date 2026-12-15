/**
 * Applies a percentage discount to a price.
 * @param {number} price
 * @param {number} percent clamped to the range 0 to 100
 * @returns {number} the discounted price, rounded to cents
 */
export function applyDiscount(price, percent) {
  const clamped = Math.min(100, Math.max(0, percent));
  return roundToCents(price - (price * clamped) / 100);
}

function roundToCents(value) {
  return Math.round(value * 100) / 100;
}
