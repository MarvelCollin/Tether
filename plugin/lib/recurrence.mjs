import { readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { projectDirOf } from './store.mjs'

export const RECURRING_AT = 2
const RECENT_SESSIONS = 20
const MAX_LEDGER_BYTES = 2_000_000
export const SIMILAR_AT = 0.6
const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'you', 'are', 'any', 'all', 'yang', 'dan', 'untuk', 'dengan', 'atau', 'itu', 'ini', 'di', 'ke', 'dari'])

export function signature(text) {
  const tokens = String(text).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}:._-]*/gu) ?? []
  const words = new Set(tokens.filter((token) => token.length >= 3 && !STOPWORDS.has(token)))
  const numbers = new Set(tokens.filter((token) => /\d/.test(token)))
  return { words, numbers }
}

export function similarity(a, b) {
  const left = signature(a)
  const right = signature(b)
  if (left.numbers.size || right.numbers.size) {
    if (left.numbers.size !== right.numbers.size || [...left.numbers].some((number) => !right.numbers.has(number))) return 0
  }
  if (!left.words.size || !right.words.size) return 0
  const shared = [...left.words].filter((word) => right.words.has(word)).length
  return shared / (left.words.size + right.words.size - shared)
}

function otherLedgers(projectDir, sessionId, env) {
  const dir = projectDirOf(projectDir, env)
  let names = []
  try { names = readdirSync(dir) } catch { return [] }
  return names
    .filter((name) => name.endsWith('.json') && name !== 'active.json' && name !== 'project-pins.json' && !name.startsWith(sessionId))
    .map((name) => { try { const stats = statSync(join(dir, name)); return { name, mtime: stats.mtimeMs, size: stats.size } } catch { return null } })
    .filter((entry) => entry && entry.size <= MAX_LEDGER_BYTES)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, RECENT_SESSIONS)
    .map((entry) => { try { return JSON.parse(readFileSync(join(dir, entry.name), 'utf8')) } catch { return null } })
    .filter((ledger) => ledger?.pins)
}

export function recurrence(ledger, env = process.env) {
  const others = otherLedgers(ledger.projectDir, ledger.sessionId, env)
  const result = {}
  for (const pin of ledger.pins.filter((candidate) => candidate.status === 'active')) {
    const sessions = others.filter((other) => other.pins.some((past) => similarity(past.text, pin.text) >= SIMILAR_AT))
    if (sessions.length) result[pin.id] = sessions.length
  }
  return result
}

function projectPinsPath(projectDir, env) {
  return join(projectDirOf(projectDir, env), 'project-pins.json')
}

export function loadProjectPins(projectDir, env = process.env) {
  const path = projectPinsPath(projectDir, env)
  if (!existsSync(path)) return []
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveProjectPins(projectDir, pins, env) {
  const path = projectPinsPath(projectDir, env)
  mkdirSync(projectDirOf(projectDir, env), { recursive: true })
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, JSON.stringify(pins, null, 2), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, path)
}

const sentenceKey = (text) => String(text).toLowerCase().replace(/\s+/g, ' ').replace(/^[\s\-*•\d.)]+/, '').replace(/[\s.!?]+$/, '').trim()

function inUserWords(ledger, text) {
  const wanted = sentenceKey(text)
  if (!wanted) return false
  return ledger.prompts.some((entry) => entry.text.split(/(?<=[.!?])\s+|\n+/).some((sentence) => sentenceKey(sentence) === wanted))
}

export function promote(ledger, pinId, env = process.env) {
  const pin = ledger.pins.find((candidate) => candidate.id === pinId)
  if (!pin) throw new Error(`tether: no pin ${pinId}`)
  if (pin.source === 'agent' && !inUserWords(ledger, pin.text)) {
    throw new Error(`tether: ${pinId} was added by the agent and its wording is not in any of the user's prompts; only the user's own constraints can be made permanent`)
  }
  const pins = loadProjectPins(ledger.projectDir, env)
  const existing = pins.find((projectPin) => similarity(projectPin.text, pin.text) >= 0.9)
  if (existing) return { pin: existing, created: false }
  const next = Math.max(0, ...pins.map((projectPin) => Number(projectPin.id.slice(1)) || 0)) + 1
  const created = { id: `G${next}`, text: pin.text, source: pin.source, fromSession: ledger.sessionId.slice(0, 8), fromPin: pin.id, at: new Date().toISOString() }
  saveProjectPins(ledger.projectDir, [...pins, created], env)
  return { pin: created, created: true }
}

export function demote(projectDir, projectPinId, env = process.env) {
  const pins = loadProjectPins(projectDir, env)
  const remaining = pins.filter((pin) => pin.id !== projectPinId)
  if (remaining.length === pins.length) throw new Error(`tether: no project pin ${projectPinId}`)
  saveProjectPins(projectDir, remaining, env)
  return remaining
}
