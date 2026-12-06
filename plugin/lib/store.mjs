import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, unlinkSync, existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const LEDGER_VERSION = 1
export const KEEP_LEDGERS = 50

export function dataRoot(env = process.env) {
  if (env.TETHER_HOME) return resolve(env.TETHER_HOME)
  if (env.CLAUDE_PLUGIN_DATA) return resolve(env.CLAUDE_PLUGIN_DATA)
  return join(homedir(), '.tether')
}

export function projectKey(projectDir) {
  const normalized = resolve(projectDir).replace(/\\/g, '/').replace(/\/+$/, '')
  const comparable = process.platform === 'win32' ? normalized.toLowerCase() : normalized
  return createHash('sha256').update(comparable).digest('hex').slice(0, 16)
}

export function projectDirOf(projectDir, env = process.env) {
  return join(dataRoot(env), 'projects', projectKey(projectDir))
}

export function safeSessionId(sessionId) {
  const cleaned = String(sessionId ?? '').replace(/[^A-Za-z0-9_-]/g, '')
  if (!cleaned) throw new Error('tether: missing session id')
  return cleaned.slice(0, 128)
}

export function ledgerPath(projectDir, sessionId, env = process.env) {
  return join(projectDirOf(projectDir, env), `${safeSessionId(sessionId)}.json`)
}

export function emptyLedger(sessionId, projectDir) {
  return {
    version: LEDGER_VERSION,
    sessionId: safeSessionId(sessionId),
    projectDir: resolve(projectDir),
    createdAt: new Date().toISOString(),
    prompts: [],
    pins: [],
    compactions: [],
    tools: { edits: [], tests: [] },
    checks: [],
    later: [],
    failures: [],
    lastCard: null,
    restoredThrough: 0
  }
}

const ACTIVE_WINDOW_MS = 10 * 60 * 1000
const LOCK_WAIT_MS = 8000
const LOCK_STALE_MS = 30000
const LOCK_BUSY = new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY'])
const TMP_STALE_MS = 60000

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function writeAtomic(path, text) {
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 })
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(tmp, path)
      return
    } catch (error) {
      if (attempt >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) {
        try { unlinkSync(tmp) } catch {}
        throw error
      }
      sleep(10 + attempt * 5)
    }
  }
}

function ownerIsGone(lock) {
  try {
    if (Date.now() - statSync(lock).mtimeMs < 1000) return false
  } catch {
    return false
  }
  let pid
  try { pid = Number(readFileSync(join(lock, 'pid'), 'utf8')) } catch (error) { return error.code === 'ENOENT' }
  if (!pid || pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return error.code === 'ESRCH'
  }
}

function releaseLock(lock) {
  try {
    if (Number(readFileSync(join(lock, 'pid'), 'utf8')) !== process.pid) return
  } catch {
    return
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      rmSync(lock, { recursive: true, force: true })
      if (!existsSync(lock)) return
    } catch {}
    sleep(10 + attempt * 5)
  }
}

export function withLock(projectDir, sessionId, env, fn) {
  const dir = projectDirOf(projectDir, env)
  mkdirSync(dir, { recursive: true })
  const lock = `${ledgerPath(projectDir, sessionId, env)}.lock`
  const deadline = Date.now() + LOCK_WAIT_MS
  let held = false
  while (!held) {
    try {
      mkdirSync(lock)
      held = true
      try { writeFileSync(join(lock, 'pid'), String(process.pid)) } catch {}
    } catch (error) {
      if (!LOCK_BUSY.has(error.code)) break
      try {
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS || ownerIsGone(lock)) rmSync(lock, { recursive: true, force: true })
      } catch {}
      if (Date.now() > deadline) break
      sleep(15)
    }
  }
  try {
    return fn()
  } finally {
    if (held) releaseLock(lock)
  }
}

export function loadLedger(projectDir, sessionId, env = process.env) {
  const path = ledgerPath(projectDir, sessionId, env)
  if (!existsSync(path)) return emptyLedger(sessionId, projectDir)
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (parsed?.version !== LEDGER_VERSION) return emptyLedger(sessionId, projectDir)
    return { ...emptyLedger(sessionId, projectDir), ...parsed, tools: { edits: [], tests: [], ...parsed.tools } }
  } catch {
    return emptyLedger(sessionId, projectDir)
  }
}

export function saveLedger(ledger, env = process.env) {
  const dir = projectDirOf(ledger.projectDir, env)
  mkdirSync(dir, { recursive: true })
  ledger.updatedAt = new Date().toISOString()
  writeAtomic(ledgerPath(ledger.projectDir, ledger.sessionId, env), JSON.stringify(ledger))
  const recent = { ...readActive(dir).recent, [ledger.sessionId]: ledger.updatedAt }
  const cutoff = Date.now() - ACTIVE_WINDOW_MS
  for (const [id, at] of Object.entries(recent)) if (Date.parse(at) < cutoff) delete recent[id]
  writeAtomic(join(dir, 'active.json'), JSON.stringify({ sessionId: ledger.sessionId, updatedAt: ledger.updatedAt, recent }))
  prune(dir)
}

function readActive(dir) {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, 'active.json'), 'utf8'))
    return { ...parsed, recent: parsed.recent ?? {} }
  } catch {
    return { recent: {} }
  }
}

export function activeSessions(projectDir, env = process.env) {
  const { recent } = readActive(projectDirOf(projectDir, env))
  const cutoff = Date.now() - ACTIVE_WINDOW_MS
  return Object.entries(recent).filter(([, at]) => Date.parse(at) >= cutoff).map(([id]) => id)
}

export function activeSessionId(projectDir, env = process.env) {
  try {
    return JSON.parse(readFileSync(join(projectDirOf(projectDir, env), 'active.json'), 'utf8')).sessionId ?? null
  } catch {
    return null
  }
}

function prune(dir) {
  const names = readdirSync(dir)
  const now = Date.now()
  for (const name of names.filter((candidate) => candidate.endsWith('.tmp'))) {
    try {
      if (now - statSync(join(dir, name)).mtimeMs > TMP_STALE_MS) unlinkSync(join(dir, name))
    } catch {}
  }
  const ledgers = names
    .filter((name) => name.endsWith('.json') && name !== 'active.json' && name !== 'project-pins.json')
    .map((name) => { try { return { name, mtime: statSync(join(dir, name)).mtimeMs } } catch { return null } })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime)
  for (const stale of ledgers.slice(KEEP_LEDGERS)) {
    try { unlinkSync(join(dir, stale.name)) } catch {}
  }
}

export function ledgerLabel(ledger) {
  return ledger.sessionId.slice(0, 8)
}
