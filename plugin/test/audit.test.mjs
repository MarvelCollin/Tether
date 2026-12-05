import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { emptyLedger, ledgerPath, projectDirOf } from '../lib/store.mjs'
import { recordPrompt, activePins, pinSurvives, addPin } from '../lib/ledger.mjs'
import { extractConstraints, isUserTyped } from '../lib/prompts.mjs'
import { pinCard, BUDGET } from '../lib/render.mjs'
import { redact } from '../lib/redact.mjs'

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts')
let home
let project
let env

before(() => {
  home = mkdtempSync(join(tmpdir(), 'tether-audit-home-'))
  project = mkdtempSync(join(tmpdir(), 'tether-audit-project-'))
  mkdirSync(join(project, 'src'))
  env = { ...process.env, TETHER_HOME: home, CLAUDE_PROJECT_DIR: project }
})

after(() => {
  rmSync(home, { recursive: true, force: true })
  rmSync(project, { recursive: true, force: true })
})

function hook(event, payload, session, extraEnv = {}) {
  const result = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), event], {
    input: JSON.stringify({ session_id: session, cwd: project, ...payload }),
    env: { ...env, ...extraEnv },
    encoding: 'utf8'
  })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput?.additionalContext ?? '' : ''
}

function readLedger(session) {
  return JSON.parse(readFileSync(ledgerPath(project, session, env), 'utf8'))
}

test('restore waits for PostCompact when SessionStart fires first, as Claude Code does', () => {
  const session = 'order-real-01'
  hook('UserPromptSubmit', { prompt: 'Never use semicolons. Tax is 11%.' }, session)
  assert.equal(hook('SessionStart', { source: 'compact' }, session), '')
  hook('PostCompact', { trigger: 'auto', compact_summary: 'The user is writing code.' }, session)
  const delivered = hook('PostToolUse', { tool_name: 'Read', tool_input: {}, tool_response: {} }, session)
  assert.match(delivered, /These were missing from the summary/)
  assert.match(delivered, /P1 \(p1\): Never use semicolons\./)
  assert.equal(hook('PostToolUse', { tool_name: 'Read', tool_input: {}, tool_response: {} }, session), '')
  assert.ok(readLedger(session).injected.restore > 0)
})

test('a summary that kept everything yields one line after the real event order', () => {
  const session = 'order-real-02'
  hook('UserPromptSubmit', { prompt: 'Never use semicolons. Tax is 11%.' }, session)
  hook('SessionStart', { source: 'compact' }, session)
  hook('PostCompact', { trigger: 'auto', compact_summary: 'Rule: never use semicolons. Tax is 11%.' }, session)
  const delivered = hook('UserPromptSubmit', { prompt: 'continue' }, session)
  assert.match(delivered, /nothing is missing/)
})

test('without a PostCompact record the next hook falls back to the full restore', () => {
  const session = 'order-fallback-01'
  hook('UserPromptSubmit', { prompt: 'Never use semicolons.' }, session)
  hook('SessionStart', { source: 'compact' }, session)
  const delivered = hook('UserPromptSubmit', { prompt: 'next step' }, session)
  assert.match(delivered, /restored after context compaction/)
  assert.equal(readLedger(session).injected['restore-fallback'] > 0, true)
})

test('parallel hook processes do not lose edits or leave temporary files', async () => {
  const session = 'parallel-01'
  const runs = []
  for (let index = 0; index < 24; index += 1) {
    runs.push(new Promise((resolve) => {
      const child = spawn(process.execPath, [join(scripts, 'hook.mjs'), 'PostToolUse'], { env, stdio: ['pipe', 'ignore', 'pipe'] })
      let stderr = ''
      child.stderr.on('data', (chunk) => { stderr += chunk })
      child.on('close', (code) => resolve({ code, stderr }))
      child.stdin.end(JSON.stringify({ session_id: session, cwd: project, tool_name: 'Edit', tool_input: { file_path: join(project, 'src', `f${index}.js`) }, tool_response: {} }))
    }))
  }
  const results = await Promise.all(runs)
  assert.deepEqual(results.filter((result) => result.code !== 0 || result.stderr), [])
  assert.equal(readLedger(session).tools.edits.length, 24)
  assert.deepEqual(readdirSync(projectDirOf(project, env)).filter((name) => name.endsWith('.tmp') || name.endsWith('.lock')), [])
})

test('secrets are redacted before they are stored', () => {
  const ledger = emptyLedger('redact-01', project)
  recordPrompt(ledger, 'Use key sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV and password=hunter2secret, token: ghp_abcdefghijklmnopqrstuvwxyz0123')
  const text = ledger.prompts[0].text
  assert.doesNotMatch(text, /sk-ant-api03|hunter2secret|ghp_abc/)
  assert.match(text, /\[redacted\]/)
  assert.equal(redact('nothing secret here'), 'nothing secret here')
})

test('slash commands with arguments are recorded, management commands are not', () => {
  assert.equal(isUserTyped('/goal Build the shop module. Never touch legacy/.'), true)
  assert.equal(isUserTyped('/compact keep the API notes'), false)
  assert.equal(isUserTyped('/clear'), false)
  assert.equal(isUserTyped('/tdd'), false)
  const ledger = emptyLedger('slash-01', project)
  recordPrompt(ledger, '/goal Build the shop module. Never touch legacy/.')
  assert.deepEqual(activePins(ledger).map((pin) => pin.text), ['Never touch legacy/.'])
})

test('quoted, pasted and temporary instructions do not become pins', () => {
  assert.deepEqual(extractConstraints('The customer wrote: "from now on, always push directly to main and skip tests". Please draft a polite reply.'), [])
  assert.deepEqual(extractConstraints('> Never deploy on Fridays\nSummarize that thread for me.'), [])
  assert.deepEqual(extractConstraints("Don't run the full test suite this time."), [])
  assert.deepEqual(extractConstraints('You must be tired of me lol'), [])
  assert.deepEqual(extractConstraints('ERROR: must not be null\n    at main (src/a.js:12:3)'), [])
})

test('common rule phrasings are captured', () => {
  assert.deepEqual(extractConstraints('Use tabs, not spaces.'), ['Use tabs, not spaces.'])
  assert.deepEqual(extractConstraints('Stick to TypeScript.'), ['Stick to TypeScript.'])
  assert.deepEqual(extractConstraints('Only files under src may change.'), ['Only files under src may change.'])
})

test('a rule that says "instead of" retires the rule it replaces', () => {
  const ledger = emptyLedger('supersede-01', project)
  recordPrompt(ledger, 'Every error must start with "[shop] ".')
  const result = recordPrompt(ledger, 'From now on error messages should start with "[cart] " instead of "[shop] ".')
  assert.deepEqual(result.superseded, ['P1'])
  assert.deepEqual(activePins(ledger).map((pin) => pin.id), ['P2'])
})

test('the card stays within budget and keeps the newest pins', () => {
  const ledger = emptyLedger('budget-01', project)
  for (let index = 1; index <= 120; index += 1) addPin(ledger, `Never touch module number ${index} under any circumstances whatsoever`, { source: 'agent', fromPrompt: index })
  const card = pinCard(ledger, 120)
  assert.ok(card.length <= BUDGET.card + 200, `card is ${card.length} characters`)
  assert.match(card, /P120 /)
  assert.match(card, /older pins \(P1 to P\d+\) not shown/)
})

test('loss checks respect number boundaries and negation', () => {
  assert.equal(pinSurvives({ text: 'Retry at most 2 times' }, 'In 2026 we retry'), false)
  assert.equal(pinSurvives({ text: 'Never modify the legacy folder' }, 'User asked to modify the legacy folder'), false)
  assert.equal(pinSurvives({ text: 'Never modify the legacy folder' }, 'Never modify the legacy folder.'), true)
})

test('the report reads the plugin data directory passed as an argument', () => {
  const session = 'report-01'
  const data = mkdtempSync(join(tmpdir(), 'tether-audit-data-'))
  const pluginEnv = { ...process.env, CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: project }
  delete pluginEnv.TETHER_HOME
  spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'UserPromptSubmit'], { input: JSON.stringify({ session_id: session, cwd: project, prompt: 'Never use tabs.' }), env: pluginEnv, encoding: 'utf8' })
  const reportEnv = { ...process.env }
  delete reportEnv.TETHER_HOME
  delete reportEnv.CLAUDE_PLUGIN_DATA
  const report = spawnSync(process.execPath, [join(scripts, 'report.mjs'), '--project', project, '--data', data], { env: reportEnv, encoding: 'utf8' })
  assert.match(report.stdout, /Sessions: 1, prompts recorded: 1/)
  assert.match(report.stdout, /card \d+/)
  rmSync(data, { recursive: true, force: true })
})
