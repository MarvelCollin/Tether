import { loadLedger, saveLedger, ledgerLabel, withLock } from './store.mjs'
import { activePins, recordPrompt, recordCompaction, recordToolUse, recordCheck, recordInjection, EDIT_TOOLS } from './ledger.mjs'
import { pinCard, pinLines, fullPinLines, pinsSignature, precompactInstructions, buildRestore, restoreMode, refNudge, projectPinsBlock, restoreNotice, countRestored, fitLines } from './render.mjs'
import { recordCommand, repeatWarning, openLater, openFailures, laterLine, failureLine, resetRepeatRuns, ageFailures, FAILURES_HEADING } from './details.mjs'
import { recordRequirements, countStep, markAnchored, anchorBlock } from './anchor.mjs'
import { loadProjectPins, recurrence } from './recurrence.mjs'
import { checkRefs } from './refs.mjs'
import { assessClaims } from './claims.mjs'

const MODES = new Set(['off', 'observe', 'nudge'])
const DEFAULT_CARD_EVERY = 4
const CROWDED_LATER = 10
const CROWDED_BUDGET = 2500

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

function context(event, text, notice = '', env = process.env) {
  const output = text ? { hookSpecificOutput: { hookEventName: event, additionalContext: text } } : {}
  if (notice && String(env.TETHER_NOTICE ?? '').toLowerCase() !== 'off') output.systemMessage = notice
  return Object.keys(output).length ? output : null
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

const NOTHING = { block: '', notice: '' }

function deliverRestore(ledger, projectDir, env, { allowFallback }) {
  const pending = ledger.pendingRestore
  if (!pending) return NOTHING
  const record = unrestoredCompaction(ledger)
  if (restoreMode(env) === 'off') {
    ledger.pendingRestore = null
    if (record) {
      ledger.restoredThrough = ledger.compactions.length
      record.restored = null
    }
    markAnchored(ledger)
    return NOTHING
  }
  if (!record && !(allowFallback && Date.now() - Date.parse(pending.at) > FALLBACK_AFTER_MS)) return NOTHING
  const mode = record ? restoreMode(env) : 'full'
  const previous = record ? ledger.compactions.at(-2) : ledger.compactions.at(-1)
  const here = record ? record.steps ?? 0 : ledger.steps ?? 0
  const gap = previous ? here - (previous.steps ?? 0) : Infinity
  const crowded = record?.trigger !== 'manual' && gap < thrashSteps(env)
  let block
  let restored = null
  if (crowded) {
    const lostFrom = (list, ids) => (record ? list.filter((item) => (ids ?? []).includes(item.id)) : list)
    const lost = lostFrom(activePins(ledger), record?.dropped)
    const lostLater = lostFrom(openLater(ledger), record?.droppedLater).slice(-CROWDED_LATER)
    const lostFailures = lostFrom(openFailures(ledger), record?.droppedFailures).slice(-5)
    const scope = record ? 'only the constraints, corrections, items for later and failing commands the summary lost' : 'the open constraints, corrections, items for later and failing commands in short form, because the summary could not be checked'
    const note = `Tether ${ledgerLabel(ledger)}: this compaction came ${gap} tool call${gap === 1 ? '' : 's'} after the previous one, so Tether re-injects ${scope}, to leave room in context. The user's full words are readable with tether_recall; read large files in parts.`
    block = fitLines([note, ...(lost.length ? fullPinLines(lost, 1500) : []), ...(lostLater.length ? ['Things the user asked to be done later, still open, in the user\'s words:', ...lostLater.map(laterLine)] : []), ...(lostFailures.length ? [FAILURES_HEADING, ...lostFailures.map(failureLine)] : [])], CROWDED_BUDGET)
    if (record) restored = countRestored(block, ledger, record)
  } else {
    const built = buildRestore(ledger, { projectPins: loadProjectPins(projectDir, env), mode, compaction: record })
    block = built.text
    restored = record && mode === 'full' ? { mode: 'full' } : built.restored
    markAnchored(ledger)
  }
  if (record) record.restored = restored
  if (record) ledger.restoredThrough = ledger.compactions.length
  ledger.pendingRestore = null
  ledger.lastRestoreAt = new Date().toISOString()
  if (block) recordInjection(ledger, crowded ? 'restore-crowded' : record ? 'restore' : 'restore-fallback', block)
  return { block, notice: record ? restoreNotice(restored) : '' }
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
      const { block: restore, notice } = deliverRestore(ledger, projectDir, env, { allowFallback: true })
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
      output = context(event, joinBlocks(restore, card), notice, env)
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
        const { block: restore, notice } = deliverRestore(ledger, projectDir, env, { allowFallback: false })
        output = context(event, restore, notice, env)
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
      if (EDIT_TOOLS.has(input.tool_name)) resetRepeatRuns(ledger)
      ageFailures(ledger)
      let warning = ''
      if (input.tool_name === 'Bash' || input.tool_name === 'PowerShell') {
        const failure = recordCommand(ledger, { command: input.tool_input?.command, failed: event === 'PostToolUseFailure', error: input.error, interrupted: input.is_interrupt })
        if (String(env.TETHER_REPEATS ?? '').toLowerCase() !== 'off') warning = repeatWarning(failure)
        if (warning) recordInjection(ledger, 'repeat', warning)
      }
      const { block: restore, notice } = deliverRestore(ledger, projectDir, env, { allowFallback: true })
      let anchor = ''
      if (!restore && countStep(ledger, env)) {
        anchor = anchorBlock(ledger, { pinLines: (budget) => pinLines(activePins(ledger), budget), label: ledgerLabel(ledger) })
        markAnchored(ledger)
        if (anchor) recordInjection(ledger, 'anchor', anchor)
      } else if (restore) {
        ledger.steps = (ledger.steps ?? 0) + 1
      }
      output = context(event, joinBlocks(restore, warning, anchor), notice, env)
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
      const laterMode = mode('TETHER_LATER', 'observe', env)
      const open = openLater(ledger)
      if (laterMode !== 'off' && open.length) {
        const reminded = new Set(ledger.laterRemindedIds ?? [])
        const remind = laterMode === 'nudge' && !input.stop_hook_active && !output && open.some((item) => !reminded.has(item.id))
        recordCheck(ledger, { kind: 'later', mode: laterMode, open: open.map((item) => item.id), reminded: remind })
        if (remind) {
          const reminder = ['Tether: before you finish, the user asked for these to be done later and they are still open:', ...open.map(laterLine), 'If one is done, mark it with tether_pin supersede. If the work is not finished yet, carry on.'].join('\n')
          ledger.laterRemindedIds = [...reminded, ...open.map((item) => item.id).filter((id) => !reminded.has(id))]
          output = context(event, reminder)
          recordInjection(ledger, 'later', reminder)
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
