import { extractConstraints, extractDeferred, typedText, isCorrection, correctionText, MAX_PIN_CHARS } from './prompts.mjs'
import { redact } from './redact.mjs'
import { activeRequirements } from './anchor.mjs'
import { recordLater, expireLater, openLater, openFailures } from './details.mjs'

export const MAX_PROMPT_CHARS = 20000
export const MAX_PROMPTS = 300
export const MAX_AUTO_PINS = 60
export const MAX_PINS_PER_PROMPT = 8

const now = () => new Date().toISOString()

function normalize(text) {
  return String(text).toLowerCase().replace(/\s+/g, ' ').trim()
}

export function activePins(ledger) {
  return ledger.pins.filter((pin) => pin.status === 'active')
}

export function addPin(ledger, text, { source, fromPrompt = null, kind = 'rule' } = {}) {
  const clean = redact(String(text ?? '')).replace(/\s+/g, ' ').trim().slice(0, MAX_PIN_CHARS)
  if (!clean) throw new Error('tether: pin text is empty')
  const existing = activePins(ledger).find((pin) => normalize(pin.text) === normalize(clean))
  if (existing) return { pin: existing, created: false }
  const pin = { id: `P${ledger.pins.length + 1}`, text: clean, source, fromPrompt, kind, status: 'active', at: now() }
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
  const typed = typedText(prompt)
  if (typed === null) return null
  ledger.promptCount = (ledger.promptCount ?? ledger.prompts.length) + 1
  const entry = { n: ledger.promptCount, at: now(), text: redact(typed.slice(0, MAX_PROMPT_CHARS + 2000)).slice(0, MAX_PROMPT_CHARS) }
  ledger.prompts.push(entry)
  if (ledger.prompts.length > MAX_PROMPTS) ledger.prompts = ledger.prompts.slice(-MAX_PROMPTS)
  const newPins = []
  expireLater(ledger)
  const newLater = recordLater(ledger, entry)
  const deferred = extractDeferred(entry.text)
  const laterTexts = deferred.map((text) => normalize(text))
  const room = MAX_AUTO_PINS - activePins(ledger).filter((pin) => pin.source === 'auto').length
  const correction = isCorrection(entry.text)
  let whole = correction ? correctionText(entry.text) : ''
  for (const text of deferred) whole = whole.replace(text, ' ').replace(/\s+/g, ' ').trim()
  if (!/\p{L}{3,}.*\p{L}{3,}/u.test(whole.replace(/^(?:no|nope|nah)\b[,.!]?/i, ''))) whole = ''
  const extracted = whole && !whole.endsWith('…') ? [whole] : extractConstraints(entry.text)
  const found = extracted.filter((text) => !laterTexts.some((later) => later.includes(normalize(text).replace(/[.!]+$/, ''))))
  if (correction && !found.length && whole) found.push(whole)
  const allowed = Math.max(0, Math.min(MAX_PINS_PER_PROMPT, room))
  for (const constraint of found.slice(0, allowed)) {
    const { pin, created } = addPin(ledger, constraint, { source: 'auto', fromPrompt: entry.n, kind: correction ? 'correction' : 'rule' })
    if (created) newPins.push(pin)
  }
  if (found.length > allowed) {
    ledger.skippedPins = (ledger.skippedPins ?? 0) + found.length - allowed
    ledger.lastSkip = { prompt: entry.n, count: found.length - allowed, reason: room <= 0 ? `the limit of ${MAX_AUTO_PINS} automatic pins is reached` : `at most ${MAX_PINS_PER_PROMPT} pins are taken from one prompt` }
  }
  return { entry, newPins, newLater }
}

function contentTokens(text) {
  return normalize(text).match(/[\p{L}\p{N}][\p{L}\p{N}.,%_-]*[\p{L}\p{N}%]|[\p{N}]/gu) ?? []
}

const NEGATION = /\b(never|not|no|don't|do not|must not|mustn't|without|avoid|jangan|tidak|bukan|tanpa)\b/i
const MAX_PROMPT_TOKENS = 400

const isNumber = (token) => /\d/.test(token)
const stem = (word) => word.slice(0, Math.max(4, word.length - 2))

function hasStem(tokens, word) {
  const root = stem(word)
  for (const token of tokens) if (token.startsWith(root)) return true
  return false
}

const NEGATION_TOKEN = /^(never|not|no|don't|dont|do|must|mustn't|without|avoid|jangan|tidak|bukan|tanpa|n't)$/
const NEGATION_WORD = /^(never|not|no|don't|dont|mustn't|without|avoid|jangan|tidak|bukan|tanpa)$/
const FILLER = new Set(['use', 'the', 'and', 'for', 'not', 'any', 'all', 'are', 'can', 'its', 'our', 'you', 'yang', 'dan', 'ini', 'itu'])

export function summaryIndex(summary) {
  if (summary && summary.sentences) return summary
  const text = String(summary ?? '')
  const pieces = text.split(/(?<=[.!?;])\s+|\n+/).filter((piece) => piece.trim())
  const sentences = pieces.map((piece) => {
    const tokens = normalize(piece).match(/[\p{L}\p{N}][\p{L}\p{N}.,%_'-]*[\p{L}\p{N}%]|[\p{L}\p{N}]/gu) ?? []
    const content = contentTokens(piece)
    return { tokens, words: content.filter((token) => !isNumber(token)), numbers: new Set(content.filter(isNumber)), negated: NEGATION.test(piece) }
  })
  const all = contentTokens(text)
  return { text: normalize(text), sentences, words: [...new Set(all.filter((token) => !isNumber(token)))], numbers: new Set(all.filter(isNumber)) }
}

function negationNear(sentence, words) {
  const { tokens } = sentence
  for (let index = 0; index < tokens.length; index += 1) {
    if (!words.some((word) => tokens[index].startsWith(stem(word)))) continue
    for (let back = Math.max(0, index - 4); back < index; back += 1) if (NEGATION_WORD.test(tokens[back])) return true
  }
  return false
}

function clauseSurvives(clause, index) {
  const tokens = contentTokens(clause)
  const numbers = tokens.filter(isNumber)
  const long = [...new Set(tokens.filter((token) => !isNumber(token) && token.length >= 4))]
  const words = long.length ? long : [...new Set(tokens.filter((token) => !isNumber(token) && token.length >= 3 && !FILLER.has(token)))]
  const negated = NEGATION.test(clause)
  if (!numbers.length && !words.length) return true
  const needed = words.length <= 5 ? 0.8 : 0.6
  return index.sentences.some((sentence) => {
    if (numbers.some((number) => !sentence.numbers.has(number))) return false
    if (negated !== sentence.negated) return false
    if (!words.length) return true
    const matched = words.filter((word) => hasStem(sentence.words, word))
    if (matched.length / words.length < needed) return false
    return !negated || negationNear(sentence, matched)
  })
}

export function pinSurvives(pin, summary) {
  const index = summaryIndex(summary)
  const text = normalize(pin.text).replace(/[.!?]+$/, '')
  if (text && index.text.includes(text)) return true
  const clauses = String(pin.text).split(/(?<=[.!?])\s+/).filter((clause) => contentTokens(clause).length)
  if (!clauses.length) return false
  return clauses.every((clause) => clauseSurvives(clause, index))
}

function share(words, index) {
  return words.length ? words.filter((word) => hasStem(index.words, word)).length / words.length : 1
}

export function failureSurvives(failure, summary) {
  const index = summaryIndex(summary)
  const command = normalize(failure.command).match(/(?<![-\w])\p{L}[\p{L}\p{N}_]{2,}/gu) ?? []
  const error = (normalize(failure.error).match(/\p{L}{5,}/gu) ?? []).slice(0, 12)
  return share([...new Set(command)], index) >= 0.7 && share([...new Set(error)], index) >= 0.5
}

export function promptSurvives(text, summary) {
  const index = summaryIndex(summary)
  const tokens = [...new Set(contentTokens(text))].slice(0, MAX_PROMPT_TOKENS)
  const numbers = tokens.filter(isNumber)
  const words = tokens.filter((token) => !isNumber(token) && token.length >= 5)
  const numberShare = numbers.length ? numbers.filter((number) => index.numbers.has(number)).length / numbers.length : 1
  const wordShare = words.length ? words.filter((word) => hasStem(index.words, word)).length / words.length : 1
  return numberShare >= 0.9 && wordShare >= 0.5
}

export function recordCompaction(ledger, { trigger, summary }) {
  const text = summary ?? ''
  const pins = activePins(ledger)
  const kept = []
  const dropped = []
  const index = summaryIndex(text)
  for (const pin of pins) (pinSurvives(pin, index) ? kept : dropped).push(pin.id)
  const droppedRequirements = activeRequirements(ledger).filter((requirement) => !pinSurvives(requirement, index)).map((requirement) => requirement.id)
  const droppedPrompts = ledger.prompts.filter((entry) => !promptSurvives(entry.text, index)).map((entry) => entry.n)
  const droppedLater = openLater(ledger).filter((item) => !pinSurvives(item, index)).map((item) => item.id)
  const droppedFailures = openFailures(ledger).filter((failure) => !failureSurvives(failure, index)).map((failure) => failure.id)
  const record = { at: now(), trigger: trigger ?? 'unknown', afterPrompt: ledger.promptCount ?? ledger.prompts.length, summaryChars: text.length, measured: Boolean(text), kept, dropped, droppedRequirements, droppedPrompts, droppedLater, droppedFailures, steps: ledger.steps ?? 0 }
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
    ledger.tools.tests.push({ at: now(), command: redact(String(toolInput.command).slice(0, 1000)).slice(0, 500), ok: !failed, exit: Number.isNaN(exit) ? null : exit })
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
