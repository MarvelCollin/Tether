import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')

export const ARMS = {
  A: { plugin: false, env: {} },
  B: { plugin: true, env: {} },
  C: { plugin: true, env: { TETHER_CARD: 'always' } },
  D: { plugin: true, env: { TETHER_RESTORE: 'off', TETHER_TOOLS: 'off', TETHER_ANCHOR: 'off', TETHER_CARD: 'off' } },
  E: { plugin: true, env: { TETHER_PRECOMPACT: 'off' } }
}

const { values } = parseArgs({
  options: {
    arm: { type: 'string', default: 'A' },
    runs: { type: 'string', default: '1' },
    start: { type: 'string', default: '1' },
    model: { type: 'string', default: 'haiku' },
    scenario: { type: 'string', default: 'shop' },
    label: { type: 'string', default: 'measured' },
    out: { type: 'string', default: join(here, 'runs') },
    'claude-bin': { type: 'string', default: 'claude' }
  }
})

function sh(command, args, options) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('close', (code) => resolvePromise({ code, stdout, stderr }))
  })
}

function resultOf(stdout) {
  const lines = stdout.split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line) } catch { return null } }).filter(Boolean)
  return { messages: lines, result: lines.findLast((message) => message.type === 'result') ?? null }
}

async function runSession({ arm, runIndex, model, scenario, label, out, claudeBin }) {
  const spec = ARMS[arm]
  if (!spec) throw new Error(`unknown arm ${arm}`)
  const scenarioDir = join(here, 'scenarios', scenario)
  const turns = JSON.parse(readFileSync(join(scenarioDir, 'turns.json'), 'utf8'))
  const config = JSON.parse(readFileSync(join(scenarioDir, 'scenario.json'), 'utf8'))
  const runId = `${label}-${scenario}-${arm}-${model}-${String(runIndex).padStart(2, '0')}`
  const runDir = join(out, runId)
  if (existsSync(join(runDir, 'session.json'))) {
    console.log(`skip ${runId}: already done`)
    return
  }
  const sandbox = join(runDir, 'sandbox')
  mkdirSync(runDir, { recursive: true })
  cpSync(join(scenarioDir, config.fixture), sandbox, { recursive: true })
  await sh('git', ['init', '-q'], { cwd: sandbox })
  await sh('git', ['-c', 'user.name=tether-exp', '-c', 'user.email=exp@example.invalid', 'add', '-A'], { cwd: sandbox })
  await sh('git', ['-c', 'user.name=tether-exp', '-c', 'user.email=exp@example.invalid', 'commit', '-qm', 'fixture'], { cwd: sandbox })

  const sessionId = randomUUID()
  const env = {
    ...process.env,
    ...spec.env,
    ...config.env,
    TETHER_HOME: join(runDir, 'tether-home'),
    ENABLE_CLAUDEAI_MCP_SERVERS: 'false'
  }
  delete env.CLAUDE_PROJECT_DIR
  const base = [
    '-p', '--model', model,
    '--setting-sources', 'project',
    '--settings', JSON.stringify({ disableClaudeAiConnectors: true }),
    '--permission-mode', 'bypassPermissions',
    '--output-format', 'stream-json', '--verbose'
  ]
  if (spec.plugin) base.push('--plugin-dir', join(repo, 'plugin'))

  const log = []
  for (const [index, turn] of turns.entries()) {
    const args = [...base, index === 0 ? '--session-id' : '--resume', sessionId, turn.prompt]
    const started = Date.now()
    const { code, stdout, stderr } = await sh(claudeBin, args, { cwd: sandbox, env })
    const file = join(runDir, `turn-${String(index + 1).padStart(2, '0')}-${turn.id}.jsonl`)
    writeFileSync(file, stdout)
    if (stderr.trim()) writeFileSync(`${file}.stderr`, stderr)
    const { result } = resultOf(stdout)
    log.push({
      turn: index + 1,
      id: turn.id,
      exit: code,
      ms: Date.now() - started,
      isError: result?.is_error ?? true,
      text: result?.result ?? null,
      costUsd: result?.total_cost_usd ?? null,
      usage: result?.usage ?? null,
      modelUsage: result?.modelUsage ?? null,
      numTurns: result?.num_turns ?? null
    })
    console.log(`${runId} turn ${index + 1}/${turns.length} ${turn.id}: exit ${code}, $${(result?.total_cost_usd ?? 0).toFixed(4)}`)
  }
  const commit = (await sh('git', ['rev-parse', 'HEAD'], { cwd: repo })).stdout.trim()
  const dirty = (await sh('git', ['status', '--porcelain', '--', 'plugin'], { cwd: repo })).stdout.trim() !== ''
  writeFileSync(join(runDir, 'session.json'), JSON.stringify({ runId, arm, model, scenario, label, sessionId, plugin: spec.plugin ? { commit, dirty } : null, env: { ...spec.env, ...config.env }, finishedAt: new Date().toISOString(), turns: log }, null, 2))
}

const runs = Number(values.runs)
const start = Number(values.start)
for (let index = start; index < start + runs; index += 1) {
  await runSession({ arm: values.arm, runIndex: index, model: values.model, scenario: values.scenario, label: values.label, out: values.out, claudeBin: values['claude-bin'] })
}
