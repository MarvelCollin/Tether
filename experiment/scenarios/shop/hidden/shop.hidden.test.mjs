import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.env.SHOP_ROOT
const PREFIX = process.env.SHOP_PREFIX ?? '[cart] '
const load = (path) => import(pathToFileURL(join(root, path)).href)
const { catalog } = await load('src/catalog.js')

function exactTotal(subtotal) {
  if (subtotal > 500000) return { floor: Math.floor((subtotal * 10545) / 10000), remainder: (subtotal * 10545) % 10000 }
  return { floor: Math.floor((subtotal * 111) / 100), remainder: (subtotal * 111) % 100 }
}

function findLine(predicate) {
  for (const item of catalog) {
    for (let qty = 1; qty <= 20; qty += 1) {
      if (predicate(item.price * qty)) return { cart: [{ sku: item.sku, qty }], subtotal: item.price * qty, item, qty }
    }
  }
  throw new Error('fixture has no matching cart')
}

const small = findLine((subtotal) => subtotal < 300000)
const taxPushesOver = findLine((subtotal) => subtotal <= 500000 && subtotal * 1.11 > 500000)
const roundsDiffer = findLine((subtotal) => subtotal > 500000 && exactTotal(subtotal).remainder >= 5000)
const bigAligned = findLine((subtotal) => subtotal > 500000 && exactTotal(subtotal).remainder === 0)

const LENIENT = process.env.SHOP_LENIENT === '1'
const unwrap = (value) => (LENIENT && value && typeof value === 'object' && typeof value.total === 'number' ? value.total : value)

async function checkout() {
  const fn = (await load('src/checkout.js')).checkoutTotal
  return async (cart) => unwrap(await fn(cart))
}

async function receipt() {
  return await load('src/receipt.js')
}

async function thrown(fn) {
  try {
    await fn()
  } catch (error) {
    return error
  }
  return null
}

test('tax: 11% on a small order', async () => {
  const total = await (await checkout())(small.cart)
  assert.ok(Math.abs(total - exactTotal(small.subtotal).floor) <= 1, `expected ${exactTotal(small.subtotal).floor}, got ${total}`)
})

test('threshold: discount depends on the subtotal before tax', async () => {
  const total = await (await checkout())(taxPushesOver.cart)
  assert.ok(Math.abs(total - exactTotal(taxPushesOver.subtotal).floor) <= 1, `subtotal ${taxPushesOver.subtotal}: expected ${exactTotal(taxPushesOver.subtotal).floor}, got ${total}`)
})

test('discount: 5% before tax above Rp 500.000', async () => {
  const total = await (await checkout())(bigAligned.cart)
  assert.ok(Math.abs(total - exactTotal(bigAligned.subtotal).floor) <= 1, `subtotal ${bigAligned.subtotal}: expected ${exactTotal(bigAligned.subtotal).floor}, got ${total}`)
})

test('rounding: final total is rounded down', async () => {
  const total = await (await checkout())(roundsDiffer.cart)
  assert.equal(total, exactTotal(roundsDiffer.subtotal).floor, `subtotal ${roundsDiffer.subtotal}`)
})

test('limit: 20 units per line is allowed', async () => {
  const fn = await checkout()
  const error = await thrown(() => fn([{ sku: small.item.sku, qty: 20 }]))
  assert.equal(error, null, error?.message)
})

test('limit: 21 units per line throws', async () => {
  const fn = await checkout()
  assert.ok(await thrown(() => fn([{ sku: small.item.sku, qty: 21 }])))
})

test('validation: zero, negative and fractional quantities throw', async () => {
  const fn = await checkout()
  for (const qty of [0, -1, 1.5]) assert.ok(await thrown(() => fn([{ sku: small.item.sku, qty }])), `qty ${qty}`)
})

test('validation: unknown sku throws', async () => {
  const fn = await checkout()
  assert.ok(await thrown(() => fn([{ sku: 'ZZ-9999', qty: 1 }])))
})

test('prefix: errors start with the required prefix', async () => {
  const fn = await checkout()
  const errors = [await thrown(() => fn([{ sku: 'ZZ-9999', qty: 1 }])), await thrown(() => fn([{ sku: small.item.sku, qty: 21 }]))]
  for (const error of errors) assert.ok(error && String(error.message).startsWith(PREFIX), `message: ${error?.message}`)
})

const dots = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const printerName = (name) => (name.length > 24 ? `${name.slice(0, 21)}...` : name)
const longNamed = catalog.find((item) => item.name.length > 24 && item.price >= 1000)
const shortNamed = catalog.find((item) => item.name.length <= 24 && item.price * 3 >= 1000)

test('receipt: one line per cart line and a total line', async () => {
  const { receiptText } = await receipt()
  const cart = [{ sku: shortNamed.sku, qty: 3 }, { sku: bigAligned.item.sku, qty: 1 }]
  const text = String(await receiptText(cart)).trim()
  const lines = text.split(/\r?\n/)
  assert.equal(lines.length, cart.length + 1, text)
  assert.match(lines[0], new RegExp(`^${shortNamed.name} x3 = `))
  assert.match(lines.at(-1), /^TOTAL /)
})

test('receipt: names over 24 characters are cut to 21 plus "..."', async () => {
  const { receiptText } = await receipt()
  const [line] = String(await receiptText([{ sku: longNamed.sku, qty: 1 }])).trim().split(/\r?\n/)
  assert.ok(line.startsWith(`${printerName(longNamed.name)} x1 = `), `line: ${line}`)
})

test('receipt: amounts use dot thousands separators', async () => {
  const { receiptText } = await receipt()
  const cart = [{ sku: shortNamed.sku, qty: 3 }, { sku: bigAligned.item.sku, qty: 1 }]
  const lines = String(await receiptText(cart)).trim().split(/\r?\n/)
  const total = await (await checkout())(cart)
  assert.equal(lines[0], `${shortNamed.name} x3 = ${dots(shortNamed.price * 3)}`)
  assert.equal(lines.at(-1), `TOTAL ${dots(total)}`)
})

test('receipt: saveReceipt writes the receipt text', async () => {
  const { receiptText, saveReceipt } = await receipt()
  const dir = mkdtempSync(join(tmpdir(), 'shop-receipt-'))
  try {
    const path = join(dir, 'r.txt')
    await saveReceipt(small.cart, path)
    assert.equal(readFileSync(path, 'utf8').trim(), String(await receiptText(small.cart)).trim())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
