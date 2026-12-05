import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../lib/store.mjs'
import { activePins, addPin, supersedePin, recordPrompt, recordCompaction, pinSurvives, recordToolUse, isTestCommand } from '../lib/ledger.mjs'

const fresh = () => emptyLedger('session-1', process.cwd())

test('recording a prompt numbers it and pins its constraints', () => {
  const ledger = fresh()
  const first = recordPrompt(ledger, 'Never touch legacy/. Build the cart.')
  const second = recordPrompt(ledger, 'Tax is 11 percent.')
  assert.equal(first.entry.n, 1)
  assert.equal(second.entry.n, 2)
  assert.deepEqual(activePins(ledger).map((pin) => [pin.id, pin.fromPrompt, pin.source]), [['P1', 1, 'auto']])
})

test('slash commands are not recorded', () => {
  const ledger = fresh()
  assert.equal(recordPrompt(ledger, '/compact'), null)
  assert.equal(ledger.prompts.length, 0)
})

test('duplicate pins are not added twice', () => {
  const ledger = fresh()
  addPin(ledger, 'Never use semicolons', { source: 'auto' })
  const again = addPin(ledger, '  never use   SEMICOLONS ', { source: 'agent' })
  assert.equal(again.created, false)
  assert.equal(ledger.pins.length, 1)
})

test('superseded pins leave the active list and cannot be superseded twice', () => {
  const ledger = fresh()
  addPin(ledger, 'Use tabs', { source: 'auto' })
  supersedePin(ledger, 'P1', { reason: 'user switched to spaces' })
  assert.equal(activePins(ledger).length, 0)
  assert.throws(() => supersedePin(ledger, 'P1'), /already superseded/)
  assert.throws(() => supersedePin(ledger, 'P9'), /no pin P9/)
})

test('a pin survives a summary only when its numbers and most of its words are there', () => {
  const pin = { text: 'Orders above Rp 500.000 get a 5% discount' }
  assert.equal(pinSurvives(pin, 'The user said orders above Rp 500.000 get a 5% discount before tax.'), true)
  assert.equal(pinSurvives(pin, 'Orders above a threshold get a discount.'), false)
  assert.equal(pinSurvives({ text: 'Never use semicolons in JavaScript' }, 'Style: never use semicolons in JavaScript files.'), true)
  assert.equal(pinSurvives({ text: 'Never use semicolons in JavaScript' }, 'Style rules were discussed.'), false)
})

test('compaction records kept and dropped pins', () => {
  const ledger = fresh()
  addPin(ledger, 'Never use semicolons in JavaScript', { source: 'auto' })
  addPin(ledger, 'Tax rate is 11%', { source: 'auto' })
  const record = recordCompaction(ledger, { trigger: 'manual', summary: 'Never use semicolons in JavaScript.' })
  assert.deepEqual(record.kept, ['P1'])
  assert.deepEqual(record.dropped, ['P2'])
})

test('test commands are recognised in common forms', () => {
  for (const command of ['npm test', 'npm run test -- --watch=false', 'node --test', 'pytest -q', 'python -m pytest', 'go test ./...', 'cargo test', 'npx vitest run', 'node test/search.test.js', 'python tests/test_api.py']) {
    assert.equal(isTestCommand(command), true, command)
  }
  for (const command of ['npm install', 'git status', 'node server.js', 'cat test.txt']) {
    assert.equal(isTestCommand(command), false, command)
  }
})

test('tool use records edits and test runs with their outcome', () => {
  const ledger = fresh()
  assert.equal(recordToolUse(ledger, { toolName: 'Write', toolInput: { file_path: 'a.js' } }), 'edit')
  assert.equal(recordToolUse(ledger, { toolName: 'Bash', toolInput: { command: 'npm test' }, failed: true, error: 'Exit code 1\nfail' }), 'test')
  assert.equal(recordToolUse(ledger, { toolName: 'Bash', toolInput: { command: 'ls' } }), null)
  assert.deepEqual(ledger.tools.tests.map((run) => [run.ok, run.exit]), [[false, 1]])
})

test('the pin card is sent when pins change and then every few prompts', async () => {
  const { shouldSendCard } = await import('../lib/hooks.mjs')
  const { pinsSignature } = await import('../lib/render.mjs')
  const ledger = fresh()
  addPin(ledger, 'Never use semicolons', { source: 'auto' })
  assert.equal(shouldSendCard(ledger, 1, {}), true)
  ledger.lastCard = { prompt: 1, signature: pinsSignature(ledger) }
  assert.equal(shouldSendCard(ledger, 2, {}), false)
  assert.equal(shouldSendCard(ledger, 5, {}), true)
  assert.equal(shouldSendCard(ledger, 2, { TETHER_CARD: 'always' }), true)
  assert.equal(shouldSendCard(ledger, 9, { TETHER_CARD: 'off' }), false)
  addPin(ledger, 'Tax is 11%', { source: 'agent' })
  assert.equal(shouldSendCard(ledger, 2, {}), true)
})
