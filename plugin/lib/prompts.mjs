const SYNTHETIC_WRAPPERS = /^<(task-notification|cross-session-message|scheduled-task|teammate-message|local-command-stdout|local-command-stderr|command-name|command-message|system-reminder|bash-input|bash-stdout|bash-stderr)\b/i
const SLASH_COMMAND = /^\/([a-z][\w:-]*)(?:\s+([\s\S]*))?$/i
const MANAGEMENT_COMMANDS = new Set(['compact', 'clear', 'model', 'config', 'help', 'cost', 'exit', 'quit', 'resume', 'rewind', 'login', 'logout', 'status', 'doctor', 'memory', 'permissions', 'hooks', 'mcp', 'plugin', 'plugins', 'agents', 'context', 'export', 'theme', 'vim', 'fast', 'effort', 'autocompact', 'rename', 'add-dir', 'cd', 'recap', 'fork', 'branch', 'btw', 'tether:report'])
const PASTED_BLOCK = /<pasted_content id="[^"]*">[\s\S]*?<\/pasted_content id="[^"]*">/g
const FENCED_CODE = /```[\s\S]*?```/g
const INLINE_CODE = /`[^`\n]*`/g
const QUOTED_SPAN = /"[^"\n]*"|“[^”\n]*”|'[^'\n]{60,}'/g
const QUOTED_LINE = /^\s*>/
const LOG_LINE = /^\s*(?:at\s+\S+.*[:(]\d+|\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}|\[\d{2}:\d{2}|(?:ERROR|WARN|INFO|DEBUG|TRACE|FATAL)\b[:\]]|Traceback|File ".*", line \d+|\s*\^+\s*$|npm ERR!|error\[E\d+\])/

const DIRECTIVE_EN = /\b(always|never|must|must not|mustn't|should not|shouldn't|do not|don't|dont|from now on|make sure|ensure|avoid|no longer|instead of|keep in mind|remember that|stick to|stick with|only (?:use|edit|touch|modify|change|write|import|commit|run|call|work|create|delete)|only [\w/.-]+(?: [\w/.-]+){0,3} (?:may|can|should) |for (?:the rest of|this whole) (?:the )?session)\b/i
const USE_NOT = /\b(?:use|prefer|write)\b[^.!?\n]{1,60},\s*not\b|\buse\b[^.!?\n]{1,40}\bfor (?:everything|all|every)\b|\bkeep\b[^.!?\n]{1,40}\b(?:under|below|within|at most|less than|fewer than)\b/i
const DIRECTIVE_ID = /\b(jangan|harus|wajib|selalu|tidak boleh|ga boleh|gak boleh|nggak boleh|ngga boleh|hanya (?:boleh|pakai|ubah|edit|gunakan)|cuma boleh|pastikan|mulai sekarang|hindari|ingat|catat)\b/i
const ONE_OFF = /^(?:please\s+|pls\s+|tolong\s+)?(?:just\s+)?(?:reply|respond|answer|say|print|output|show|give me|tell me|list|explain|summarize|balas|jawab|tulis|kasih|sebutkan|jelaskan)\b/i
const TEMPORARY = /\b(this time|for now|right now|just this once|for this (?:one|run|step|turn)|today|yesterday|kali ini|untuk sekarang|sekarang ini|hari ini|tadi)\b/i
const NOT_A_RULE = /\byou must be\b|\bmust have been\b|\b(?:it|this|that|there) must be\b|\bi (?:never|always)\b|\byou (?:always|never)\b|\b(?:it|this|that) (?:never|always)\b|\bnever ?mind\b|\bno (?:worries|problem|thanks|need)\b|\bignore (?:that|this|it)\b|\bdisregard\b|^(?:error|warning|exception|fatal|typeerror|referenceerror|syntaxerror)\b/i
const LEADING_NO = /^(no|tanpa)\s+\S/i
const RULE_HEADING = /\b(rules?|aturan|constraints?|requirements?|ketentuan|syarat|facts?|fakta|guidelines?)\b[^:\n]{0,60}:\s*$/i
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|\([a-z0-9]\)|[a-z][.)])\s+/i

export const MAX_PIN_CHARS = 400

export function typedText(prompt) {
  if (typeof prompt !== 'string') return null
  const trimmed = prompt.trim()
  if (!trimmed || SYNTHETIC_WRAPPERS.test(trimmed)) return null
  const slash = SLASH_COMMAND.exec(trimmed)
  if (slash && !/^\/[a-z]:?\//i.test(trimmed)) {
    const [, command, args] = slash
    if (MANAGEMENT_COMMANDS.has(command.toLowerCase()) || !args?.trim()) return null
    return trimmed
  }
  return trimmed
}

export function isUserTyped(prompt) {
  return typedText(prompt) !== null
}

export function stripNonAuthored(prompt) {
  return String(prompt)
    .replace(PASTED_BLOCK, ' ')
    .replace(FENCED_CODE, ' ')
    .split(/\r?\n/)
    .filter((line) => !QUOTED_LINE.test(line) && !LOG_LINE.test(line))
    .join('\n')
}

function splitSentences(line) {
  return line
    .split(/(?<=[.!?])\s+(?=[A-Z"'(\[])/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function clip(text) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_PIN_CHARS ? `${flat.slice(0, MAX_PIN_CHARS - 1)}…` : flat
}

function isDirective(sentence) {
  if (/\?\s*$/.test(sentence)) return false
  const bare = sentence.replace(LIST_ITEM, '')
  if (ONE_OFF.test(bare) || TEMPORARY.test(bare) || NOT_A_RULE.test(bare)) return false
  const prose = sentence.replace(INLINE_CODE, ' code ').replace(QUOTED_SPAN, ' quote ')
  return DIRECTIVE_EN.test(prose) || USE_NOT.test(prose) || DIRECTIVE_ID.test(prose) || LEADING_NO.test(prose.replace(LIST_ITEM, ''))
}

export function extractConstraints(prompt) {
  const text = stripNonAuthored(String(prompt).replace(/^\/[a-z][\w:-]*\s+/i, ''))
  const found = []
  let underHeading = false
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      underHeading = false
      continue
    }
    if (RULE_HEADING.test(line)) {
      underHeading = true
      const lead = line.replace(RULE_HEADING, '').trim()
      if (lead && isDirective(lead)) found.push(clip(lead))
      continue
    }
    if (underHeading && LIST_ITEM.test(line)) {
      const item = line.replace(LIST_ITEM, '')
      if (!TEMPORARY.test(item)) found.push(clip(item))
      continue
    }
    if (!LIST_ITEM.test(line)) underHeading = false
    for (const sentence of splitSentences(line.replace(LIST_ITEM, ''))) {
      if (isDirective(sentence)) found.push(clip(sentence))
    }
  }
  return [...new Set(found)]
}
