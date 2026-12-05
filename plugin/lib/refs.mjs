import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'

const FENCED_CODE = /```[\s\S]*?```/g
const MARKDOWN_LINK = /\[[^\]\n]*\]\(([^)\s]+)\)/g
const INLINE_CODE = /`([^`\n]+)`/g
const BARE_PATH = /(?<![\w/\\.@:-])((?:[A-Za-z]:[\\/]|\.{1,2}[\\/]|[\\/])?(?:[\w@.-]+[\\/])+[\w@.-]+\.[A-Za-z0-9]{1,8})(?::(\d+)(?:-(\d+))?)?(?![\w/\\])/g
const EXTENSIONLESS = new Set(['Makefile', 'Dockerfile', 'Procfile', 'Gemfile', 'Rakefile', 'LICENSE', 'Justfile'])
const INTENT_WORDS = /\b(create|creating|can add|could create|can create|if you want|would you like|i can|will add|would add|could add|should add|you can add|new file|add a|adding|rename|renamed|delete|deleted|remove|removed|moved|move|generate|generated later|buat|bikin|tambahkan|akan|hapus|dihapus|pindahkan)\b/i
const ABSENCE_WORDS = /(\bmissing\b|not (?:built|written|created|implemented) yet|hasn't been (?:written|created)|does ?n[o']t exist|does not exist|doesn't exist|don't exist|do not exist|not exist|no longer exists|is missing|are missing|missing file|no such file|not found|isn't there|is not there|tidak ada|belum ada|gak ada|ga ada|nggak ada)/i
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.venv', 'venv', '__pycache__', 'target', 'vendor'])
const MAX_WALK = 20000

function lineOf(text, index) {
  const start = text.lastIndexOf('\n', index) + 1
  const end = text.indexOf('\n', index)
  return text.slice(start, end === -1 ? text.length : end)
}

function parseTarget(raw) {
  let target = raw.trim().replace(/^<|>$/g, '')
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) || /^(mailto|data|javascript):/i.test(target) || target.startsWith('#')) return null
  let line = null
  let endLine = null
  const anchor = /#L(\d+)(?:-L?(\d+))?$/.exec(target)
  if (anchor) {
    line = Number(anchor[1])
    endLine = anchor[2] ? Number(anchor[2]) : null
    target = target.slice(0, anchor.index)
  } else {
    const colon = /^(.*?\.[A-Za-z0-9]{1,8}|.*?(?:^|[\\/])[A-Z][A-Za-z]+):(\d+)(?:[-:](\d+))?$/.exec(target)
    if (colon) {
      target = colon[1]
      line = Number(colon[2])
      endLine = colon[3] ? Number(colon[3]) : null
    }
  }
  target = target.split('#')[0].split('?')[0]
  try { target = decodeURIComponent(target) } catch {}
  if (!target || /[*?{}<>|"\s]/.test(target)) return null
  const name = basename(target)
  const looksLikeFile = /\.[A-Za-z0-9]{1,8}$/.test(name) || EXTENSIONLESS.has(name)
  if (!looksLikeFile) return null
  if (/^\d+(\.\d+)+$/.test(name)) return null
  if (line == null && !/[\\/]/.test(target)) return null
  if (/^\.\.[\\/]/.test(target)) return null
  return { target, line, endLine }
}

export function extractRefs(message) {
  const text = String(message ?? '').replace(FENCED_CODE, (block) => ' '.repeat(block.length))
  const refs = []
  const seen = new Set()
  const push = (raw, index, kind) => {
    const parsed = parseTarget(raw)
    if (!parsed) return
    const key = `${parsed.target}:${parsed.line ?? ''}:${parsed.endLine ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    refs.push({ raw, kind, ...parsed, context: lineOf(text, index) })
  }
  for (const match of text.matchAll(MARKDOWN_LINK)) push(match[1], match.index, 'link')
  const withoutLinks = text.replace(MARKDOWN_LINK, (whole) => ' '.repeat(whole.length))
  for (const match of withoutLinks.matchAll(INLINE_CODE)) push(match[1], match.index, 'code')
  const prose = withoutLinks.replace(INLINE_CODE, (whole) => ' '.repeat(whole.length))
  for (const match of prose.matchAll(BARE_PATH)) {
    const raw = match[2] ? `${match[1]}:${match[2]}${match[3] ? `-${match[3]}` : ''}` : match[1]
    push(raw, match.index, 'bare')
  }
  return refs
}

function toNativePath(target) {
  const msys = /^\/([a-zA-Z])\/(.*)$/.exec(target)
  if (process.platform === 'win32' && msys) return `${msys[1]}:/${msys[2]}`
  return target
}

function inside(root, candidate) {
  const rel = relative(root, candidate)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function walk(root) {
  const byName = new Map()
  const stack = [root]
  let count = 0
  while (stack.length && count < MAX_WALK) {
    const dir = stack.pop()
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(join(dir, entry.name))
        continue
      }
      count += 1
      const list = byName.get(entry.name) ?? []
      list.push(join(dir, entry.name))
      byName.set(entry.name, list)
    }
  }
  return { byName, complete: stack.length === 0 }
}

function countLines(path) {
  const text = readFileSync(path, 'utf8')
  if (!text) return 0
  const breaks = text.split('\n').length - 1
  return text.endsWith('\n') ? breaks : breaks + 1
}

function isFile(path) {
  try { return statSync(path).isFile() } catch { return false }
}

export function checkRefs(message, { projectDir, cwd = projectDir } = {}) {
  const root = resolve(projectDir)
  const bases = [...new Set([resolve(cwd), root])]
  let index = null
  const problems = []
  const checked = []
  for (const ref of extractRefs(message)) {
    if (INTENT_WORDS.test(ref.context) || ABSENCE_WORDS.test(ref.context)) continue
    const native = toNativePath(ref.target)
    let resolved = null
    if (isAbsolute(native)) {
      const absolute = resolve(native)
      if (!inside(root, absolute)) continue
      resolved = isFile(absolute) ? absolute : null
      if (!resolved) {
        problems.push({ ref: ref.raw, reason: 'missing' })
        continue
      }
    } else {
      resolved = bases.map((base) => resolve(base, native)).find((candidate) => inside(root, candidate) && isFile(candidate)) ?? null
      if (!resolved) {
        index ??= walk(root)
        const tail = native.replace(/\\/g, '/').replace(/^\.\//, '')
        const matches = (index.byName.get(basename(tail)) ?? []).filter((candidate) => candidate.replace(/\\/g, '/').endsWith(`/${tail}`) || basename(tail) === tail)
        if (matches.length === 1) resolved = matches[0]
        else if (matches.length > 1) {
          if (ref.line == null) continue
          const fits = matches.filter((candidate) => countLines(candidate) >= Math.max(ref.line, ref.endLine ?? 0))
          if (fits.length) continue
          problems.push({ ref: ref.raw, reason: 'line-out-of-range', lines: Math.max(...matches.map(countLines)) })
          continue
        } else {
          if (!index.complete) continue
          problems.push({ ref: ref.raw, reason: 'missing' })
          continue
        }
      }
    }
    checked.push(ref.raw)
    if (ref.line != null) {
      const lines = countLines(resolved)
      const last = Math.max(ref.line, ref.endLine ?? 0)
      if (ref.line < 1 || last > lines) problems.push({ ref: ref.raw, reason: 'line-out-of-range', lines })
    }
  }
  return { checked, problems }
}

export function describeProblem(problem) {
  if (problem.reason === 'missing') return `\`${problem.ref}\`: no such file in this project`
  return `\`${problem.ref}\`: the file has ${problem.lines} line${problem.lines === 1 ? '' : 's'}`
}
