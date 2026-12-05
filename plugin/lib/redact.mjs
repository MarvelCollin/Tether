const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\b(Bearer)\s+[A-Za-z0-9._~+/=-]{16,}/gi
]
const ASSIGNMENT = /\b([A-Za-z_]*(?:password|passwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret)[A-Za-z_]*)(\s*[:=]\s*)(["']?)([^\s"'`,;]{6,})\3/gi

export function redact(text) {
  let out = String(text ?? '')
  for (const pattern of PATTERNS) out = out.replace(pattern, (match, prefix) => (prefix && /^bearer$/i.test(prefix) ? `${prefix} [redacted]` : '[redacted]'))
  return out.replace(ASSIGNMENT, (match, key, separator, quote) => `${key}${separator}${quote}[redacted]${quote}`)
}
