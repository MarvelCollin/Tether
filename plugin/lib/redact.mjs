const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|(?=\s*(?:[A-Za-z-]+: [^\n]*\r?\n\s*)*[A-Za-z0-9+/=]{40})[\s\S]*$)/g,
  /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[A-Za-z0-9/_-]+/g,
  /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /\bwhsec_[A-Za-z0-9]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bglpat-[A-Za-z0-9_-]{20,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bhf_[A-Za-z0-9]{30,}/g,
  /\bdop_v1_[a-f0-9]{40,}/g,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g,
  /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g
]
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):([^\s@/]+)@/gi
const AUTH_HEADER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi
const CURL_USER = /(\s(?:-u|--user)\s+[^\s:]+:)(\S+)/g
const MYSQL_PASSWORD = /(\bmysql(?:dump|admin)?\b[^\n]*?\s-p)(\S{4,})/g
const CLI_PASSWORD = /(\b(?:(?:docker|podman|helm|oras)\s+(?:registry\s+)?login\b[^\n]*?\s(?:-p|--password)|sshpass\s+-p|az\s+login\b[^\n]*?\s(?:-p|--password)|redis-cli\b[^\n]*?\s-a|htpasswd\s+-b\S*\s+\S+\s+\S+|sqlcmd\b[^\n]*?\s-P|aws\s+configure\s+set\s+\S*(?:secret|token|key)\S*|ConvertTo-SecureString\s+(?:-String\s+)?|net\s+use\b[^\n]*?\s\/user:\S+)[=\s]*)("[^"]+"|'[^']+'|[^\s"']+)/gi
const SECRET_KEY = '[A-Za-z_]*?(?:_key\\b|password|passwd|pwd|pass|passphrase|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|aws_secret_access_key|accountkey|account_key|sharedaccesskey)(?:_[A-Za-z]+)*'
const QUOTED_ASSIGNMENT = new RegExp(`\\b(${SECRET_KEY})\\b(\\s*[:=]\\s*)(["'])([^"'\\n]{4,})\\3`, 'gi')
const ASSIGNMENT = new RegExp(`\\b(${SECRET_KEY})\\b(\\s*[:=]\\s*)([^\\s"'\`,;}]{4,})`, 'gi')
const JSON_FIELD = new RegExp(`("${SECRET_KEY}"\\s*:\\s*")([^"]{4,})(")`, 'gi')
const FLAG = /(--(?:password|passphrase|token|secret|api-key|apikey|access-key)[ =])("[^"]+"|'[^']+'|\S+)/gi

function looksLikeSecret(value, key = '') {
  if (/^\[redacted\]$/.test(value)) return false
  if (/^\d+$/.test(value)) return false
  if (/^(?:string|number|boolean|null|undefined|true|false|object|any|none|required|optional)$/i.test(value)) return false
  if (/^(?:process\.env|os\.environ|env\.|config\.|settings\.|ENV\[)/i.test(value)) return false
  if (/^[A-Za-z_$][\w$]*(?:\.[\w$]+)*\(.*\)?$/.test(value) && /[.(]/.test(value)) return false
  if (/^[a-z][a-zA-Z]*$/.test(value) && value.length < 12 && !/pass|pwd/i.test(key)) return false
  if (/^\$\{?[A-Z_][A-Z0-9_]*\}?$/.test(value)) return false
  return true
}

export function redact(text) {
  let out = String(text ?? '')
  for (const pattern of PATTERNS) out = out.replace(pattern, '[redacted]')
  out = out.replace(URL_CREDENTIALS, '$1:[redacted]@')
  out = out.replace(AUTH_HEADER, '$1 [redacted]')
  out = out.replace(CURL_USER, '$1[redacted]')
  out = out.replace(MYSQL_PASSWORD, '$1[redacted]')
  out = out.replace(CLI_PASSWORD, '$1[redacted]')
  out = out.replace(JSON_FIELD, '$1[redacted]$3')
  out = out.replace(FLAG, '$1[redacted]')
  out = out.replace(QUOTED_ASSIGNMENT, (match, key, separator, quote, value) => (looksLikeSecret(value, key) ? `${key}${separator}${quote}[redacted]${quote}` : match))
  return out.replace(ASSIGNMENT, (match, key, separator, value) => (looksLikeSecret(value, key) ? `${key}${separator}[redacted]` : match))
}
