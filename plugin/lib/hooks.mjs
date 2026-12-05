import { loadLedger, saveLedger, ledgerLabel } from './store.mjs'
import { activePins, recordPrompt, recordCompaction, recordToolUse, recordCheck, recordInjection } from './ledger.mjs'
import { pinCard, pinLines, pinsSignature, precompactInstructions, restoreBlock, restoreMode, refNudge, projectPinsBlock } from './render.mjs'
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

export function handle(event, input, env = process.env) {
  const projectDir = projectDirOf(input, env)
  const ledger = loadLedger(projectDir, input.session_id, env)
  let output = null

  switch (event) {
    case 'UserPromptSubmit': {
      const recorded = recordPrompt(ledger, input.prompt)
      if (!recorded) return null
      recordRequirements(ledger, recorded.entry)
      const n = recorded.entry.n
      if (shouldSendCard(ledger, n, env)) {
        const card = pinCard(ledger, n, { recurring: safeRecurrence(ledger, env), projectPins: loadProjectPins(projectDir, env) })
        if (card) {
          output = context(event, card)
          ledger.lastCard = { prompt: n, signature: pinsSignature(ledger) }
          recordInjection(ledger, 'card', card)
        }
      }
      break
    }
    case 'PreCompact': {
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
        const block = restoreBlock(ledger, { projectPins: loadProjectPins(projectDir, env), mode: restoreMode(env) })
        markAnchored(ledger)
        if (block) {
          output = context(event, block)
          recordInjection(ledger, 'restore', block)
        }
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
      if (!input.agent_id && countStep(ledger, env)) {
        const block = anchorBlock(ledger, { pinLines: (budget) => pinLines(activePins(ledger), budget), label: ledgerLabel(ledger) })
        markAnchored(ledger)
        if (block) {
          output = context(event, block)
          recordInjection(ledger, 'anchor', block)
        }
      }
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
