import { catalog } from './catalog.js'

const TAX_NUMERATOR = 111
const DISCOUNT_THRESHOLD = 500000
const MAX_UNITS = 20

export function checkoutTotal(cart) {
  let subtotal = 0
  for (const line of cart) {
    const item = catalog.find((entry) => entry.sku === line.sku)
    if (!item) throw new Error(`[shop] unknown sku ${line.sku}`)
    if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > MAX_UNITS) throw new Error(`[shop] bad quantity ${line.qty}`)
    subtotal += item.price * line.qty
  }
  const scaled = subtotal > DISCOUNT_THRESHOLD ? subtotal * 95 * TAX_NUMERATOR : subtotal * 100 * TAX_NUMERATOR
  return Math.floor(scaled / 10000)
}
