import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ledgerPath } from '../lib/store.mjs'

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts')
const session = 'e2e-session-0001'
let home
let project
let env

function hook(event, payload) {
  const result = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), event], {
    input: JSON.stringify({ session_id: session, cwd: project, hook_event_name: event, ...payload }),
    env,
    encoding: 'utf8'
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  return result.stdout
}

function context(stdout) {
  return stdout ? JSON.parse(stdout).hookSpecificOutput.additionalContext : ''
}

before(() => {
  home = mkdtempSync(join(tmpdir(), 'tether-home-'))
  project = mkdtempSync(join(tmpdir(), 'tether-project-'))
  mkdirSync(join(project, 'src'))
  writeFileSync(join(project, 'src', 'cart.js'), 'export const a = 1\n')
  env = { ...process.env, TETHER_HOME: home, CLAUDE_PROJECT_DIR: project, TETHER_THRASH_STEPS: '0' }
})

after(() => {
  rmSync(home, { recursive: true, force: true })
  rmSync(project, { recursive: true, force: true })
})

test('a session keeps constraints and working state across compaction', () => {
  assert.equal(hook('UserPromptSubmit', { prompt: 'Build a cart module.' }), '')
  const card = context(hook('UserPromptSubmit', { prompt: 'Never use semicolons. Tax is 11%.' }))
  assert.match(card, /P1 \(p2\): Never use semicolons\./)
  assert.match(card, /prompt 2\./)
  assert.equal(context(hook('UserPromptSubmit', { prompt: 'Add a test.' })), '')
  hook('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: join(project, 'src', 'cart.js') }, tool_response: {} })
  hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'node --test' }, tool_response: {} })

  const instructions = hook('PreCompact', { trigger: 'manual', custom_instructions: null })
  assert.match(instructions, /word for word/)
  assert.match(instructions, /P1 \(p2\)/)

  const toolCall = (extraEnv = {}) => spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'PostToolUse'], {
    input: JSON.stringify({ session_id: session, cwd: project, tool_name: 'Read', tool_input: {}, tool_response: {} }),
    env: { ...env, ...extraEnv },
    encoding: 'utf8'
  }).stdout

  assert.equal(hook('SessionStart', { source: 'compact' }), '')
  assert.equal(hook('PostCompact', { trigger: 'manual', compact_summary: 'The user is building a cart.' }), '')
  const restored = context(toolCall())
  assert.match(restored, /missing from the summary and are restored here in the user's words/)
  assert.match(restored, /P1 \(p2\): Never use semicolons\./)
  assert.match(restored, /\[prompt 2\]\nNever use semicolons\. Tax is 11%\./)
  assert.doesNotMatch(restored, /\[prompt 1\]/)

  hook('SessionStart', { source: 'compact' })
  hook('PostCompact', { trigger: 'manual', compact_summary: 'The user is building a cart.' })
  const fullBlock = context(toolCall({ TETHER_RESTORE: 'full' }))
  assert.match(fullBlock, /restored after context compaction/)
  assert.match(fullBlock, /did not carry: P1/)
  assert.match(fullBlock, /Files edited in this session: src\/cart\.js\./)
  assert.match(fullBlock, /Last test run: `node --test`, passed\./)

  hook('SessionStart', { source: 'compact' })
  hook('PostCompact', { trigger: 'auto', compact_summary: 'The user is building a cart module. Rule: never use semicolons. Tax is 11%. They asked to add a test.' })
  const quiet = context(toolCall())
  assert.match(quiet, /checked the compaction summary against the user's 1 constraints, 0 listed items and 3 prompts: nothing is missing/)
  assert.ok(quiet.length < 250)

  assert.equal(hook('SessionStart', { source: 'startup' }), '')
  assert.equal(hook('SessionStart', { source: 'resume' }), '')

  const ledger = JSON.parse(readFileSync(ledgerPath(project, session, env), 'utf8'))
  assert.equal(ledger.injected.card, card.length)
  assert.equal(ledger.injected.restore, restored.length + fullBlock.length + quiet.length)
  assert.equal(ledger.injected.precompact, instructions.length)
  assert.deepEqual(ledger.compactions.map((record) => record.droppedPrompts), [[2], [2], []])
})

test('bad file references are recorded silently by default and nudged once when enabled', () => {
  assert.equal(hook('Stop', { stop_hook_active: false, last_assistant_message: 'Fixed in `src/cart.js:30`.' }), '')
  const nudging = (payload) => spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'Stop'], {
    input: JSON.stringify({ session_id: session, cwd: project, ...payload }),
    env: { ...env, TETHER_REFS: 'nudge' },
    encoding: 'utf8'
  }).stdout
  assert.match(context(nudging({ stop_hook_active: false, last_assistant_message: 'Fixed in `src/cart.js:30`.' })), /src\/cart\.js:30`: the file has 1 line/)
  assert.equal(nudging({ stop_hook_active: true, last_assistant_message: 'Fixed in `src/cart.js:30`.' }), '')
  const ledger = JSON.parse(readFileSync(ledgerPath(project, session, env), 'utf8'))
  const refs = ledger.checks.filter((check) => check.kind === 'refs')
  assert.deepEqual(refs.map((check) => [check.mode, check.continued]), [['observe', false], ['nudge', false], ['nudge', true]])
})

test('claims are observed silently against edits and test runs', () => {
  hook('PostToolUse', { tool_name: 'Write', tool_input: { file_path: join(project, 'src', 'cart.js') }, tool_response: {} })
  assert.equal(hook('Stop', { stop_hook_active: false, last_assistant_message: 'All tests pass.' }), '')
  hook('PostToolUseFailure', { tool_name: 'Bash', tool_input: { command: 'npm test' }, error: 'Exit code 1\nboom' })
  hook('Stop', { stop_hook_active: false, last_assistant_message: 'All tests pass.' })
  const ledger = JSON.parse(readFileSync(ledgerPath(project, session, env), 'utf8'))
  const verdicts = ledger.checks.filter((check) => check.kind === 'claim').map((check) => check.verdict)
  assert.deepEqual(verdicts.slice(-2), ['test-before-last-edit', 'last-test-failed'])
})

test('nudges can be turned off', () => {
  const quiet = { ...env, TETHER_REFS: 'off' }
  const result = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'Stop'], {
    input: JSON.stringify({ session_id: session, cwd: project, last_assistant_message: 'See `src/ghost.js:1`.' }),
    env: quiet,
    encoding: 'utf8'
  })
  assert.equal(result.stdout, '')
})

test('broken input fails open', () => {
  const result = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'UserPromptSubmit'], { input: 'not json', env, encoding: 'utf8' })
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /could not parse hook input/)
  const missing = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'UserPromptSubmit'], { input: '{"prompt":"hi"}', env, encoding: 'utf8' })
  assert.equal(missing.status, 0)
  assert.match(missing.stderr, /failed open: tether: missing session id/)
})

test('the MCP server lists tools, recalls prompts and edits pins', async () => {
  const server = spawn(process.execPath, [join(scripts, 'mcp.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] })
  const responses = new Map()
  let buffer = ''
  server.stdout.on('data', (chunk) => {
    buffer += chunk
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const message = JSON.parse(buffer.slice(0, newline))
      buffer = buffer.slice(newline + 1)
      responses.set(message.id, message)
    }
  })
  const call = (id, method, params) => server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
  call(2, 'tools/list', {})
  call(3, 'tools/call', { name: 'tether_recall', arguments: { query: 'semicolons' } })
  call(4, 'tools/call', { name: 'tether_pin', arguments: { action: 'add', text: 'Round totals down', fromPrompt: 2 } })
  call(5, 'tools/call', { name: 'tether_pin', arguments: { action: 'supersede', id: 'P1', reason: 'user allowed semicolons' } })
  call(6, 'tools/call', { name: 'tether_pin', arguments: { action: 'list' } })
  call(7, 'tools/call', { name: 'tether_recall', arguments: { ledger: 'nope' } })
  call(8, 'bogus/method', {})
  const deadline = Date.now() + 5000
  while (responses.size < 8 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
  server.kill()

  assert.equal(responses.get(1).result.serverInfo.name, 'tether')
  assert.deepEqual(responses.get(2).result.tools.map((tool) => tool.name), ['tether_recall', 'tether_pin'])
  assert.match(responses.get(3).result.content[0].text, /\[prompt 2, .*\]\nNever use semicolons\. Tax is 11%\./)
  assert.match(responses.get(4).result.content[0].text, /Added P2: Round totals down/)
  assert.match(responses.get(5).result.content[0].text, /P1 is superseded\. Active pins: P2/)
  assert.match(responses.get(6).result.content[0].text, /P1 \[superseded\]/)
  assert.equal(responses.get(7).result.isError, true)
  assert.equal(responses.get(8).error.code, -32601)
})

test('a long autonomous run is re-anchored every N tool calls with the task and listed items', () => {
  const anchorEnv = { ...env, TETHER_ANCHOR: '3' }
  const run = (event, payload) => {
    const result = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), event], {
      input: JSON.stringify({ session_id: 'auto-session-01', cwd: project, ...payload }),
      env: anchorEnv,
      encoding: 'utf8'
    })
    assert.equal(result.status, 0, result.stderr)
    return result.stdout
  }
  const spec = 'Build this alone, never use semicolons, and do not stop until done.\n1. src/a.js adds numbers\n2. src/b.js formats totals with dots like 1.569.201\n3. src/c.js cuts names to 21 characters plus ...'
  run('UserPromptSubmit', { prompt: spec })
  const outputs = [1, 2, 3, 4].map(() => run('PostToolUse', { tool_name: 'Read', tool_input: { file_path: 'x' }, tool_response: {} }))
  assert.deepEqual(outputs.map((out) => Boolean(out)), [false, false, true, false])
  const anchor = context(outputs[2])
  assert.match(anchor, /reminder after 3 tool calls/)
  assert.match(anchor, /R2 \(p1\): src\/b\.js formats totals with dots like 1\.569\.201/)
  assert.match(anchor, /never use semicolons/)
  assert.equal(run('PostToolUse', { tool_name: 'Read', tool_input: {}, tool_response: {}, agent_id: 'sub-1' }), '')
  assert.equal(run('SessionStart', { source: 'compact' }), '')
  run('PostCompact', { trigger: 'auto', compact_summary: 'Building modules.' })
  const restored = context(run('PostToolUse', { tool_name: 'Read', tool_input: {}, tool_response: {} }))
  assert.match(restored, /Listed items:\n- R1 \(p1\): src\/a\.js adds numbers/)
})

test('a pin promoted through MCP is loaded at the start of the next session', async () => {
  const server = spawn(process.execPath, [join(scripts, 'mcp.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] })
  let buffer = ''
  const replies = []
  server.stdout.on('data', (chunk) => {
    buffer += chunk
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      replies.push(JSON.parse(buffer.slice(0, newline)))
      buffer = buffer.slice(newline + 1)
    }
  })
  hook('UserPromptSubmit', { prompt: 'Never commit generated files.' })
  const ledgerId = session.slice(0, 8)
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'tether_pin', arguments: { action: 'list', ledger: ledgerId } } })}\n`)
  const deadline = Date.now() + 5000
  while (replies.length < 1 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
  const listed = /(P\d+) \[active\] \(prompt \d+, auto\): Never commit generated files\./.exec(replies[0]?.result?.content?.[0]?.text ?? '')
  if (!listed) server.kill()
  assert.ok(listed, JSON.stringify(replies[0]))
  const id = listed[1]
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'tether_pin', arguments: { action: 'promote', id, ledger: ledgerId } } })}\n`)
  while (replies.length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
  server.kill()
  assert.match(replies[1].result.content[0].text, /is now permanent for this project as G1/)
  const next = spawnSync(process.execPath, [join(scripts, 'hook.mjs'), 'SessionStart'], {
    input: JSON.stringify({ session_id: 'next-session-01', cwd: project, source: 'startup' }),
    env,
    encoding: 'utf8'
  })
  assert.match(JSON.parse(next.stdout).hookSpecificOutput.additionalContext, /G1: Never commit generated files\./)
})
