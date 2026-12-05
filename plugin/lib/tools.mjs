import { activeSessionId, loadLedger, saveLedger, ledgerLabel, projectDirOf } from './store.mjs'
import { activePins, addPin, supersedePin } from './ledger.mjs'
import { readdirSync } from 'node:fs'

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
    description: 'List, add or supersede the user constraints Tether keeps in force for this session. Add a constraint the user stated that is missing from the list; supersede one the user has replaced or withdrawn.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add', 'supersede'] },
        text: { type: 'string', description: 'For add: the constraint, quoted or closely paraphrased from the user.' },
        fromPrompt: { type: 'integer', minimum: 1, description: 'For add: the prompt number the constraint came from.' },
        id: { type: 'string', description: 'For supersede: the pin id, such as P3.' },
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
    return active
  }
  const wanted = String(label).replace(/[^A-Za-z0-9_-]/g, '')
  let names = []
  try { names = readdirSync(projectDirOf(projectDir, env)) } catch {}
  const match = names.filter((name) => name.endsWith('.json') && name !== 'active.json' && name.startsWith(wanted))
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
  return [header, ...shown.map((entry) => `[prompt ${entry.n}, ${entry.at}]\n${entry.text}`)].join('\n\n')
}

function listPins(ledger) {
  if (!ledger.pins.length) return `Ledger ${ledgerLabel(ledger)} has no pins.`
  return ledger.pins
    .map((pin) => `${pin.id} [${pin.status}${pin.status === 'superseded' && pin.supersededBy ? ` by ${pin.supersededBy}` : ''}] (prompt ${pin.fromPrompt ?? '?'}, ${pin.source}): ${pin.text}`)
    .join('\n')
}

export function callTool(name, args = {}, { projectDir, env = process.env } = {}) {
  const sessionId = resolveSession(projectDir, args.ledger, env)
  const ledger = loadLedger(projectDir, sessionId, env)
  if (name === 'tether_recall') return recall(ledger, args)
  if (name !== 'tether_pin') throw new Error(`tether: unknown tool ${name}`)
  if (args.action === 'list') return listPins(ledger)
  if (args.action === 'add') {
    const fromPrompt = Number.isInteger(args.fromPrompt) && args.fromPrompt <= ledger.prompts.length ? args.fromPrompt : null
    const { pin, created } = addPin(ledger, args.text, { source: 'agent', fromPrompt })
    if (created) saveLedger(ledger, env)
    return created ? `Added ${pin.id}: ${pin.text}` : `Already pinned as ${pin.id}.`
  }
  if (args.action === 'supersede') {
    if (!args.id) throw new Error('tether: supersede needs an id')
    supersedePin(ledger, args.id, { reason: args.reason })
    saveLedger(ledger, env)
    return `${args.id} is superseded. Active pins: ${activePins(ledger).map((pin) => pin.id).join(', ') || 'none'}.`
  }
  throw new Error(`tether: unknown action ${args.action}`)
}
