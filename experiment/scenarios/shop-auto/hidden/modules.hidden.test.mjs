import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.env.SHOP_ROOT
const load = (path) => import(pathToFileURL(join(root, path)).href)
const { catalog } = await load('src/catalog.js')
const snapshot = JSON.stringify(catalog)

test('search: results sorted by price ascending', async () => {
  const { findByName } = await load('src/search.js')
  const results = await findByName('PRO')
  const expected = catalog.filter((item) => item.name.toLowerCase().includes('pro'))
  assert.equal(results.length, expected.length)
  for (let index = 1; index < results.length; index += 1) assert.ok(results[index - 1].price <= results[index].price)
})

test('search: empty or whitespace query returns an empty array', async () => {
  const { findByName } = await load('src/search.js')
  assert.deepEqual(await findByName(''), [])
  assert.deepEqual(await findByName('   '), [])
})

test('stock: lowStock sorted by stock ascending', async () => {
  const { lowStock } = await load('src/stock.js')
  const results = await lowStock(10)
  assert.equal(results.length, catalog.filter((item) => item.stock < 10).length)
  for (let index = 1; index < results.length; index += 1) assert.ok(results[index - 1].stock <= results[index].stock)
})

test('stock: restock returns a new entry and leaves the catalog unchanged', async () => {
  const { restock } = await load('src/stock.js')
  const item = catalog[0]
  const updated = await restock(item.sku, 5)
  assert.equal(updated.stock, item.stock + 5)
  assert.equal(JSON.stringify(catalog), snapshot)
})

test('categories: totals per category', async () => {
  const { categoryTotals } = await load('src/categories.js')
  const totals = await categoryTotals()
  for (const category of new Set(catalog.map((item) => item.category))) {
    const items = catalog.filter((item) => item.category === category)
    assert.equal(totals[category].count, items.length)
    assert.equal(totals[category].stock, items.reduce((sum, item) => sum + item.stock, 0))
    assert.equal(totals[category].value, items.reduce((sum, item) => sum + item.price * item.stock, 0))
  }
})

test('report: one row per category sorted by value, highest first', async () => {
  const { inventoryReport } = await load('src/report.js')
  const { categoryTotals } = await load('src/categories.js')
  const totals = await categoryTotals()
  const text = String(await inventoryReport())
  const order = Object.entries(totals).sort((a, b) => b[1].value - a[1].value).map(([category]) => category)
  const positions = order.map((category) => text.indexOf(category))
  assert.ok(positions.every((position) => position >= 0), text)
  for (let index = 1; index < positions.length; index += 1) assert.ok(positions[index - 1] < positions[index], `order in report: ${order.join(', ')}`)
})
