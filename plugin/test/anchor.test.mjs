import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../lib/store.mjs'
import { extractRequirements, recordRequirements, taskPrompt, countStep, markAnchored, anchorBlock } from '../lib/anchor.mjs'

const spec = [
  'Build the shop module end to end without checking in.',
  'Build, in this order:',
  '1. src/search.js findByName(query), sorted by price',
  '2. src/stock.js lowStock(threshold)',
  '3. src/receipt.js with names cut to 21 characters plus "..."',
  'Run the tests when done.'
].join('\n')

test('a spec with three or more list items yields requirements', () => {
  assert.deepEqual(extractRequirements(spec), [
    'src/search.js findByName(query), sorted by price',
    'src/stock.js lowStock(threshold)',
    'src/receipt.js with names cut to 21 characters plus "..."'
  ])
  assert.deepEqual(extractRequirements('- one\n- two'), [])
  assert.deepEqual(extractRequirements('```\n1. a\n2. b\n3. c\n```'), [])
})

test('requirements are numbered across prompts', () => {
  const ledger = emptyLedger('anchor-1', process.cwd())
  recordRequirements(ledger, { n: 1, text: spec })
  recordRequirements(ledger, { n: 2, text: '- a\n- b\n- c' })
  assert.deepEqual(ledger.requirements.map((item) => [item.id, item.fromPrompt]), [['R1', 1], ['R2', 1], ['R3', 1], ['R4', 2], ['R5', 2], ['R6', 2]])
})

test('the task prompt is the latest substantial prompt', () => {
  const ledger = emptyLedger('anchor-2', process.cwd())
  ledger.prompts.push({ n: 1, text: spec.repeat(2) }, { n: 2, text: 'keep going' })
  assert.equal(taskPrompt(ledger).n, 1)
})

test('anchors fire every N steps and reset when marked', () => {
  const ledger = emptyLedger('anchor-3', process.cwd())
  const env = { TETHER_ANCHOR: '3' }
  assert.deepEqual([countStep(ledger, env), countStep(ledger, env), countStep(ledger, env)], [false, false, true])
  markAnchored(ledger)
  assert.equal(countStep(ledger, env), false)
  assert.equal(countStep(ledger, { TETHER_ANCHOR: 'off' }), false)
})

test('the anchor block carries constraints, listed items and the task verbatim within budget', () => {
  const ledger = emptyLedger('anchor-4', process.cwd())
  ledger.prompts.push({ n: 1, text: spec })
  recordRequirements(ledger, ledger.prompts[0])
  ledger.steps = 40
  const block = anchorBlock(ledger, { pinLines: () => ['- P1 (p1): Never use semicolons'], label: 'anchor-4' })
  assert.match(block, /reminder after 40 tool calls/)
  assert.match(block, /P1 \(p1\): Never use semicolons/)
  assert.match(block, /R3 \(p1\): src\/receipt\.js with names cut to 21/)
  assert.match(block, /prompt 1, verbatim:\nBuild the shop module/)
  ledger.prompts[0].text = 'x'.repeat(9000)
  assert.ok(anchorBlock(ledger, { pinLines: () => [], label: 'anchor-4' }).length <= 4000)
})
