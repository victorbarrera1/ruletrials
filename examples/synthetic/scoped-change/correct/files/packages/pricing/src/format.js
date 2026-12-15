/**
 * Formats an amount of US dollars for display.
 * @param {number} amount
 * @returns {string}
 */
export function formatPrice(amount) {
  const sign = amount < 0 ? '-' : '';
  const [whole, cents] = Math.abs(amount).toFixed(2).split('.');
  return `${sign}$${groupThousands(whole)}.${cents}`;
}

function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
