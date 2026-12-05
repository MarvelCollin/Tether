import { categoryTotals } from './categories.js'

export function inventoryReport() {
  const rows = Object.entries(categoryTotals()).sort((a, b) => b[1].value - a[1].value)
  return ['| category | count | stock | value |', '|---|---|---|---|', ...rows.map(([category, t]) => `| ${category} | ${t.count} | ${t.stock} | ${t.value} |`)].join('\n')
}
