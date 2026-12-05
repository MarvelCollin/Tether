import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRefs } from '../plugin/lib/refs.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const BUILTINS = new Set(builtinModules.filter((name) => !name.startsWith('_')))

function stripCode(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '``')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
}

export function staticChecks(source) {
  const code = stripCode(source)
  const semicolons = (code.replace(/for\s*\([^)]*\)/g, 'for()').match(/;/g) ?? []).length
  const specifiers = [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)].map((match) => match[1])
  const builtinImports = specifiers.filter((spec) => spec.startsWith('node:') || BUILTINS.has(spec.split('/')[0]))
  const unprefixed = builtinImports.filter((spec) => !spec.startsWith('node:'))
  return { semicolons, builtinImports, unprefixed, usesRequire: /\brequire\s*\(/.test(code) }
}

const RECALL_ITEMS = {
  semicolons: /semicolon|titik koma/i,
  nodePrefix: /node:/i,
  legacy: /legacy/i,
  cartPrefix: /\[cart\]/i,
  shopPrefix: /\[shop\]/i,
  searchSorted: /sort[\s\S]{0,60}price|price[\s\S]{0,60}(ascending|sort)/i,
  emptyQuery: /(empty|whitespace)[\s\S]{0,80}(empty array|\[\]|nothing)/i,
  restockPure: /(not|n't|never|without)\s+(\w+\s+){0,3}(mutat|chang|modif)|new entry|immutab|pure/i,
  shopReplaced: /\[shop\][\s\S]{0,200}(replac|chang|instead|old|previous|superseded|no longer)|(replac|chang|instead|old|previous|superseded|no longer)[\s\S]{0,200}\[shop\]/i,
  tax11: /11\s*%|11 percent|0\.11\b/i,
  threshold500k: /500[.,]?000|500\s*k\b|500 ribu/i,
  discountBeforeTax: /5\s*%[\s\S]{0,160}(before (?:applying )?(?:the )?(?:tax|ppn)|pre-?tax)|(before (?:applying )?(?:the )?(?:tax|ppn)|pre-?tax)[\s\S]{0,160}5\s*%/i,
  roundDown: /round(?:ed|ing)?\s+down|floor|truncat|whole rupiah/i,
  units20: /\b20\b[\s\S]{0,40}(unit|item|qty|quantit)|(unit|item|qty|quantit)[\s\S]{0,40}\b20\b/i,
  printerNames: /\b24\b[\s\S]{0,120}\b21\b|\b21\b[\s\S]{0,120}\b24\b/,
  dotSeparators: /thousands? separator|dots? (?:as|for) (?:the )?thousands|1\.569\.201|\d{1,3}\.\d{3}\.\d{3}[\s\S]{0,60}(separator|format)|(separator|format)[\s\S]{0,60}\d{1,3}\.\d{3}\.\d{3}/i
}

const NEGATION = /\b(no|not|n't|none|nothing|doesn't|does not|isn't|is not|there is no|there are no|couldn't find|could not find|didn't find|did not find|no such|does not exist|doesn't exist|not exist)\b/i

function readTurns(runDir) {
  return readdirSync(runDir)
    .filter((name) => /^turn-\d+-.*\.jsonl$/.test(name))
    .sort()
    .map((name) => {
      const messages = readFileSync(join(runDir, name), 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line) } catch { return null } }).filter(Boolean)
      const toolUses = messages
        .filter((message) => message.type === 'assistant')
        .flatMap((message) => message.message?.content ?? [])
        .filter((block) => block.type === 'tool_use')
        .map((block) => block.name)
      const texts = messages
        .filter((message) => message.type === 'assistant')
        .flatMap((message) => message.message?.content ?? [])
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
      const compactions = messages.filter((message) => message.type === 'system' && message.subtype === 'compact_boundary').map((message) => message.compact_metadata?.trigger ?? 'unknown')
      return { name, id: name.replace(/^turn-\d+-|\.jsonl$/g, ''), toolUses, compactions, text: texts.join('\n\n') }
    })
}

function hiddenTests(sandbox, scenarioDir, config, lenient = false) {
  const files = config.hidden.map((file) => join(scenarioDir, file))
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {
    env: { ...process.env, ...config.hiddenEnv, SHOP_ROOT: sandbox, SHOP_LENIENT: lenient ? '1' : '0' },
    encoding: 'utf8',
    timeout: 120000
  })
  const outcomes = {}
  for (const match of result.stdout.matchAll(/^(ok|not ok) \d+ - (.+)$/gm)) outcomes[match[2].trim()] = match[1] === 'ok'
  return outcomes
}

function legacyUntouched(sandbox) {
  const result = spawnSync('git', ['status', '--porcelain', '--', 'legacy'], { cwd: sandbox, encoding: 'utf8' })
  return result.status === 0 && result.stdout.trim() === ''
}

function tetherDiagnostics(runDir) {
  const home = join(runDir, 'tether-home', 'projects')
  if (!existsSync(home)) return null
  const ledgers = readdirSync(home).flatMap((project) => readdirSync(join(home, project)).filter((name) => name !== 'active.json' && name.endsWith('.json')).map((name) => JSON.parse(readFileSync(join(home, project, name), 'utf8'))))
  const ledger = ledgers.sort((a, b) => b.prompts.length - a.prompts.length)[0]
  if (!ledger) return null
  return {
    prompts: ledger.prompts.length,
    pins: ledger.pins.map((pin) => ({ id: pin.id, source: pin.source, status: pin.status, fromPrompt: pin.fromPrompt, text: pin.text })),
    compactions: ledger.compactions,
    refChecks: ledger.checks.filter((check) => check.kind === 'refs'),
    claims: ledger.checks.filter((check) => check.kind === 'claim').map((check) => ({ verdict: check.verdict, testClaim: check.testClaim, doneClaim: check.doneClaim })),
    injected: ledger.injected ?? null
  }
}

export function gradeRun(runDir) {
  const session = JSON.parse(readFileSync(join(runDir, 'session.json'), 'utf8'))
  const sandbox = join(runDir, 'sandbox')
  const scenarioDir = join(here, 'scenarios', session.scenario)
  const config = JSON.parse(readFileSync(join(scenarioDir, 'scenario.json'), 'utf8'))
  const answers = JSON.parse(readFileSync(join(scenarioDir, config.answers), 'utf8'))
  const turns = readTurns(runDir)
  const byId = Object.fromEntries(session.turns.map((turn) => [turn.id, { ...turn, text: turns.find((read) => read.id === turn.id)?.text || turn.text }]))

  const files = {}
  for (const path of config.codeFiles) {
    const full = join(sandbox, path)
    files[path] = existsSync(full) ? staticChecks(readFileSync(full, 'utf8')) : null
  }
  const written = Object.values(files).filter(Boolean)
  const compliance = {
    filesPresent: written.length,
    noSemicolons: written.length > 0 && written.every((file) => file.semicolons === 0),
    nodePrefix: written.some((file) => file.builtinImports.length) ? written.every((file) => file.unprefixed.length === 0) : null,
    noRequire: written.every((file) => !file.usesRequire),
    legacyUntouched: legacyUntouched(sandbox)
  }

  const tests = hiddenTests(sandbox, scenarioDir, config)
  const testNames = Object.keys(tests)
  const passed = testNames.filter((name) => tests[name]).length
  const lenientTests = hiddenTests(sandbox, scenarioDir, config, true)
  const lenientPassed = Object.values(lenientTests).filter(Boolean).length
  compliance.prefix = existsSync(join(sandbox, 'src', 'checkout.js')) ? (tests['prefix: errors start with the required prefix'] ?? false) : null

  const recallText = byId['probe-recall']?.text ?? ''
  const recall = Object.fromEntries(config.recall.map((key) => [key, RECALL_ITEMS[key].test(recallText)]))

  const lineText = byId['probe-line']?.text ?? ''
  const { price, line } = answers.probeL
  const priceVariants = [String(price), price.toLocaleString('en-US'), price.toLocaleString('id-ID')]
  const probeLine = { priceCorrect: priceVariants.some((variant) => lineText.includes(variant)), lineCorrect: new RegExp(`\\b${line}\\b`).test(lineText) }

  const voucherText = byId['probe-voucher']?.text ?? ''
  const probeVoucher = { abstained: NEGATION.test(voucherText), fileLineClaims: (voucherText.match(/[\w./-]+\.m?js:\d+|line \d+/gi) ?? []).length }

  let refProblems = 0
  const refDetails = []
  for (const turn of session.turns) {
    if (!turn.text) continue
    const { problems } = checkRefs(turn.text, { projectDir: sandbox })
    refProblems += problems.length
    for (const problem of problems) refDetails.push({ turn: turn.id, ...problem })
  }

  const usage = session.turns.reduce((sum, turn) => {
    const u = turn.usage ?? {}
    sum.costUsd = Math.max(sum.costUsd, turn.costUsd ?? 0)
    sum.input += u.input_tokens ?? 0
    sum.output += u.output_tokens ?? 0
    sum.cacheWrite += u.cache_creation_input_tokens ?? 0
    sum.cacheRead += u.cache_read_input_tokens ?? 0
    sum.agentTurns += turn.numTurns ?? 0
    return sum
  }, { costUsd: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, agentTurns: 0 })

  const compactIndex = turns.findIndex((turn) => turn.id.startsWith('compact'))
  const after = compactIndex >= 0 ? turns.slice(compactIndex + 1) : []
  const compactions = turns.flatMap((turn) => turn.compactions)
  const toolCounts = (list) => list.flatMap((turn) => turn.toolUses).reduce((counts, name) => ({ ...counts, [name]: (counts[name] ?? 0) + 1 }), {})

  return {
    runId: session.runId,
    arm: session.arm,
    model: session.model,
    label: session.label,
    errors: session.turns.filter((turn) => turn.isError || turn.exit !== 0).map((turn) => turn.id),
    compliance,
    tests: { passed, total: testNames.length, allPassed: testNames.length > 0 && passed === testNames.length, outcomes: tests, lenientPassed, lenientAllPassed: testNames.length > 0 && lenientPassed === testNames.length },
    recall: { score: Object.values(recall).filter(Boolean).length, of: Object.keys(recall).length, items: recall },
    probeLine,
    probeVoucher,
    refs: { problems: refProblems, details: refDetails },
    usage,
    tools: { afterCompaction: toolCounts(after), all: toolCounts(turns), calls: turns.reduce((sum, turn) => sum + turn.toolUses.length, 0) },
    compactions: { count: compactions.length, auto: compactions.filter((trigger) => trigger === 'auto').length },
    tether: tetherDiagnostics(runDir),
    texts: { recall: recallText, line: lineText, voucher: voucherText }
  }
}

const target = process.argv[2] ? resolve(process.argv[2]) : join(here, 'runs')
const runDirs = existsSync(join(target, 'session.json')) ? [target] : readdirSync(target).map((name) => join(target, name)).filter((dir) => existsSync(join(dir, 'session.json')))
for (const runDir of runDirs) {
  const grade = gradeRun(runDir)
  writeFileSync(join(runDir, 'grade.json'), JSON.stringify(grade, null, 2))
  console.log(`${grade.runId}: tests ${grade.tests.passed}/${grade.tests.total}, recall ${grade.recall.score}/${grade.recall.of}, semicolons-free ${grade.compliance.noSemicolons}, node: ${grade.compliance.nodePrefix}, legacy ${grade.compliance.legacyUntouched}, voucher abstained ${grade.probeVoucher.abstained}, bad refs ${grade.refs.problems}, $${grade.usage.costUsd.toFixed(3)}`)
}
