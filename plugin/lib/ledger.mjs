import { extractConstraints, isUserTyped, MAX_PIN_CHARS } from './prompts.mjs'

export const MAX_PROMPT_CHARS = 50000

const now = () => new Date().toISOString()

function normalize(text) {
  return String(text).toLowerCase().replace(/\s+/g, ' ').trim()
}

export function activePins(ledger) {
  return ledger.pins.filter((pin) => pin.status === 'active')
}

export function addPin(ledger, text, { source, fromPrompt = null } = {}) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_PIN_CHARS)
  if (!clean) throw new Error('tether: pin text is empty')
  const existing = activePins(ledger).find((pin) => normalize(pin.text) === normalize(clean))
  if (existing) return { pin: existing, created: false }
  const pin = { id: `P${ledger.pins.length + 1}`, text: clean, source, fromPrompt, status: 'active', at: now() }
  ledger.pins.push(pin)
  return { pin, created: true }
}

export function supersedePin(ledger, id, { by = null, reason = '' } = {}) {
  const pin = ledger.pins.find((candidate) => candidate.id === id)
  if (!pin) throw new Error(`tether: no pin ${id}`)
  if (pin.status !== 'active') throw new Error(`tether: pin ${id} is already ${pin.status}`)
  pin.status = 'superseded'
  pin.supersededBy = by
  pin.supersededReason = String(reason).slice(0, 300)
  pin.supersededAt = now()
  return pin
}

export function recordPrompt(ledger, prompt) {
  if (!isUserTyped(prompt)) return null
  const entry = { n: ledger.prompts.length + 1, at: now(), text: prompt.slice(0, MAX_PROMPT_CHARS) }
  ledger.prompts.push(entry)
  const newPins = []
  for (const constraint of extractConstraints(prompt)) {
    const { pin, created } = addPin(ledger, constraint, { source: 'auto', fromPrompt: entry.n })
    if (created) newPins.push(pin)
  }
  return { entry, newPins }
}

function contentTokens(text) {
  return normalize(text).match(/[\p{L}\p{N}][\p{L}\p{N}.,%_-]*[\p{L}\p{N}%]|[\p{N}]/gu) ?? []
}

export function pinSurvives(pin, summary) {
  const haystack = normalize(summary)
  const tokens = contentTokens(pin.text)
  const numbers = tokens.filter((token) => /\d/.test(token))
  if (numbers.some((number) => !haystack.includes(number))) return false
  const words = tokens.filter((token) => !/\d/.test(token) && token.length >= 4)
  if (!words.length) return numbers.length > 0
  const present = words.filter((word) => haystack.includes(word)).length
  return present / words.length >= 0.6
}

export function promptSurvives(text, summary) {
  const haystack = normalize(summary)
  const tokens = [...new Set(contentTokens(text))]
  const numbers = tokens.filter((token) => /\d/.test(token))
  const words = tokens.filter((token) => !/\d/.test(token) && token.length >= 5)
  const numberShare = numbers.length ? numbers.filter((number) => haystack.includes(number)).length / numbers.length : 1
  const wordShare = words.length ? words.filter((word) => haystack.includes(word)).length / words.length : 1
  return numberShare >= 0.9 && wordShare >= 0.5
}

export function recordCompaction(ledger, { trigger, summary }) {
  const text = summary ?? ''
  const pins = activePins(ledger)
  const kept = []
  const dropped = []
  for (const pin of pins) (pinSurvives(pin, text) ? kept : dropped).push(pin.id)
  const droppedRequirements = (ledger.requirements ?? []).filter((requirement) => !pinSurvives(requirement, text)).map((requirement) => requirement.id)
  const droppedPrompts = ledger.prompts.filter((entry) => !promptSurvives(entry.text, text)).map((entry) => entry.n)
  const record = { at: now(), trigger: trigger ?? 'unknown', afterPrompt: ledger.prompts.length, summaryChars: text.length, measured: Boolean(text), kept, dropped, droppedRequirements, droppedPrompts }
  ledger.compactions.push(record)
  return record
}

export function lastCompaction(ledger) {
  return ledger.compactions.at(-1) ?? null
}

const TEST_COMMAND = /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|node\s+--test\b|pytest\b|python\d?(?:\.\d+)?\s+-m\s+(?:pytest|unittest)\b|jest\b|vitest\b|mocha\b|go\s+test\b|cargo\s+(?:test|nextest)\b|dotnet\s+test\b|mvn\b[^|;&]*\btest\b|gradlew?\b[^|;&]*\btest\b|phpunit\b|rspec\b|ctest\b|deno\s+test\b|make\s+(?:test|check)\b|tox\b|nox\b)|\b(?:node|python\d?|tsx|ts-node|bun)\s+\S*(?:test|spec)\S*\.(?:m?[jt]s|py)\b/i

export function isTestCommand(command) {
  return TEST_COMMAND.test(String(command ?? ''))
}

export const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

export function recordToolUse(ledger, { toolName, toolInput, failed, error }) {
  if (EDIT_TOOLS.has(toolName)) {
    const path = toolInput?.file_path ?? toolInput?.notebook_path ?? null
    ledger.tools.edits.push({ at: now(), path, failed: Boolean(failed) })
    ledger.tools.edits = ledger.tools.edits.slice(-500)
    return 'edit'
  }
  if ((toolName === 'Bash' || toolName === 'PowerShell') && isTestCommand(toolInput?.command)) {
    const exit = failed ? Number(/^Exit code (\d+)/.exec(String(error ?? ''))?.[1] ?? NaN) : 0
    ledger.tools.tests.push({ at: now(), command: String(toolInput.command).slice(0, 500), ok: !failed, exit: Number.isNaN(exit) ? null : exit })
    ledger.tools.tests = ledger.tools.tests.slice(-200)
    return 'test'
  }
  return null
}

export function recordInjection(ledger, kind, text) {
  ledger.injected ??= { card: 0, restore: 0, precompact: 0, nudge: 0, count: 0 }
  ledger.injected[kind] = (ledger.injected[kind] ?? 0) + String(text).length
  ledger.injected.count += 1
}

export function workingState(ledger) {
  const edited = [...new Set(ledger.tools.edits.filter((edit) => !edit.failed && edit.path).map((edit) => edit.path))]
  const lastTest = ledger.tools.tests.at(-1) ?? null
  return { edited, lastTest }
}

export function recordCheck(ledger, check) {
  ledger.checks.push({ at: now(), ...check })
  ledger.checks = ledger.checks.slice(-500)
}
