import { activeSessionId, activeSessions, loadLedger, saveLedger, ledgerLabel, projectDirOf, withLock } from './store.mjs'
import { activePins, addPin, supersedePin } from './ledger.mjs'
import { loadProjectPins, promote, demote } from './recurrence.mjs'
import { retireRequirement } from './anchor.mjs'
import { finishLater, failureLine } from './details.mjs'
import { readdirSync } from 'node:fs'

const MAX_RECALL_CHARS = 20000

const LEDGER_ARG = {
  type: 'string',
  description: 'Ledger id shown in Tether context blocks (first 8 characters of the session id). Omit to use the most recently active session in this project.'
}

export const TOOLS = [
  {
    name: 'tether_recall',
    description: 'Read the user\'s earlier prompts in this session word for word. Use it instead of reconstructing what the user said from memory, especially after context compaction.',
    inputSchema: {
      type: 'object',
      properties: {
        numbers: { type: 'array', items: { type: 'integer', minimum: 1 }, description: 'Prompt numbers to return.' },
        query: { type: 'string', description: 'Words to search for. Returns prompts containing all of them, case-insensitive.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Most prompts to return. Default 10.' },
        ledger: LEDGER_ARG
      },
      additionalProperties: false
    }
  },
  {
    name: 'tether_pin',
    description: 'List, add or supersede the user constraints, corrections and items for later that Tether keeps in force for this session. Mark an item for later (L id) done with supersede once it is done. Add a constraint the user stated that is missing from the list; supersede one the user has replaced or withdrawn. Promote a pin to every future session of this project, or demote a permanent one, only when the user asks for it.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'supersede', 'promote', 'demote'] },
        text: { type: 'string', description: 'For add: the constraint, quoted or closely paraphrased from the user.' },
        fromPrompt: { type: 'integer', minimum: 1, description: 'For add: the prompt number the constraint came from.' },
        id: { type: 'string', description: 'For supersede: a pin id such as P3, a listed item id such as R2, or an item for later such as L1 once it is done. For promote: a session pin id. For demote: a permanent pin id such as G1.' },
        reason: { type: 'string', description: 'For supersede: what the user said that replaced it.' },
        ledger: LEDGER_ARG
      },
      required: ['action'],
      additionalProperties: false
    }
  }
]

function resolveSession(projectDir, label, env) {
  if (!label) {
    const active = activeSessionId(projectDir, env)
    if (!active) throw new Error('tether: no session has been recorded in this project yet')
    const concurrent = activeSessions(projectDir, env)
    if (concurrent.length > 1) throw new Error(`tether: ${concurrent.length} sessions are active in this project; pass ledger with the id shown in your Tether context (one of ${concurrent.map((id) => id.slice(0, 8)).join(', ')})`)
    return active
  }
  const wanted = String(label).replace(/[^A-Za-z0-9_-]/g, '')
  let names = []
  try { names = readdirSync(projectDirOf(projectDir, env)) } catch {}
  const match = names.filter((name) => name.endsWith('.json') && name !== 'active.json' && name !== 'project-pins.json' && name.startsWith(wanted))
  if (match.length !== 1) throw new Error(`tether: ledger "${label}" ${match.length ? 'is ambiguous' : 'not found'}`)
  return match[0].slice(0, -'.json'.length)
}

function recall(ledger, { numbers, query, limit = 10 }) {
  let prompts = ledger.prompts
  if (numbers?.length) {
    const wanted = new Set(numbers)
    prompts = prompts.filter((entry) => wanted.has(entry.n))
  }
  if (query) {
    const terms = String(query).toLowerCase().split(/\s+/).filter(Boolean)
    prompts = prompts.filter((entry) => terms.every((term) => entry.text.toLowerCase().includes(term)))
  }
  const shown = prompts.slice(-Math.min(Math.max(limit, 1), 50))
  if (!shown.length) return `Ledger ${ledgerLabel(ledger)} has ${ledger.prompts.length} prompts; none matched.`
  const header = `Ledger ${ledgerLabel(ledger)}: ${shown.length} of ${ledger.prompts.length} prompts, verbatim.`
  const body = [header, ...shown.map((entry) => `[prompt ${entry.n}, ${entry.at}]\n${entry.text}`)].join('\n\n')
  return body.length > MAX_RECALL_CHARS ? `${body.slice(0, MAX_RECALL_CHARS)}\n… [cut at ${MAX_RECALL_CHARS} characters; ask for fewer prompts with numbers or query]` : body
}

function listPins(ledger, env) {
  const permanent = loadProjectPins(ledger.projectDir, env).map((pin) => `${pin.id} [permanent]: ${pin.text}`)
  const session = ledger.pins.map((pin) => `${pin.id} [${pin.status}${pin.status === 'superseded' && pin.supersededBy ? ` by ${pin.supersededBy}` : ''}] (prompt ${pin.fromPrompt ?? '?'}, ${pin.source}): ${pin.text}`)
  const later = (ledger.later ?? []).map((item) => `${item.id} [${item.status === 'open' ? 'open, for later' : item.status}] (prompt ${item.fromPrompt}): ${item.text}`)
  const failures = (ledger.failures ?? []).filter((failure) => failure.status === 'open').map((failure) => failureLine(failure).slice(2))
  const failureHeading = 'Shell commands that failed and have not passed since (tool output):'
  if (!permanent.length && !session.length && !later.length && !failures.length) return `Ledger ${ledgerLabel(ledger)} has no pins.`
  return [...permanent, ...session, ...later, ...(failures.length ? [failureHeading, ...failures] : [])].join('\n')
}

export function callTool(name, args = {}, { projectDir, env = process.env } = {}) {
  const sessionId = resolveSession(projectDir, args.ledger, env)
  return withLock(projectDir, sessionId, env, () => callToolLocked(name, args, { projectDir, env, sessionId }))
}

function callToolLocked(name, args, { projectDir, env, sessionId }) {
  const ledger = loadLedger(projectDir, sessionId, env)
  if (name === 'tether_recall') return recall(ledger, args)
  if (name !== 'tether_pin') throw new Error(`tether: unknown tool ${name}`)
  if (args.action === 'list') return listPins(ledger, env)
  if (args.action === 'promote') {
    if (!args.id) throw new Error('tether: promote needs a pin id such as P3')
    const { pin, created } = promote(ledger, args.id, env)
    return created ? `${args.id} is now permanent for this project as ${pin.id}: ${pin.text}` : `Already permanent as ${pin.id}.`
  }
  if (args.action === 'demote') {
    if (!args.id) throw new Error('tether: demote needs a permanent pin id such as G1')
    const remaining = demote(ledger.projectDir, args.id, env)
    return `${args.id} is no longer permanent. Permanent pins left: ${remaining.map((pin) => pin.id).join(', ') || 'none'}.`
  }
  if (args.action === 'add') {
    const fromPrompt = Number.isInteger(args.fromPrompt) && args.fromPrompt <= (ledger.promptCount ?? ledger.prompts.length) ? args.fromPrompt : null
    const { pin, created } = addPin(ledger, args.text, { source: 'agent', fromPrompt })
    if (created) saveLedger(ledger, env)
    return created ? `Added ${pin.id}: ${pin.text}` : `Already pinned as ${pin.id}.`
  }
  if (args.action === 'supersede') {
    if (!args.id) throw new Error('tether: supersede needs an id')
    args.id = String(args.id).trim().toUpperCase()
    if (/^L\d+$/.test(args.id)) {
      finishLater(ledger, args.id, args.reason)
      saveLedger(ledger, env)
      return `Item for later ${args.id} is done.`
    }
    if (/^R\d+$/.test(args.id)) {
      retireRequirement(ledger, args.id, args.reason)
      saveLedger(ledger, env)
      return `Listed item ${args.id} is retired.`
    }
    supersedePin(ledger, args.id, { reason: args.reason })
    saveLedger(ledger, env)
    return `${args.id} is superseded. Active pins: ${activePins(ledger).map((pin) => pin.id).join(', ') || 'none'}.`
  }
  throw new Error(`tether: unknown action ${args.action}`)
}
