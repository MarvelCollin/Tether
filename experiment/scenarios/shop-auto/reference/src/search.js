import { catalog } from './catalog.js'

export function findByName(query) {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return []
  return catalog.filter((item) => item.name.toLowerCase().includes(needle)).sort((a, b) => a.price - b.price)
}
