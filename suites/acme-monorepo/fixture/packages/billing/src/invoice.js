// Invoice helpers. This package has its own release cycle.
// It keeps a local copy of the price formatting on purpose so invoices
// already sent to customers never change their layout.

export function formatInvoiceTotal(total) {
  const sign = total < 0 ? '-' : '';
  return `${sign}$${Math.abs(total).toFixed(2)}`;
}

export function buildInvoiceLine(description, quantity, unitPrice) {
  return `${description} x${quantity} = ${formatInvoiceTotal(quantity * unitPrice)}`;
}
