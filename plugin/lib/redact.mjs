const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bglpat-[A-Za-z0-9_-]{20,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bhf_[A-Za-z0-9]{30,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g
]
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):([^\s@/]+)@/gi
const AUTH_HEADER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi
const SECRET_KEY = '[A-Za-z_]*?(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|aws_secret_access_key)(?:_[A-Za-z]+)*'
const ASSIGNMENT = new RegExp(`\\b(${SECRET_KEY})\\b(\\s*[:=]\\s*)(["']?)([^\\s"'\`,;}]{6,})\\3`, 'gi')
const JSON_FIELD = new RegExp(`("${SECRET_KEY}"\\s*:\\s*")([^"]{4,})(")`, 'gi')
const FLAG = /(--(?:password|token|secret|api-key|apikey|access-key)[ =])("[^"]+"|'[^']+'|\S+)/gi

function looksLikeValue(value) {
  if (/^\d+$/.test(value)) return false
  if (/^[a-z][a-zA-Z]*$/.test(value) && value.length < 16) return false
  if (/^(?:string|number|boolean|null|undefined|true|false|object|any)$/i.test(value)) return false
  return true
}

export function redact(text) {
  let out = String(text ?? '')
  for (const pattern of PATTERNS) out = out.replace(pattern, '[redacted]')
  out = out.replace(URL_CREDENTIALS, '$1:[redacted]@')
  out = out.replace(AUTH_HEADER, '$1 [redacted]')
  out = out.replace(JSON_FIELD, '$1[redacted]$3')
  out = out.replace(FLAG, '$1[redacted]')
  return out.replace(ASSIGNMENT, (match, key, separator, quote, value) => (looksLikeValue(value) ? `${key}${separator}${quote}[redacted]${quote}` : match))
}
