import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emptyLedger, saveLedger } from '../lib/store.mjs'
import { addPin } from '../lib/ledger.mjs'
import { similarity, recurrence, promote, demote, loadProjectPins } from '../lib/recurrence.mjs'

let home
let env
const project = join(tmpdir(), 'tether-recurrence-project')

before(() => {
  home = mkdtempSync(join(tmpdir(), 'tether-recurrence-'))
  env = { TETHER_HOME: home }
})

after(() => rmSync(home, { recursive: true, force: true }))

function session(id, texts) {
  const ledger = emptyLedger(id, project)
  for (const text of texts) addPin(ledger, text, { source: 'auto' })
  saveLedger(ledger, env)
  return ledger
}

test('similar constraints match, different numbers or topics do not', () => {
  assert.ok(similarity('Never use semicolons in JavaScript files', 'never use semicolons in javascript') >= 0.6)
  assert.equal(similarity('Tax is 11%', 'Tax is 10%'), 0)
  assert.ok(similarity('Never touch legacy/', 'Always write tests first') < 0.6)
})

test('a constraint stated in earlier sessions is counted as recurring', () => {
  session('old-1', ['Never use semicolons in JavaScript files'])
  session('old-2', ['never use semicolons in javascript', 'Use tabs'])
  session('old-3', ['Always write tests first'])
  const current = session('current', ['Never use semicolons in JavaScript files.', 'Commit with conventional messages'])
  assert.deepEqual(recurrence(current, env), { P1: 2 })
})

test('promoting a pin stores it once for the project, and it can be removed', () => {
  const current = session('current-2', ['Never use semicolons in JavaScript files'])
  const first = promote(current, 'P1', env)
  const again = promote(current, 'P1', env)
  assert.equal(first.created, true)
  assert.equal(first.pin.id, 'G1')
  assert.equal(again.created, false)
  assert.equal(loadProjectPins(project, env).length, 1)
  assert.deepEqual(demote(project, 'G1', env), [])
  assert.throws(() => demote(project, 'G1', env), /no project pin G1/)
  assert.throws(() => promote(current, 'P9', env), /no pin P9/)
})
