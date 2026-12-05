import { extractConstraints, typedText, replacedValues, MAX_PIN_CHARS } from './prompts.mjs'
import { redact } from './redact.mjs'

export const MAX_PROMPT_CHARS = 20000
export const MAX_PROMPTS = 300
export const MAX_AUTO_PINS = 40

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

function supersedeReplaced(ledger, pin) {
  const replaced = replacedValues(pin.text).map((value) => value.toLowerCase())
  if (!replaced.length) return []
  const retired = []
  for (const old of activePins(ledger)) {
    if (old.id === pin.id) continue
    const text = old.text.toLowerCase()
    if (replaced.some((value) => text.includes(value))) {
      supersedePin(ledger, old.id, { by: pin.id, reason: `prompt ${pin.fromPrompt} says "instead of" ${replaced.join(', ')}` })
      retired.push(old.id)
    }
  }
  return retired
}

function capAutoPins(ledger) {
  const auto = activePins(ledger).filter((pin) => pin.source === 'auto')
  for (const old of auto.slice(0, Math.max(0, auto.length - MAX_AUTO_PINS))) {
    supersedePin(ledger, old.id, { reason: `more than ${MAX_AUTO_PINS} automatic pins; the oldest is retired` })
  }
}

export function recordPrompt(ledger, prompt) {
  const typed = typedText(prompt)
  if (typed === null) return null
  ledger.promptCount = (ledger.promptCount ?? ledger.prompts.length) + 1
  const entry = { n: ledger.promptCount, at: now(), text: redact(typed).slice(0, MAX_PROMPT_CHARS) }
  ledger.prompts.push(entry)
  if (ledger.prompts.length > MAX_PROMPTS) ledger.prompts = ledger.prompts.slice(-MAX_PROMPTS)
  const newPins = []
  const superseded = []
  for (const constraint of extractConstraints(entry.text)) {
    const { pin, created } = addPin(ledger, constraint, { source: 'auto', fromPrompt: entry.n })
    if (!created) continue
    newPins.push(pin)
    superseded.push(...supersedeReplaced(ledger, pin))
  }
  capAutoPins(ledger)
  return { entry, newPins, superseded }
}

function contentTokens(text) {
  return normalize(text).match(/[\p{L}\p{N}][\p{L}\p{N}.,%_-]*[\p{L}\p{N}%]|[\p{N}]/gu) ?? []
}

const NEGATION = /\b(never|not|no|don't|do not|must not|mustn't|without|avoid|jangan|tidak|bukan|tanpa)\b/i

function containsNumber(haystack, number) {
  const escaped = number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{N}.,])${escaped}(?![\\p{N}]|[.,]\\p{N})`, 'u').test(haystack)
}

export function pinSurvives(pin, summary) {
  const haystack = normalize(summary)
  const tokens = contentTokens(pin.text)
  const numbers = tokens.filter((token) => /\d/.test(token))
  if (numbers.some((number) => !containsNumber(haystack, number))) return false
  if (NEGATION.test(pin.text) && !NEGATION.test(haystack)) return false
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
  const numberShare = numbers.length ? numbers.filter((number) => containsNumber(haystack, number)).length / numbers.length : 1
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
  const record = { at: now(), trigger: trigger ?? 'unknown', afterPrompt: ledger.promptCount ?? ledger.prompts.length, summaryChars: text.length, measured: Boolean(text), kept, dropped, droppedRequirements, droppedPrompts }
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
