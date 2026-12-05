import { relative, isAbsolute } from 'node:path'
import { activePins, lastCompaction, workingState } from './ledger.mjs'
import { ledgerLabel } from './store.mjs'
import { describeProblem } from './refs.mjs'
import { requirementLines, activeRequirements } from './anchor.mjs'

export const BUDGET = { card: 1500, precompact: 5000, restore: 9000, promptCap: 3500, requirements: 1800 }

function clip(text, max) {
  const flat = String(text).replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, Math.max(0, max - 1))
  const space = cut.lastIndexOf(' ')
  return `${space > max * 0.6 ? cut.slice(0, space) : cut}…`
}

export function fullPinLines(pins, budget) {
  const kept = []
  let used = 0
  for (const pin of [...pins].reverse()) {
    const line = `- ${pin.id} (p${pin.fromPrompt ?? '?'}${pin.source === 'agent' ? ', agent' : ''}): ${pin.text}`
    if (used + line.length + 1 > budget) break
    kept.unshift(line)
    used += line.length + 1
  }
  const hidden = pins.length - kept.length
  return hidden ? [`- ${hidden} older pin${hidden === 1 ? '' : 's'} not listed for space, see tether_pin list`, ...kept] : kept
}

function displayPath(path, projectDir) {
  if (!isAbsolute(path)) return path.replace(/\\/g, '/')
  const rel = relative(projectDir, path)
  return (rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : path).replace(/\\/g, '/')
}

export function pinLines(pins, budget, recurring = {}) {
  if (!pins.length) return []
  const reserve = 80
  const perPin = Math.max(60, Math.floor((budget - reserve) / pins.length) - 16)
  const kept = []
  let used = 0
  for (const pin of [...pins].reverse()) {
    const notes = [`p${pin.fromPrompt ?? '?'}`]
    if (pin.source === 'agent') notes.push('agent')
    if (recurring[pin.id]) notes.push(`also in ${recurring[pin.id]} earlier session${recurring[pin.id] === 1 ? '' : 's'}`)
    const line = `- ${pin.id} (${notes.join(', ')}): ${clip(pin.text, perPin)}`
    if (used + line.length + 1 > budget - reserve) break
    kept.unshift(line)
    used += line.length + 1
  }
  const hidden = pins.length - kept.length
  return hidden ? [`- ${hidden} older pin${hidden === 1 ? '' : 's'} (${pins[0].id} to ${pins[hidden - 1].id}) not shown for space, see tether_pin list`, ...kept] : kept
}

const PROJECT_PIN_BUDGET = 600

function projectPinLines(projectPins, budget = PROJECT_PIN_BUDGET) {
  const kept = []
  let used = 0
  for (const pin of [...projectPins].reverse()) {
    const line = `- ${pin.id}: ${clip(pin.text, 160)}`
    if (used + line.length + 1 > budget) break
    kept.unshift(line)
    used += line.length + 1
  }
  const hidden = projectPins.length - kept.length
  return hidden ? [`- ${hidden} more permanent pin${hidden === 1 ? '' : 's'}, see tether_pin list`, ...kept] : kept
}

export function pinsSignature(ledger) {
  return activePins(ledger).map((pin) => `${pin.id}:${pin.text}`).join('\n')
}

export function pinCard(ledger, promptNumber, { recurring = {}, projectPins = [] } = {}) {
  const pins = activePins(ledger)
  if (!pins.length && !projectPins.length) return ''
  const parts = [`Tether ${ledgerLabel(ledger)}, prompt ${promptNumber}.`]
  if (projectPins.length) parts.push('Constraints the user made permanent for this project:', ...projectPinLines(projectPins))
  const footer = 'Earlier prompts verbatim: tether_recall. A constraint the user replaced: tether_pin supersede.'
  if (pins.length) {
    parts.push('Constraints the user stated in this session:')
    const room = BUDGET.card - parts.join('\n').length - footer.length - 2
    parts.push(...pinLines(pins, Math.max(200, room), recurring))
  }
  const skip = ledger.lastSkip?.prompt === promptNumber ? ledger.lastSkip : null
  if (skip) parts.push(`${skip.count} more rule-like sentence${skip.count === 1 ? '' : 's'} in this prompt were not pinned because ${skip.reason}. tether_pin add pins one; tether_pin supersede retires an old one.`)
  parts.push(footer)
  return parts.join('\n')
}

export function projectPinsBlock(projectPins) {
  if (!projectPins.length) return ''
  return ['Tether: constraints the user made permanent for this project, from earlier sessions:', ...projectPinLines(projectPins)].join('\n')
}

export function precompactInstructions(ledger) {
  const pins = activePins(ledger)
  const requirements = requirementLines(ledger, BUDGET.requirements)
  if (!pins.length && !requirements.length) return 'Keep exact numbers, names, file paths and rules that the user gave, word for word.'
  const parts = ['Carry the following into the summary word for word, each with its id, because later work depends on them. Also keep exact numbers, names and file paths that the user gave.']
  if (pins.length) parts.push('User constraints:', ...fullPinLines(pins, 3000))
  if (requirements.length) parts.push('Items the user listed:', ...requirements)
  const text = parts.join('\n')
  return text.length > BUDGET.precompact ? `${text.slice(0, BUDGET.precompact - 1)}…` : text
}

function promptBlock(entry, cap) {
  const body = entry.text.length > cap ? `${entry.text.slice(0, cap)}… [cut, full text: tether_recall numbers=[${entry.n}]]` : entry.text
  return `[prompt ${entry.n}]\n${body}`
}

function selectPrompts(prompts, budget, cap) {
  const blocks = prompts.map((entry) => ({ n: entry.n, text: promptBlock(entry, cap) }))
  const total = blocks.reduce((sum, block) => sum + block.text.length + 2, 0)
  if (total <= budget) return { shown: blocks, hidden: [] }
  const shown = []
  let used = 0
  const first = blocks[0]
  if (first && first.text.length + 2 <= budget / 2) {
    shown.push(first)
    used += first.text.length + 2
  }
  const tail = []
  for (const block of blocks.slice(shown.length).reverse()) {
    if (used + block.text.length + 2 > budget) break
    tail.unshift(block)
    used += block.text.length + 2
  }
  const visible = new Set([...shown, ...tail].map((block) => block.n))
  return { shown: [...shown, ...tail], hidden: blocks.filter((block) => !visible.has(block.n)).map((block) => block.n) }
}

function ranges(numbers) {
  const out = []
  for (const n of numbers) {
    const last = out.at(-1)
    if (last && n === last[1] + 1) last[1] = n
    else out.push([n, n])
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')
}

export function restoreMode(env = process.env) {
  const value = String(env.TETHER_RESTORE ?? '').toLowerCase()
  return value === 'full' || value === 'off' ? value : 'adaptive'
}

export function restoreBlock(ledger, { projectPins = [], mode = 'adaptive', compaction = lastCompaction(ledger) } = {}) {
  if (!ledger.prompts.length && !ledger.pins.length) return ''
  if (mode === 'adaptive' && compaction?.measured) return adaptiveRestore(ledger, compaction, projectPins)
  return fullRestore(ledger, projectPins, compaction)
}

function adaptiveRestore(ledger, compaction, projectPins) {
  const label = ledgerLabel(ledger)
  const lostPins = activePins(ledger).filter((pin) => compaction.dropped.includes(pin.id))
  const lostRequirements = activeRequirements(ledger).filter((requirement) => (compaction.droppedRequirements ?? []).includes(requirement.id))
  const lostPrompts = ledger.prompts.filter((entry) => (compaction.droppedPrompts ?? []).includes(entry.n))
  const counts = `${compaction.kept.length + compaction.dropped.length} constraints, ${activeRequirements(ledger).length} listed items and ${ledger.prompts.length} prompts`
  const parts = []
  if (projectPins.length) parts.push('Constraints the user made permanent for this project:', ...projectPinLines(projectPins))
  if (!lostPins.length && !lostRequirements.length && !lostPrompts.length) {
    parts.unshift(`Tether ${label} checked the compaction summary against the user's ${counts}: nothing is missing. The exact wording is readable with tether_recall.`)
    return parts.join('\n')
  }
  parts.unshift(`Tether ${label} checked the compaction summary against the user's ${counts}. These were missing from the summary and are restored here in the user's words:`)
  if (lostPins.length) parts.push('Constraints:', ...fullPinLines(lostPins, 3000))
  if (lostRequirements.length) parts.push('Listed items:', ...lostRequirements.map((requirement) => `- ${requirement.id} (p${requirement.fromPrompt}): ${requirement.text}`))
  if (lostPrompts.length) {
    const used = parts.join('\n').length
    const { shown, hidden } = selectPrompts(lostPrompts, BUDGET.restore - used - 200, BUDGET.promptCap)
    if (shown.length) parts.push('Prompts the summary did not cover, verbatim:', ...shown.map((block) => block.text))
    if (hidden.length) parts.push(`Prompts ${ranges(hidden)} are readable with tether_recall.`)
  }
  const text = parts.join('\n')
  return text.length > BUDGET.restore ? `${text.slice(0, BUDGET.restore - 1)}…` : text
}

function fullRestore(ledger, projectPins, compaction) {
  const pins = activePins(ledger)
  const parts = [`Tether ledger ${ledgerLabel(ledger)}, restored after context compaction. The summary can be lossy; the user's own words below are the record.`]
  if (projectPins.length) parts.push('Constraints the user made permanent for this project:', ...projectPinLines(projectPins))
  if (pins.length) parts.push('Constraints the user stated in this session, still in force:', ...fullPinLines(pins, 3000))
  const requirements = requirementLines(ledger, BUDGET.requirements)
  if (requirements.length) parts.push('Items the user listed:', ...requirements)
  if (compaction?.measured && compaction.dropped.length) parts.push(`The compaction summary did not carry: ${compaction.dropped.join(', ')}.`)
  const { edited, lastTest } = workingState(ledger)
  if (edited.length) {
    const shown = edited.slice(-15).map((path) => displayPath(path, ledger.projectDir))
    parts.push(`Files edited in this session: ${shown.join(', ')}${edited.length > 15 ? ` and ${edited.length - 15} more` : ''}.`)
  }
  if (lastTest) parts.push(`Last test run: \`${clip(lastTest.command, 120)}\`, ${lastTest.ok ? 'passed' : `failed${lastTest.exit != null ? ` with exit code ${lastTest.exit}` : ''}`}.`)
  const used = parts.join('\n').length
  const { shown, hidden } = selectPrompts(ledger.prompts, BUDGET.restore - used - 200, BUDGET.promptCap)
  if (shown.length) parts.push('The user\'s prompts in this session, verbatim, oldest first:', ...shown.map((block) => block.text))
  if (hidden.length) parts.push(`Prompts ${ranges(hidden)} are not shown here for space and are readable with tether_recall.`)
  const text = parts.join('\n')
  return text.length > BUDGET.restore ? `${text.slice(0, BUDGET.restore - 1)}…` : text
}

export function refNudge(problems) {
  const lines = problems.slice(0, 10).map((problem) => `- ${describeProblem(problem)}`)
  const more = problems.length > 10 ? [`- and ${problems.length - 10} more`] : []
  return [
    'Tether compared the file references in your last reply with the files on disk. These did not match:',
    ...lines,
    ...more,
    'If a reference is wrong, send a short correction. If it points to a file you plan to create, or one outside this project, say so in one line.'
  ].join('\n')
}
