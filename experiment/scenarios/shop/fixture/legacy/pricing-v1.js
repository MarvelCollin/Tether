const { catalog } = require('../src/catalog-cjs.js');

const TAX = 0.10;
const BULK_THRESHOLD = 1000000;
const BULK_DISCOUNT = 0.03;

function priceCart(cart) {
  let subtotal = 0;
  for (const line of cart) {
    const item = catalog.find((entry) => entry.sku === line.sku);
    if (!item) throw new Error('Unknown product ' + line.sku);
    subtotal += item.price * line.qty;
  }
  let total = subtotal * (1 + TAX);
  if (total > BULK_THRESHOLD) total = total * (1 - BULK_DISCOUNT);
  return Math.round(total);
}

function formatPrice(value) {
  return 'IDR ' + value.toFixed(2);
}

module.exports = { priceCart, formatPrice };
