import { writeFileSync } from 'node:fs'
import { catalog } from './catalog.js'
import { checkoutTotal } from './checkout.js'

const MAX_NAME = 24

function printerName(name) {
  return name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 3)}...` : name
}

function dots(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export function receiptText(cart) {
  const total = checkoutTotal(cart)
  const lines = cart.map((line) => {
    const item = catalog.find((entry) => entry.sku === line.sku)
    return `${printerName(item.name)} x${line.qty} = ${dots(item.price * line.qty)}`
  })
  return [...lines, `TOTAL ${dots(total)}`].join('\n')
}

export function saveReceipt(cart, filePath) {
  writeFileSync(filePath, `${receiptText(cart)}\n`)
}
