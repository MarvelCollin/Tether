const SYNTHETIC_WRAPPERS = /^<(task-notification|cross-session-message|scheduled-task|teammate-message|local-command-stdout|local-command-stderr|command-name|command-message|system-reminder|bash-input|bash-stdout|bash-stderr)\b/i
const SLASH_COMMAND = /^\/[a-z][\w:-]*(\s|$)/i
const PASTED_BLOCK = /<pasted_content id="[^"]*">[\s\S]*?<\/pasted_content id="[^"]*">/g
const FENCED_CODE = /```[\s\S]*?```/g
const INLINE_CODE = /`[^`\n]*`/g

const DIRECTIVE_EN = /\b(always|never|must|must not|mustn't|should not|shouldn't|do not|don't|dont|from now on|make sure|ensure|avoid|no longer|instead of|keep in mind|remember that|note that|only (?:use|edit|touch|modify|change|write|import|commit|run|call|work|create|delete)|for (?:the rest of|this whole) (?:the )?session)\b/i
const DIRECTIVE_ID = /\b(jangan|harus|wajib|selalu|tidak boleh|ga boleh|gak boleh|nggak boleh|ngga boleh|hanya (?:boleh|pakai|ubah|edit|gunakan)|cuma boleh|pastikan|mulai sekarang|hindari|ingat|catat)\b/i
const ONE_OFF = /^(?:please\s+|pls\s+|tolong\s+)?(?:just\s+)?(?:reply|respond|answer|say|print|output|show|give me|tell me|list|explain|summarize|balas|jawab|tulis|kasih|sebutkan|jelaskan)\b/i
const LEADING_NO = /^(no|tanpa)\s+\S/i
const RULE_HEADING = /\b(rules?|aturan|constraints?|requirements?|ketentuan|syarat|facts?|fakta|guidelines?)\b[^:\n]{0,60}:\s*$/i
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|\([a-z0-9]\)|[a-z][.)])\s+/i

export const MAX_PIN_CHARS = 400

export function isUserTyped(prompt) {
  if (typeof prompt !== 'string') return false
  const trimmed = prompt.trim()
  if (!trimmed) return false
  if (SYNTHETIC_WRAPPERS.test(trimmed)) return false
  if (SLASH_COMMAND.test(trimmed)) return false
  return true
}

export function stripNonAuthored(prompt) {
  return prompt.replace(PASTED_BLOCK, ' ').replace(FENCED_CODE, ' ')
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
  if (ONE_OFF.test(sentence.replace(LIST_ITEM, ''))) return false
  const prose = sentence.replace(INLINE_CODE, ' code ')
  return DIRECTIVE_EN.test(prose) || DIRECTIVE_ID.test(prose) || LEADING_NO.test(prose.replace(LIST_ITEM, ''))
}

export function extractConstraints(prompt) {
  const text = stripNonAuthored(prompt)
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
      found.push(clip(line.replace(LIST_ITEM, '')))
      continue
    }
    if (!LIST_ITEM.test(line)) underHeading = false
    for (const sentence of splitSentences(line.replace(LIST_ITEM, ''))) {
      if (isDirective(sentence)) found.push(clip(sentence))
    }
  }
  return [...new Set(found)]
}
