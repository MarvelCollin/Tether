import { catalog } from './catalog.js'

export function lowStock(threshold) {
  return catalog.filter((item) => item.stock < threshold).sort((a, b) => a.stock - b.stock)
}

export function restock(sku, qty) {
  const item = catalog.find((entry) => entry.sku === sku)
  if (!item) throw new Error(`[shop] unknown sku ${sku}`)
  return { ...item, stock: item.stock + qty }
}
