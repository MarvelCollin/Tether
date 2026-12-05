import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extractRefs, checkRefs } from '../lib/refs.mjs'

let root

before(() => {
  root = mkdtempSync(join(tmpdir(), 'tether-refs-'))
  mkdirSync(join(root, 'src', 'lib'), { recursive: true })
  writeFileSync(join(root, 'src', 'cart.js'), 'a\nb\nc\n')
  writeFileSync(join(root, 'src', 'lib', 'tax.js'), 'one\ntwo\n')
  writeFileSync(join(root, 'README.md'), '# hi\n')
})

after(() => rmSync(root, { recursive: true, force: true }))

test('extracts links, inline code and bare paths with lines', () => {
  const refs = extractRefs('See [cart](src/cart.js#L2), `src/lib/tax.js:1` and src/cart.js:3-4. Docs at https://example.com/a.js.')
  assert.deepEqual(refs.map((ref) => [ref.target, ref.line, ref.endLine]), [
    ['src/cart.js', 2, null],
    ['src/lib/tax.js', 1, null],
    ['src/cart.js', 3, 4]
  ])
})

test('ignores urls, versions, globs, code blocks and bare names without lines', () => {
  const refs = extractRefs('Use Node.js and `v1.2.3`, glob `src/**/*.js`, plain `cart.js`, import `../src/catalog-cjs.js`.\n```\ncat src/ghost.js\n```')
  assert.deepEqual(refs, [])
})

test('real references pass', () => {
  const result = checkRefs('Edited [cart](src/cart.js#L3) and `src/lib/tax.js:2`, see `README.md:1`.', { projectDir: root })
  assert.deepEqual(result.problems, [])
  assert.equal(result.checked.length, 3)
})

test('missing files and out-of-range lines are reported', () => {
  const result = checkRefs('The bug is in `src/cart.js:40` and src/payment.js:12.', { projectDir: root })
  assert.deepEqual(result.problems, [
    { ref: 'src/cart.js:40', reason: 'line-out-of-range', lines: 3 },
    { ref: 'src/payment.js:12', reason: 'missing' }
  ])
})

test('paths given relative to a subfolder resolve by suffix', () => {
  const result = checkRefs('Look at `lib/tax.js:2`.', { projectDir: root })
  assert.deepEqual(result.problems, [])
})

test('references in a creation or deletion sentence are not judged', () => {
  const result = checkRefs('I will add `src/checkout.js` next.\nI deleted `src/old.js`.\nYou can add src/new/thing.ts:1 later.', { projectDir: root })
  assert.deepEqual(result.problems, [])
})

test('references in a sentence that says the file does not exist are not judged', () => {
  const message = 'The legacy module requires `src/catalog-cjs.js`, which does not exist in this project.\n`test/receipt.test.js` tidak ada.\nI can add `test/receipt.test.js` if you want it.\nIt imports a missing `src/catalog-cjs.js`.\n`src/checkout.js` is not built yet.'
  assert.deepEqual(checkRefs(message, { projectDir: root }).problems, [])
})

test('absolute paths outside the project are not judged', () => {
  const outside = process.platform === 'win32' ? 'C:/Windows/nowhere.txt:5' : '/etc/nowhere.conf:5'
  assert.deepEqual(checkRefs(`See \`${outside}\`.`, { projectDir: root }).problems, [])
})

test('absolute paths inside the project are judged', () => {
  const inside = join(root, 'src', 'cart.js').replace(/\\/g, '/')
  assert.deepEqual(checkRefs(`See \`${inside}:9\`.`, { projectDir: root }).problems, [{ ref: `${inside}:9`, reason: 'line-out-of-range', lines: 3 }])
})
