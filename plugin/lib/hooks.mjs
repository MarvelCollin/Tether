import { loadLedger, saveLedger, ledgerLabel, withLock } from './store.mjs'
import { activePins, recordPrompt, recordCompaction, recordToolUse, recordCheck, recordInjection } from './ledger.mjs'
import { pinCard, pinLines, fullPinLines, pinsSignature, precompactInstructions, restoreBlock, restoreMode, refNudge, projectPinsBlock } from './render.mjs'
import { recordRequirements, countStep, markAnchored, anchorBlock } from './anchor.mjs'
import { loadProjectPins, recurrence } from './recurrence.mjs'
import { checkRefs } from './refs.mjs'
import { assessClaims } from './claims.mjs'

const MODES = new Set(['off', 'observe', 'nudge'])
const DEFAULT_CARD_EVERY = 4

function mode(name, fallback, env = process.env) {
  const value = String(env[name] ?? '').toLowerCase()
  return MODES.has(value) ? value : fallback
}

export function shouldSendCard(ledger, promptNumber, env = process.env) {
  const setting = String(env.TETHER_CARD ?? '').toLowerCase()
  if (setting === 'off') return false
  if (setting === 'always') return true
  const every = Number.parseInt(setting, 10) > 0 ? Number.parseInt(setting, 10) : DEFAULT_CARD_EVERY
  const last = ledger.lastCard
  if (!last) return true
  if (last.signature !== pinsSignature(ledger)) return true
  return promptNumber - last.prompt >= every
}

function projectDirOf(input, env = process.env) {
  return env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
}

function context(event, text) {
  return text ? { hookSpecificOutput: { hookEventName: event, additionalContext: text } } : null
}

function safeRecurrence(ledger, env) {
  try { return recurrence(ledger, env) } catch { return {} }
}

const FALLBACK_AFTER_MS = 60000
const DEFAULT_THRASH_STEPS = 8

function thrashSteps(env) {
  const parsed = Number.parseInt(String(env.TETHER_THRASH_STEPS ?? ''), 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_THRASH_STEPS
}

function unrestoredCompaction(ledger) {
  const pending = ledger.pendingRestore
  const after = Math.max(ledger.restoredThrough ?? 0, pending?.seen ?? 0)
  return ledger.compactions.length > after ? ledger.compactions.at(-1) : null
}

function deliverRestore(ledger, projectDir, env, { allowFallback }) {
  const pending = ledger.pendingRestore
  if (!pending) return ''
  const record = unrestoredCompaction(ledger)
  if (restoreMode(env) === 'off') {
    ledger.pendingRestore = null
    if (record) ledger.restoredThrough = ledger.compactions.length
    markAnchored(ledger)
    return ''
  }
  if (!record && !(allowFallback && Date.now() - Date.parse(pending.at) > FALLBACK_AFTER_MS)) return ''
  const mode = record ? restoreMode(env) : 'full'
  const previous = record ? ledger.compactions.at(-2) : ledger.compactions.at(-1)
  const here = record ? record.steps ?? 0 : ledger.steps ?? 0
  const gap = previous ? here - (previous.steps ?? 0) : Infinity
  const crowded = gap < thrashSteps(env)
  let block
  if (crowded) {
    const lost = record ? activePins(ledger).filter((pin) => record.dropped.includes(pin.id)) : []
    const note = `Tether ${ledgerLabel(ledger)}: this compaction came ${gap} tool call${gap === 1 ? '' : 's'} after the previous one, so Tether re-injects only constraints the summary lost, to leave room in context. The user's full words are readable with tether_recall; read large files in parts.`
    block = lost.length ? [note, ...fullPinLines(lost, 1500)].join('\n') : note
  } else {
    block = restoreBlock(ledger, { projectPins: loadProjectPins(projectDir, env), mode, compaction: record })
    markAnchored(ledger)
  }
  if (record) ledger.restoredThrough = ledger.compactions.length
  ledger.pendingRestore = null
  ledger.lastRestoreAt = new Date().toISOString()
  if (block) recordInjection(ledger, crowded ? 'restore-crowded' : record ? 'restore' : 'restore-fallback', block)
  return block
}

function joinBlocks(...blocks) {
  return blocks.filter(Boolean).join('\n\n')
}

export function handle(event, input, env = process.env) {
  const projectDir = projectDirOf(input, env)
  return withLock(projectDir, input.session_id, env, () => handleLocked(event, input, env, projectDir))
}

function handleLocked(event, input, env, projectDir) {
  const ledger = loadLedger(projectDir, input.session_id, env)
  let output = null

  switch (event) {
    case 'UserPromptSubmit': {
      const restore = deliverRestore(ledger, projectDir, env, { allowFallback: true })
      const recorded = recordPrompt(ledger, input.prompt)
      if (!recorded && !restore) return null
      let card = ''
      if (recorded) {
        recordRequirements(ledger, recorded.entry)
        const n = recorded.entry.n
        if (shouldSendCard(ledger, n, env) || (ledger.lastSkip?.prompt === n && String(env.TETHER_CARD ?? '').toLowerCase() !== 'off')) {
          card = pinCard(ledger, n, { recurring: safeRecurrence(ledger, env), projectPins: loadProjectPins(projectDir, env) })
          if (card) {
            ledger.lastCard = { prompt: n, signature: pinsSignature(ledger) }
            recordInjection(ledger, 'card', card)
          }
        }
      }
      output = context(event, joinBlocks(restore, card))
      break
    }
    case 'PreCompact': {
      if (String(env.TETHER_PRECOMPACT ?? '').toLowerCase() === 'off') return null
      const instructions = precompactInstructions(ledger)
      recordInjection(ledger, 'precompact', instructions)
      saveLedger(ledger, env)
      return { stdout: instructions }
    }
    case 'PostCompact': {
      recordCompaction(ledger, { trigger: input.trigger, summary: input.compact_summary })
      break
    }
    case 'SessionStart': {
      if (input.source === 'compact') {
        ledger.pendingRestore = { at: new Date().toISOString(), seen: ledger.compactions.length }
        const restore = deliverRestore(ledger, projectDir, env, { allowFallback: false })
        output = context(event, restore)
        break
      }
      if (input.source === 'startup' || input.source === 'clear') {
        const block = projectPinsBlock(loadProjectPins(projectDir, env))
        if (!block) return null
        output = context(event, block)
        recordInjection(ledger, 'project', block)
        break
      }
      return null
    }
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      recordToolUse(ledger, {
        toolName: input.tool_name,
        toolInput: input.tool_input,
        failed: event === 'PostToolUseFailure',
        error: input.error
      })
      if (input.agent_id) break
      const restore = deliverRestore(ledger, projectDir, env, { allowFallback: true })
      let anchor = ''
      if (!restore && countStep(ledger, env)) {
        anchor = anchorBlock(ledger, { pinLines: (budget) => pinLines(activePins(ledger), budget), label: ledgerLabel(ledger) })
        markAnchored(ledger)
        if (anchor) recordInjection(ledger, 'anchor', anchor)
      } else if (restore) {
        ledger.steps = (ledger.steps ?? 0) + 1
      }
      output = context(event, joinBlocks(restore, anchor))
      break
    }
    case 'Stop': {
      const message = input.last_assistant_message ?? ''
      const refMode = mode('TETHER_REFS', 'observe', env)
      const claimMode = mode('TETHER_CLAIMS', 'observe', env)
      if (refMode !== 'off') {
        const { checked, problems } = checkRefs(message, { projectDir, cwd: input.cwd || projectDir })
        if (checked.length || problems.length) recordCheck(ledger, { kind: 'refs', mode: refMode, checked: checked.length, problems, continued: Boolean(input.stop_hook_active) })
        if (problems.length && refMode === 'nudge' && !input.stop_hook_active) {
          const nudge = refNudge(problems)
          output = context(event, nudge)
          recordInjection(ledger, 'nudge', nudge)
        }
      }
      if (claimMode !== 'off') {
        const claim = assessClaims(message, ledger.tools)
        if (claim) recordCheck(ledger, { kind: 'claim', mode: claimMode, ...claim })
      }
      break
    }
    default:
      return null
  }
  saveLedger(ledger, env)
  return output
}
