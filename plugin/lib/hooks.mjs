import { loadLedger, saveLedger } from './store.mjs'
import { recordPrompt, recordCompaction, recordToolUse, recordCheck, recordInjection } from './ledger.mjs'
import { pinCard, pinsSignature, precompactInstructions, restoreBlock, refNudge } from './render.mjs'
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

export function handle(event, input, env = process.env) {
  const projectDir = projectDirOf(input, env)
  const ledger = loadLedger(projectDir, input.session_id, env)
  let output = null

  switch (event) {
    case 'UserPromptSubmit': {
      const recorded = recordPrompt(ledger, input.prompt)
      if (!recorded) return null
      const n = recorded.entry.n
      if (shouldSendCard(ledger, n, env)) {
        const card = pinCard(ledger, n)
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
      if (input.source !== 'compact') return null
      const block = restoreBlock(ledger)
      if (!block) return null
      output = context(event, block)
      recordInjection(ledger, 'restore', block)
      break
    }
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      const kind = recordToolUse(ledger, {
        toolName: input.tool_name,
        toolInput: input.tool_input,
        failed: event === 'PostToolUseFailure',
        error: input.error
      })
      if (!kind) return null
      break
    }
    case 'Stop': {
      const message = input.last_assistant_message ?? ''
      const refMode = mode('TETHER_REFS', 'nudge', env)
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
