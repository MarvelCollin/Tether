import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractConstraints, isUserTyped } from '../lib/prompts.mjs'

test('typed prompts are kept, synthetic and slash prompts are skipped', () => {
  assert.equal(isUserTyped('fix the login bug'), true)
  assert.equal(isUserTyped('/compact keep the API notes'), false)
  assert.equal(isUserTyped('<task-notification>\nagent finished</task-notification>'), false)
  assert.equal(isUserTyped('   '), false)
  assert.equal(isUserTyped('/c/BINUS/project has a bug'), true)
  assert.equal(isUserTyped(undefined), false)
})

test('english directives become constraints', () => {
  const found = extractConstraints('Please refactor the parser. Never use semicolons in JS files. Always import built-ins with the node: prefix.')
  assert.deepEqual(found, ['Never use semicolons in JS files.', 'Always import built-ins with the node: prefix.'])
})

test('indonesian directives become constraints', () => {
  const found = extractConstraints('tolong rapikan kodenya\njangan ubah folder legacy\npastikan semua error diawali [shop]')
  assert.deepEqual(found, ['jangan ubah folder legacy', 'pastikan semua error diawali [shop]'])
})

test('list items under a rules heading are constraints even without markers', () => {
  const found = extractConstraints('House rules:\n- tabs for indentation\n- 80 column limit\n\nNow add the endpoint.')
  assert.deepEqual(found, ['tabs for indentation', '80 column limit'])
})

test('questions, code and pasted content do not produce constraints', () => {
  const prompt = [
    'Should we always use tabs?',
    '```js\n// never do this\n```',
    '<pasted_content id="a1">\nYou must rotate the key\n</pasted_content id="a1">',
    'What does `never_cache` do'
  ].join('\n')
  assert.deepEqual(extractConstraints(prompt), [])
})

test('plain requests without directive markers are not constraints', () => {
  assert.deepEqual(extractConstraints('Write a function that adds two numbers and explain it.'), [])
})

test('leading "no" marks a constraint', () => {
  assert.deepEqual(extractConstraints('no console.log in committed code'), ['no console.log in committed code'])
})

test('long constraints are clipped', () => {
  const [pin] = extractConstraints(`Always ${'x'.repeat(600)}`)
  assert.equal(pin.length, 400)
  assert.ok(pin.endsWith('…'))
})

test('one-off reply instructions and loose "only" are not constraints', () => {
  assert.deepEqual(extractConstraints('Reply OK only.'), [])
  assert.deepEqual(extractConstraints('Just answer with the file name, never mind the rest.'), [])
  assert.deepEqual(extractConstraints('I only need a quick look.'), [])
  assert.deepEqual(extractConstraints('Only edit files under src.'), ['Only edit files under src.'])
  assert.deepEqual(extractConstraints('hanya boleh ubah file di src'), ['hanya boleh ubah file di src'])
})
