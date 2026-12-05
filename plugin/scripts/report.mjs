import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { projectDirOf } from '../lib/store.mjs'
import { loadProjectPins } from '../lib/recurrence.mjs'

const usable = (value) => (value && !value.includes('${') ? value : '')
const { values, positionals } = parseArgs({ options: { project: { type: 'string' }, data: { type: 'string' } }, allowPositionals: true })
const projectDir = usable(values.project) || positionals[0] || process.env.CLAUDE_PROJECT_DIR || process.cwd()
const env = usable(values.data) && !process.env.TETHER_HOME ? { ...process.env, CLAUDE_PLUGIN_DATA: values.data } : process.env
const dir = projectDirOf(projectDir, env)

function loadAll() {
  let names = []
  try { names = readdirSync(dir) } catch { return [] }
  return names
    .filter((name) => name.endsWith('.json') && name !== 'active.json' && name !== 'project-pins.json')
    .map((name) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch { return null } })
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

const ledgers = loadAll()
if (!ledgers.length) {
  console.log(`Tether has no sessions recorded for ${projectDir}.`)
  process.exit(0)
}

const sum = (list, pick) => list.reduce((total, item) => total + (pick(item) ?? 0), 0)
const pins = ledgers.flatMap((ledger) => ledger.pins)
const compactions = ledgers.flatMap((ledger) => ledger.compactions)
const checks = ledgers.flatMap((ledger) => ledger.checks)
const refChecks = checks.filter((check) => check.kind === 'refs')
const nudges = refChecks.filter((check) => check.mode === 'nudge' && check.problems.length && !check.continued)
const claims = checks.filter((check) => check.kind === 'claim')
const verdicts = claims.reduce((counts, claim) => ({ ...counts, [claim.verdict]: (counts[claim.verdict] ?? 0) + 1 }), {})
const injected = ledgers.map((ledger) => ledger.injected ?? {})
function injectedSummary(list) {
  const totals = {}
  for (const item of list) for (const [kind, chars] of Object.entries(item)) if (kind !== 'count') totals[kind] = (totals[kind] ?? 0) + chars
  const all = Object.values(totals).reduce((a, b) => a + b, 0)
  const parts = Object.entries(totals).map(([kind, chars]) => `${kind} ${chars}`)
  return `${parts.join(', ') || 'none'} (about ${Math.round(all / 4)} tokens in all)`
}
const keptTotal = sum(compactions, (record) => record.kept.length)
const droppedTotal = sum(compactions, (record) => record.dropped.length)

const lines = [
  `Tether report for ${projectDir}`,
  `Sessions: ${ledgers.length}, prompts recorded: ${sum(ledgers, (ledger) => ledger.prompts.length)}`,
  `Pins: ${pins.length} (${pins.filter((pin) => pin.status === 'active').length} active, ${pins.filter((pin) => pin.status === 'superseded').length} superseded; ${pins.filter((pin) => pin.source === 'auto').length} from prompts, ${pins.filter((pin) => pin.source === 'agent').length} added by the agent)`,
  `Compactions: ${compactions.length}; pins the summary carried: ${keptTotal}, dropped: ${droppedTotal}${keptTotal + droppedTotal ? ` (${Math.round((100 * droppedTotal) / (keptTotal + droppedTotal))}% dropped)` : ''}`,
  `File reference checks: ${refChecks.length} replies with references, ${nudges.length} nudges sent`,
  `Completion claims recorded (silent): ${claims.length}${claims.length ? ` (${Object.entries(verdicts).map(([verdict, count]) => `${verdict} ${count}`).join(', ')})` : ''}`,
  `Characters injected: ${injectedSummary(injected)}`,
  '',
  'Latest session:'
]
const permanent = loadProjectPins(projectDir, env)
if (permanent.length) {
  lines.push('Permanent pins for this project:')
  for (const pin of permanent) lines.push(`  ${pin.id}: ${pin.text}`)
  lines.push('')
}
const latest = ledgers[0]
lines.push(`  ${latest.sessionId.slice(0, 8)}, ${latest.prompts.length} prompts, updated ${latest.updatedAt}`)
for (const pin of latest.pins) lines.push(`  ${pin.id} [${pin.status}] (prompt ${pin.fromPrompt ?? '?'}): ${pin.text}`)
for (const record of latest.compactions) lines.push(`  compaction after prompt ${record.afterPrompt}: kept ${record.kept.join(', ') || 'none'}; dropped ${record.dropped.join(', ') || 'none'}`)
console.log(lines.join('\n'))
