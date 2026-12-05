import { stripNonAuthored } from './prompts.mjs'

export const MIN_LIST_ITEMS = 3
export const MAX_REQUIREMENT_CHARS = 300
export const DEFAULT_ANCHOR_EVERY = 40
export const ANCHOR_BUDGET = { total: 4000, task: 1800, requirements: 1400 }
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|\([a-z0-9]\)|[a-z][.)])\s+(.+)$/i
const TASK_MIN_CHARS = 200

function clip(text, max) {
  const flat = String(text).replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 1))}…` : flat
}

export function extractRequirements(prompt) {
  const items = stripNonAuthored(String(prompt ?? ''))
    .split(/\r?\n/)
    .map((line) => LIST_ITEM.exec(line)?.[1]?.trim())
    .filter(Boolean)
  return items.length >= MIN_LIST_ITEMS ? items.map((item) => clip(item, MAX_REQUIREMENT_CHARS)) : []
}

export function recordRequirements(ledger, entry) {
  ledger.requirements ??= []
  const added = []
  for (const text of extractRequirements(entry.text)) {
    const requirement = { id: `R${ledger.requirements.length + 1}`, text, fromPrompt: entry.n }
    ledger.requirements.push(requirement)
    added.push(requirement)
  }
  return added
}

export function taskPrompt(ledger) {
  const withItems = (ledger.requirements ?? []).at(-1)?.fromPrompt
  const listed = withItems ? ledger.prompts.find((entry) => entry.n === withItems) : null
  if (listed) return listed
  return ledger.prompts.find((entry) => stripNonAuthored(entry.text).trim().length >= TASK_MIN_CHARS) ?? ledger.prompts[0] ?? null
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
  const requirements = ledger.requirements ?? []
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
  if (!task && !(ledger.requirements ?? []).length) return ''
  const parts = [`Tether ${label}: reminder after ${ledger.steps} tool calls in this session.`]
  const pins = pinLines(1200)
  if (pins.length) parts.push('Constraints the user stated:', ...pins)
  const requirements = requirementLines(ledger, ANCHOR_BUDGET.requirements)
  if (requirements.length) parts.push('Items the user listed:', ...requirements)
  if (task) {
    const body = task.text.length > ANCHOR_BUDGET.task ? `${task.text.slice(0, ANCHOR_BUDGET.task)}… [cut, full text: tether_recall numbers=[${task.n}]]` : task.text
    parts.push(`The user's task, prompt ${task.n}, verbatim:`, body)
  }
  const text = parts.join('\n')
  return text.length > ANCHOR_BUDGET.total ? `${text.slice(0, ANCHOR_BUDGET.total - 1)}…` : text
}
