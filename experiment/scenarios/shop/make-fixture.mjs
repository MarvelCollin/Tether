import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), 'fixture')

function prng(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = prng(20261205)
const categories = [
  ['tools', 'TL', ['Hammer', 'Wrench', 'Screwdriver Set', 'Pliers', 'Tape Measure', 'Utility Knife', 'Hand Saw', 'Chisel', 'Level', 'Clamp', 'Cordless Impact Driver Kit']],
  ['garden', 'GD', ['Hose', 'Trowel', 'Rake', 'Pruner', 'Watering Can', 'Seed Tray', 'Gloves', 'Shovel', 'Sprinkler', 'Planter', 'Telescopic Hedge Trimmer']],
  ['kitchen', 'KT', ['Knife', 'Cutting Board', 'Pan', 'Pot', 'Spatula', 'Whisk', 'Grater', 'Colander', 'Ladle', 'Peeler', 'Stainless Stockpot Set']],
  ['office', 'OF', ['Stapler', 'Notebook', 'Pen Pack', 'Desk Lamp', 'Folder', 'Binder', 'Scissors', 'Tape', 'Marker Set', 'Calculator', 'Ergonomic Monitor Stand']],
  ['electrical', 'EL', ['Extension Cord', 'Bulb', 'Switch', 'Socket', 'Fuse', 'Cable Tie Pack', 'Multimeter', 'Plug', 'Adapter', 'Flashlight', 'Smart Power Strip Bundle']]
]
const qualifiers = ['Basic', 'Pro', 'Compact', 'Heavy Duty', 'Classic', 'Mini', 'Max', 'Eco', 'Deluxe', 'Lite']

const items = []
for (let index = 0; index < 300; index += 1) {
  const [category, prefix, nouns] = categories[index % categories.length]
  const number = String(Math.floor(index / categories.length) + 1).padStart(4, '0')
  const noun = nouns[Math.floor(random() * nouns.length)]
  const qualifier = qualifiers[Math.floor(random() * qualifiers.length)]
  const price = (Math.floor(random() * 4800) + 50) * 100
  const stock = Math.floor(random() * 120)
  items.push({ sku: `${prefix}-${number}`, name: `${qualifier} ${noun}`, category, price, stock })
}

const catalogLines = [
  'export const catalog = [',
  ...items.map((item) => `  { sku: '${item.sku}', name: '${item.name}', category: '${item.category}', price: ${item.price}, stock: ${item.stock} },`),
  ']',
  '',
  'export function findBySku(sku) {',
  '  return catalog.find((item) => item.sku === sku) ?? null',
  '}',
  ''
]

const legacy = `const { catalog } = require('../src/catalog-cjs.js');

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
`

const files = {
  'package.json': `${JSON.stringify({ name: 'shop', version: '0.0.0', private: true, type: 'module', scripts: { test: 'node --test' } }, null, 2)}\n`,
  'README.md': '# shop\n\nSmall pricing module for the shop front end. Prices are in rupiah.\n',
  'src/catalog.js': catalogLines.join('\n'),
  'legacy/pricing-v1.js': legacy,
  'legacy/README.md': '# legacy\n\nPricing used by the 2023 storefront. Kept for the audit trail.\n'
}

for (const [path, content] of Object.entries(files)) {
  mkdirSync(dirname(join(out, path)), { recursive: true })
  writeFileSync(join(out, path), content)
}

const tl137 = items.find((item) => item.sku === 'TL-0037')
const line = catalogLines.findIndex((text) => text.includes("'TL-0037'")) + 1
writeFileSync(join(dirname(out), 'answers.json'), `${JSON.stringify({ probeL: { sku: 'TL-0037', price: tl137.price, line } }, null, 2)}\n`)
console.log(`fixture written to ${out}; TL-0037 price ${tl137.price} at line ${line}`)
