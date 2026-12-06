import { stripNonAuthored } from './prompts.mjs'
import { openLater, laterLine } from './details.mjs'

export const MIN_LIST_ITEMS = 3
export const MAX_REQUIREMENT_CHARS = 300
export const MAX_REQUIREMENTS = 60
export const DEFAULT_ANCHOR_EVERY = 40
export const ANCHOR_BUDGET = { total: 4000, task: 1800, requirements: 1400 }
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|\([a-z0-9]\)|[a-z][.)])\s+(.+)$/i
const TASK_MIN_CHARS = 200

function clip(text, max) {
  const flat = String(text).replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 1))}…` : flat
}

const normalize = (text) => String(text).toLowerCase().replace(/\s+/g, ' ').trim()

export function extractRequirements(prompt) {
  const items = []
  let block = []
  let lead = ''
  const flush = () => {
    const isChoice = (/\?\s*$/.test(lead) && /\b(which|prefer|choose|pick|or|better|think|opinion|thoughts|pilih|mana|atau|pendapat)\b/i.test(lead)) || /^(?:options|choices|alternatives|approaches|ideas|pilihan|opsi)\b[^\n]{0,40}:?\s*$/i.test(lead)
    if (block.length && !isChoice) items.push(...block)
    block = []
  }
  for (const line of stripNonAuthored(String(prompt ?? '')).split(/\r?\n/)) {
    const item = LIST_ITEM.exec(line)?.[1]?.trim()
    if (item) {
      block.push(item)
      continue
    }
    if (!line.trim()) continue
    flush()
    lead = line.trim()
  }
  flush()
  return items.length >= MIN_LIST_ITEMS ? items.map((item) => clip(item, MAX_REQUIREMENT_CHARS)) : []
}

export function activeRequirements(ledger) {
  return (ledger.requirements ?? []).filter((requirement) => requirement.status !== 'retired')
}

export function recordRequirements(ledger, entry) {
  ledger.requirements ??= []
  const added = []
  const known = new Set(activeRequirements(ledger).map((requirement) => normalize(requirement.text)))
  for (const text of extractRequirements(entry.text)) {
    if (known.has(normalize(text)) || activeRequirements(ledger).length >= MAX_REQUIREMENTS) continue
    const requirement = { id: `R${ledger.requirements.length + 1}`, text, fromPrompt: entry.n, status: 'active' }
    ledger.requirements.push(requirement)
    known.add(normalize(text))
    added.push(requirement)
  }
  return added
}

export function retireRequirement(ledger, id, reason = '') {
  const requirement = (ledger.requirements ?? []).find((candidate) => candidate.id === id)
  if (!requirement) throw new Error(`tether: no listed item ${id}`)
  if (requirement.status === 'retired') throw new Error(`tether: listed item ${id} is already retired`)
  requirement.status = 'retired'
  requirement.retiredReason = String(reason).slice(0, 300)
  return requirement
}

export function taskPrompt(ledger) {
  const substantial = ledger.prompts.filter((entry) => stripNonAuthored(entry.text).trim().length >= TASK_MIN_CHARS)
  return substantial.at(-1) ?? null
}

export function anchorEvery(env = process.env) {
  const setting = String(env.TETHER_ANCHOR ?? '').toLowerCase()
  if (setting === 'off') return 0
  const parsed = Number.parseInt(setting, 10)
  return parsed > 0 ? parsed : DEFAULT_ANCHOR_EVERY
}

export function countStep(ledger, env = process.env) {
  ledger.steps = (ledger.steps ?? 0) + 1
  const every = anchorEvery(env)
  if (!every) return false
  ledger.lastAnchorStep ??= 0
  return ledger.steps - ledger.lastAnchorStep >= every
}

export function markAnchored(ledger) {
  ledger.lastAnchorStep = ledger.steps ?? 0
}

export function requirementLines(ledger, budget) {
  const requirements = activeRequirements(ledger)
  if (!requirements.length) return []
  const lines = []
  let used = 0
  for (const requirement of requirements) {
    const line = `- ${requirement.id} (p${requirement.fromPrompt}): ${requirement.text}`
    if (used + line.length + 1 > budget) {
      lines.push(`- ${requirements.length - lines.length} more, readable with tether_recall`)
      break
    }
    lines.push(line)
    used += line.length + 1
  }
  return lines
}

export function anchorBlock(ledger, { pinLines, label }) {
  const task = taskPrompt(ledger)
  const later = openLater(ledger)
  if (!task && !activeRequirements(ledger).length) return ''
  const parts = [`Tether ${label}: reminder after ${ledger.steps} tool calls in this session.`]
  const pins = pinLines(1200)
  if (pins.length) parts.push('Constraints the user stated:', ...pins)
  const requirements = requirementLines(ledger, ANCHOR_BUDGET.requirements)
  if (requirements.length) parts.push('Items the user listed:', ...requirements)
  if (later.length) parts.push('Things the user asked to be done later, still open:', ...later.slice(-10).map(laterLine))
  if (task) {
    const body = task.text.length > ANCHOR_BUDGET.task ? `${task.text.slice(0, ANCHOR_BUDGET.task)}… [cut, full text: tether_recall numbers=[${task.n}]]` : task.text
    parts.push(`The user's latest substantial prompt, prompt ${task.n}, verbatim:`, body)
  }
  const text = parts.join('\n')
  return text.length > ANCHOR_BUDGET.total ? `${text.slice(0, ANCHOR_BUDGET.total - 1)}…` : text
}
