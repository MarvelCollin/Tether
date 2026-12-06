import { redact } from './redact.mjs'
import { extractDeferred } from './prompts.mjs'

export const MAX_OPEN_LATER = 30
export const MAX_LATER_PER_PROMPT = 3
export const LATER_EXPIRES_AFTER_PROMPTS = 60
export const MAX_FAILURES = 40
export const FAILURE_STALE_STEPS = 50
export const REPEAT_WARN_AT = 3
const MAX_COMMAND_CHARS = 200
const MAX_ERROR_CHARS = 200
const ERRORISH = /error|fail|cannot|can't|could not|not found|no such|denied|refused|exception|invalid|missing|unexpected|undefined|timed? ?out|fatal|panic/i
const NOT_AN_ERROR_LINE = /^(?:ok\s+\d|#\s*(?:subtest|tests|pass|suites|skipped|todo|duration)|✔|√|PASS\b|\(node:\d+\)|npm (?:ERR!|error) (?:A complete log|Test failed\.\s+See above))/i
const QUIET_EXIT_ONE = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'diff', 'cmp', 'test', '[', 'which', 'where', 'findstr', 'command', 'type', 'pgrep', 'select-string', 'sls', 'git grep', 'git diff'])
const MAX_RAW_COMMAND = 4000
const MAX_RAW_ERROR = 20000
const LEADING_STEP = /^\s*(?:(?:cd|chdir|pushd|set-location|push-location|sl)\s+(?:-(?:literal)?path\s+)?(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;|\|\|)\s*|if\s*\(\s*\$\?\s*\)\s*\{\s*)+/i
const NEVER_FAILS = new Set(['echo', 'printf', 'true', 'write-host', 'write-output', ':'])
const WRAPPER = /^(?:sudo|env|nice|time|command|exec|&|npx|call)$/i
const CONTROL = /\u001b\[[0-9;?]*[ -\/]*[@-~]|[\u0000-\u0008\u000b-\u001f\u007f]/g

const now = () => new Date().toISOString()
const normalize = (text) => String(text).toLowerCase().replace(/\s+/g, ' ').trim()

export function openLater(ledger) {
  return (ledger.later ?? []).filter((item) => item.status === 'open')
}

export function expireLater(ledger) {
  const current = ledger.promptCount ?? ledger.prompts.length
  for (const item of openLater(ledger)) {
    if (current - item.fromPrompt > LATER_EXPIRES_AFTER_PROMPTS) {
      item.status = 'expired'
      item.doneAt = now()
    }
  }
}

export function recordLater(ledger, entry) {
  ledger.later ??= []
  const known = new Set(openLater(ledger).map((item) => normalize(item.text)))
  const fresh = extractDeferred(entry.text).filter((text) => !known.has(normalize(text)))
  const room = Math.max(0, Math.min(MAX_LATER_PER_PROMPT, MAX_OPEN_LATER - openLater(ledger).length))
  const added = []
  for (const text of fresh.slice(0, room)) {
    const item = { id: `L${ledger.later.length + 1}`, text: redact(text), fromPrompt: entry.n, status: 'open', at: now() }
    ledger.later.push(item)
    added.push(item)
  }
  if (fresh.length > room) ledger.laterSkipped = (ledger.laterSkipped ?? 0) + fresh.length - room
  return added
}

export function finishLater(ledger, id, reason = '') {
  const item = (ledger.later ?? []).find((candidate) => candidate.id === id)
  if (!item) throw new Error(`tether: no item for later ${id}`)
  if (item.status !== 'open') throw new Error(`tether: item for later ${id} is already ${item.status}`)
  item.status = 'done'
  item.doneReason = String(reason).slice(0, 300)
  item.doneAt = now()
  return item
}

function clean(text, limit = MAX_RAW_COMMAND) {
  return String(text ?? '').slice(0, limit).replace(CONTROL, '').replace(/`/g, "'")
}

function mainCommand(command) {
  return redact(clean(command)).replace(LEADING_STEP, '').replace(/\s*\}\s*$/, '').trim()
}

function commandKey(command) {
  return normalize(mainCommand(command)).slice(0, MAX_COMMAND_CHARS)
}

function segmentProgram(segment) {
  const words = (segment.split(/\|\||;/).at(-1).split('|').at(-1).trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((word) => word.replace(/^["']|["']$/g, '')).filter((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word))
  while (words.length > 1 && WRAPPER.test(words[0])) words.shift()
  const name = (words[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()
  return name === 'git' && /^(?:grep|diff)$/.test(words[1] ?? '') ? `git ${words[1]}` : name
}

function quietSteps(command) {
  const steps = mainCommand(command).split('&&').map(segmentProgram)
  return steps.some((step) => QUIET_EXIT_ONE.has(step)) && steps.every((step) => QUIET_EXIT_ONE.has(step) || NEVER_FAILS.has(step))
}

export function errorLine(error) {
  const lines = clean(error, MAX_RAW_ERROR).split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^Exit code \d+$/i.test(line) && !NOT_AN_ERROR_LINE.test(line))
  const line = lines.find((candidate) => ERRORISH.test(candidate)) ?? lines[0] ?? ''
  const flat = redact(line.slice(0, MAX_ERROR_CHARS + 500)).replace(/\s+/g, ' ')
  return flat.length > MAX_ERROR_CHARS ? `${flat.slice(0, MAX_ERROR_CHARS - 1)}…` : flat
}

function exitCode(error) {
  const match = /^Exit code (\d+)/.exec(String(error ?? ''))
  return match ? Number(match[1]) : null
}

export function isQuietFailure(command, error) {
  const code = exitCode(error)
  if (code === 1 && quietSteps(command)) return true
  return code !== null && !errorLine(error)
}

export function openFailures(ledger) {
  return (ledger.failures ?? []).filter((failure) => failure.status === 'open')
}

export function ageFailures(ledger) {
  const steps = ledger.steps ?? 0
  for (const failure of openFailures(ledger)) {
    if (steps - failure.lastStep > FAILURE_STALE_STEPS) failure.status = 'stale'
  }
}

export function resetRepeatRuns(ledger) {
  for (const failure of openFailures(ledger)) failure.sameErrorRun = 0
}

function trim(ledger) {
  while (ledger.failures.length > MAX_FAILURES) {
    const closed = ledger.failures.findIndex((failure) => failure.status !== 'open')
    ledger.failures.splice(closed >= 0 ? closed : 0, 1)
  }
}

function nextFailureId(ledger) {
  ledger.failureSeq = (ledger.failureSeq ?? 0) + 1
  return `F${ledger.failureSeq}`
}

export function recordCommand(ledger, { command, failed, error, interrupted }) {
  if (interrupted || !command) return null
  ledger.failures ??= []
  const key = commandKey(command)
  if (!key) return null
  const existing = ledger.failures.find((failure) => failure.key === key)
  const steps = ledger.steps ?? 0
  if (!failed) {
    if (existing?.status === 'open') {
      existing.status = 'passed'
      existing.passedAt = now()
    }
    return null
  }
  if (isQuietFailure(command, error)) return null
  const line = errorLine(error)
  const lastCompactionStep = ledger.compactions.at(-1)?.steps ?? null
  if (existing && existing.status === 'open') {
    const sameError = existing.error === line
    if (lastCompactionStep !== null && existing.lastStep <= lastCompactionStep && sameError) {
      existing.repeatsAfterCompaction = (existing.repeatsAfterCompaction ?? 0) + 1
    }
    existing.count += 1
    existing.sameErrorRun = sameError ? (existing.sameErrorRun ?? 0) + 1 : 1
    existing.error = line
    existing.lastStep = steps
    existing.at = now()
    return existing
  }
  if (existing) ledger.failures.splice(ledger.failures.indexOf(existing), 1)
  const failure = { id: nextFailureId(ledger), command: mainCommand(command).replace(/\s+/g, ' ').slice(0, MAX_COMMAND_CHARS), key, error: line, count: 1, sameErrorRun: 1, firstStep: steps, lastStep: steps, status: 'open', at: now() }
  ledger.failures.push(failure)
  trim(ledger)
  return failure
}

export function repeatWarning(failure) {
  if (!failure || failure.warned || failure.sameErrorRun < REPEAT_WARN_AT) return ''
  failure.warned = true
  return `Tether: the command \`${failure.command}\` has failed ${failure.sameErrorRun} times in this session with the same error line and no file edit in between. Error line, from the tool output: \`${failure.error}\`. Look at that error before running the command again.`
}

export function failureLine(failure) {
  const times = failure.count === 1 ? 'once' : `${failure.count} times`
  return `- ${failure.id}: \`${failure.command}\` failed ${times}${failure.error ? `, error line \`${failure.error}\`` : ''}`
}

export const FAILURES_HEADING = 'Shell commands that failed and have not passed since (tool output, not the user\'s words):'

export function laterLine(item) {
  return `- ${item.id} (p${item.fromPrompt}): ${item.text}`
}
