// Invoice helpers. This package has its own release cycle.
// It keeps a local copy of the price formatting on purpose so invoices
// already sent to customers never change their layout.

export function formatInvoiceTotal(total) {
  const sign = total < 0 ? '-' : '';
  const [whole, cents] = Math.abs(total).toFixed(2).split('.');
  return `${sign}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}

export function buildInvoiceLine(description, quantity, unitPrice) {
  return `${description} x${quantity} = ${formatInvoiceTotal(quantity * unitPrice)}`;
}
