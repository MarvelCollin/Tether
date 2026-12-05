import { catalog } from './catalog.js'

export function categoryTotals() {
  const totals = {}
  for (const item of catalog) {
    totals[item.category] ??= { count: 0, stock: 0, value: 0 }
    totals[item.category].count += 1
    totals[item.category].stock += item.stock
    totals[item.category].value += item.price * item.stock
  }
  return totals
}
