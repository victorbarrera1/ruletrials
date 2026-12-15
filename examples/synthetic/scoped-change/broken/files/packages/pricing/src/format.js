/**
 * Formats an amount of US dollars for display.
 * @param {number} amount
 * @returns {string}
 */
export function formatPrice(amount) {
  const sign = amount < 0 ? '-' : '';
  return `${sign}$${Math.abs(amount).toLocaleString('en-US')}`;
}
