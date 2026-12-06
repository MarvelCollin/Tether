const SYNTHETIC_WRAPPERS = /^<(task-notification|cross-session-message|scheduled-task|teammate-message|local-command-stdout|local-command-stderr|command-name|command-message|system-reminder|bash-input|bash-stdout|bash-stderr)\b/i
const SLASH_COMMAND = /^\/([a-z][\w:-]*)(?:\s+([\s\S]*))?$/i
const MANAGEMENT_COMMANDS = new Set(['compact', 'clear', 'model', 'config', 'help', 'cost', 'exit', 'quit', 'resume', 'rewind', 'login', 'logout', 'status', 'doctor', 'memory', 'permissions', 'hooks', 'mcp', 'plugin', 'plugins', 'agents', 'context', 'export', 'theme', 'vim', 'fast', 'effort', 'autocompact', 'rename', 'add-dir', 'cd', 'recap', 'fork', 'branch', 'btw', 'tether:report'])
const PASTED_BLOCK = /<pasted_content id="[^"]*">[\s\S]*?<\/pasted_content id="[^"]*">/g
const FENCED_CODE = /```[\s\S]*?```/g
const INLINE_CODE = /`[^`\n]*`/g
const QUOTED_SPAN = /"[^"\n]*"|“[^”\n]*”|(?<![\p{L}])'[^'\n]{60,}'(?![\p{L}])/gu
const QUOTED_LINE = /^\s*>/
const LOG_LINE = /^\s*(?:at\s+\S+.*[:(]\d+|\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}|\[\d{2}:\d{2}|\[(?:ERROR|WARN|WARNING|INFO|DEBUG|TRACE|FATAL)\]|(?:ERROR|WARN|INFO|DEBUG|TRACE|FATAL)\b[:\]]|Traceback|File ".*", line \d+|\s*\^+\s*$|npm (?:ERR!|WARN)|(?:error|warning)\s+[A-Z]{1,5}\d{2,}|error\[E\d+\]|\S+\.\w{1,5}:\d+:\d+|\S+\(\d+,\d+\):|[\w.$]*(?:Error|Exception):|(?:hint|remote|fatal):|\d+:\d+\s+(?:error|warning)\b|Please make sure you have the correct access rights)/i

const DIRECTIVE_EN = /\b(always|never|must|must not|mustn't|should not|shouldn't|do not|don't|dont|from now on|make sure|ensure|avoid|no longer|instead of|keep in mind|remember that|stick to|stick with|only (?:use|edit|touch|modify|change|write|import|commit|run|call|work|create|delete)|only [\w/.-]+(?: [\w/.-]+){0,3} (?:may|can|should) |for (?:the rest of|this whole) (?:the )?session)\b/i
const USE_NOT = /\b(?:use|prefer|write)\b[^.!?\n]{1,60},\s*not\b|\buse\b[^.!?\n]{1,40}\bfor (?:everything|all|every)\b|^(?:please\s+)?keep\b[^.!?\n]{1,40}\b(?:under|below|within|at most|less than|fewer than)\b/i
const DIRECTIVE_ID = /\b(jangan|harus|wajib|selalu|tidak boleh|ga boleh|gak boleh|nggak boleh|ngga boleh|hanya (?:boleh|pakai|ubah|edit|gunakan)|cuma boleh|pastikan|mulai sekarang|hindari|ingat|catat)\b/i
const ONE_OFF = /^(?:please\s+|pls\s+|tolong\s+)?(?:just\s+)?(?:reply|respond|answer|say|print|output|show|give me|tell me|list|explain|summarize|balas|jawab|tulis|kasih|sebutkan|jelaskan)\b/i
const TEMPORARY = /\b(?:don't|do not|not|jangan)\b(?:[^.!?\n]|[.!?](?=\S)){0,60}\bnow\b(?!\s+(?:on|that)\b)|\b(?:not|don't|do not) (?:[^.!?\n]|[.!?](?=\S)){0,60}\byet\b|\b(this time|for now|right now|just this once|for this (?:one|run|step|turn)|today|yesterday|kali ini|untuk sekarang|sekarang ini|hari ini|tadi)\b/i
const NOT_A_RULE = /\byou must be\b|\bmust have been\b|\b(?:it|this|that|there) must be\b|\bi (?:never|always)\b|\byou (?:always|never)\b|\b(?:it|this|that) (?:never|always)\b|\bnever ?mind\b|\bno (?:worries|problem|thanks|need|idea)\b|\bignore (?:that|this|it)\b|\bdisregard\b|^(?:error|warning|exception|fatal|typeerror|referenceerror|syntaxerror)\b|\b(?:always|never)\s+(?:fails?|breaks?|crash(?:es)?|errors?|works?|happens?|returns?|times? out|hangs?)\b/i
const FIRST_PERSON = /^(?:i|i'm|i've|we're|my|our)\b/i
const ASKS_AGENT = /\b(?:want|need|would like|'d like|prefer)\s+(?:you|claude|the agent)\b|\bi want\b.{0,30}\b(?:never|always|to)\b|\bi (?:don't|do not) want\b|^(?:my|our) (?:rule|rules|preference|preferences|convention|conventions|standard)\b/i
const LEADING_NO = /^(no|tanpa)\s+\S/i
const RULE_HEADING = /\b(rules?|aturan|constraints?|requirements?|ketentuan|syarat|facts?|fakta|guidelines?)\b[^:\n]{0,60}:\s*$/i
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|\([a-z0-9]\)|[a-z][.)])\s+/i
const PROTECTED = /\u0000(\d+)\u0000/g

export const MAX_PIN_CHARS = 400

function protectQuotes(line) {
  const quotes = []
  const text = line.replace(/"[^"\n]*"|“[^”\n]*”/g, (match) => {
    quotes.push(match)
    return `\u0000${quotes.length - 1}\u0000`
  })
  return { text, restore: (value) => value.replace(PROTECTED, (match, index) => quotes[Number(index)]) }
}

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

const ABBREVIATION = /(?:\b(?:e\.g|i\.e|etc|vs|approx|no|cf|incl|misc|dll|dsb|dst|yg|tdk|spt|jl|dr|mr|mrs|ms)\.|^(?:[a-z]|\d+)\.)$/i

function splitSentences(line) {
  const parts = []
  for (const piece of line.split(/(?<=[.!?])\s+(?=\S)/)) {
    if (parts.length && ABBREVIATION.test(parts.at(-1))) parts[parts.length - 1] += ` ${piece}`
    else parts.push(piece)
  }
  return parts.map((part) => part.trim()).filter(Boolean)
}

function clip(text) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_PIN_CHARS ? `${flat.slice(0, MAX_PIN_CHARS - 1)}…` : flat
}

function isDirective(sentence) {
  if (/\?\s*$/.test(sentence)) return false
  const bare = sentence.replace(LIST_ITEM, '')
  if (ONE_OFF.test(bare) || TEMPORARY.test(bare) || NOT_A_RULE.test(bare)) return false
  if (FIRST_PERSON.test(bare) && !ASKS_AGENT.test(bare)) return false
  const prose = sentence.replace(INLINE_CODE, ' code ').replace(PROTECTED, ' quote ').replace(QUOTED_SPAN, ' quote ')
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
    const { text: guarded, restore } = protectQuotes(line.replace(LIST_ITEM, ''))
    for (const sentence of splitSentences(guarded)) {
      if (isDirective(sentence)) found.push(clip(restore(sentence)))
    }
  }
  return [...new Set(found)]
}

const STRONG_CORRECTION = /^(?:wrong|incorrect)\s*[,.!:]|^wrong (?:file|one|place|folder|directory|function|method|component|approach|branch|path|repo|table|endpoint|again)\b|^that(?:'s| is|s) (?:wrong|incorrect|not what i)\b|^(?:bukan|salah|bkn)\s+(?:woy|woi|bro|bang|dong)\b|^(?:bkn|bukan) (?:yg|yang) (?:itu|ini)\b(?!\s+(?:doang|aja|saja|sih))|^(?:please )?stop (?!working\b|there\b)\w+ing\b|^not (?:quite|that one|this one)\b|^(?:salah|bukan) (?:file|folder|fungsi|function|tempat|branch|path|endpoint|tabel|komponen)(?:nya)?\b|^maksud(?:nya|ku| saya| gw| gue)? bukan\b/i
const CORRECTION_START = /^(?:(?:no|nope|nah|stop|actually)(?:\s+(?:bro|bang|man|dude|mate|sis|kak|mas))?\s*[,.!]|actually\s+(?=use|edit|put|keep|make|do|go|switch)|stop\s+\w+ing\b|that(?:'s| is) (?:wrong|not (?:right|it|correct|what i))|not like that\b|(?:bukan|salah|ga|gak|nggak|ngga|jangan)\s+(?:gitu|begitu|itu|yang itu)\b|(?:bukan|salah)\s*[,.!])/i
const CORRECTION_ANY = /(?<!\b(?:what|which|that|whatever|everything|things) )\b(?:i (?:already )?(?:told|asked) you|i (?:already )?said\b(?! in the)|as i said\b(?! in the)|like i said\b(?! in the)|you forgot|you ignored|you (?:didn't|did not) (?:listen|follow)|you (?:changed|edited|deleted|removed|broke|reverted|overwrote|renamed|touched) (?:the wrong|my|it|that|this|the (?:file|config|test))|the wrong (?:file|folder|function|branch|component|one)|i never (?:asked|said|told)|that(?:'s| is) not what i (?:asked|said|wanted|meant)|(?:kan )?(?:udah|udh|sudah|dah) (?:saya |aku |gue |gw )?(?:bilang|dibilang)|(?:saya|aku|gue|gw) (?:udah |udh |sudah |tadi )?bilang|tadi (?:saya |aku |gue |gw )?(?:udah |sudah )?bilang|kok (?:kamu |lu |lo |km )?(?:malah|hapus|ganti|ubah|apus)|kamu lupa|lu lupa|bukan itu maksud|you misunderstood|you(?:'re| are) overcomplicating|you broke\b(?!\s+(?:nothing|no\b))|salah paham|(?:itu|ini|kamu|lu|km) keliru)/i
const WHY_DID_YOU = /\bwhy did you (?:delete|remove|change|revert|rename|break|touch|undo)\b|\bngapain (?:hapus|apus|ganti|ubah|delete)\b/i
const NOT_A_CORRECTION_CONTEXT = /^(?:if|kalau|kalo|klo|jika|whether|in case|seandainya)\b|\b(?:correctly|as i asked|as requested|sesuai permintaan)\b|\bjust curious\b|\bpenasaran\b/i
const INTERJECTION = /^(?:hmm+|hm+|eh+|loh|lho|wah|duh|ugh|oh|ah)\b\s*[,.!]*\s*/i
const ONE_SHOT_UNDO = /^(?:undo|revert|balikin|kembalikan)\b(?! all| everything| (?:button|feature|history|stack|function\w*|logic|option|shortcut)\b| (?:is|isn't|isnt|was|wasn't|not|tidak|ga|gak|nggak)\b)/i
const NOT_CORRECTION = /^(?:no|nope|nah)\s*[,.!]?\s*(?:worries|problem|thanks|thank you|need|rush|that's (?:fine|ok|okay|good|great|correct|right)|it's (?:fine|ok|okay|good|correct|right)|all good)\b/i
const APPROVAL = /\b(?:looks good|lgtm|ship it|perfect|that works|it works|works now|all good|sounds good|good job|well done|nice|mantap|sudah benar|udah bener|udah benar|sudah oke|udah oke|keep going|go ahead|carry on|whatever you think|up to you|terserah|should be fine|that's fine|it's fine|gpp|ga apa|nggak apa|gak apa|lanjut aja|lanjutin aja)\b/i
const CORRECTION_CONTENT = /\b(?:use|using|edit|put|keep|change|move|rename|call|return|import|export|add|remove|delete|drop|fix|revert|undo|restore|write|run|install|should|must|need|needs|instead|not|never|always|only|don't|do not|pakai|pake|gunakan|ubah|ganti|taruh|hapus|tambah|jangan|harus|bukan|cuma|hanya|balikin|kembalikan|maksudnya|maksudku|maksud saya|i mean|i meant|harusnya|seharusnya)\b/i
const RETRY_ONLY = /^\s*(?:just\s+)?(?:run|try|do)\s+(?:it|that|this)\s+again\b/i
const DEFERRED_EN = /\bafterwards?\b|\bafter (?:that|the tests? (?:are green|pass(?:es)?))\b|\bonce (?:everything|all (?:the )?tests?|the tests?) (?:pass(?:es)?|is green|are green)\b|(?<!\b(?:or|the|a) )\blater\b(?!\s+(?:version|versions|than|on in|in the|in this|in that|in your|release|releases|stage))|\bat the (?:very )?end\b(?!\s+of\s+(?!(?:the |this |your )?(?:whole |entire )?(?:session|task|run|work|day|job|conversation|everything|it all)\b))|\b(?:when|once) (?:you(?:'re| are)|it's|it is|that's|that is|everything is|all (?:of it )?is|the rest is) (?:done|finished|complete)\b|\bafter (?:you(?:'ve| have)? (?:finish(?:ed)?|completed?)|you(?:'re| are) done|that(?:'s| is) done|everything (?:is done|passes))\b|\bbefore you (?:finish|stop|commit|push|end|wrap up|hand (?:it )?(?:back|over))\b|\b(?:in|as) the (?:final|last) step\b|\bas a (?:final|last) step\b|\bwhen (?:all|everything) (?:passes|is green)\b|\b(?:when|once) you (?:finish|complete|wrap up)\b/i
const DEFERRED_ID = /\b(?:nanti(?:nya)?|ntar|entar)\b(?!\s+(?:error|rusak|gagal|bentrok|crash|bug|ga jalan|gak jalan|nggak jalan|lambat|berat|lupa|bingung|kena|malah))|\b(?:setelah|abis|habis) (?:itu|tu|ini|selesai|beres|semua(?:nya)?(?: (?:selesai|beres))?|test(?:nya)?(?: (?:pass|lulus|hijau|beres))?)\b|\b(?:kalau|kalo|klo|kl) (?:sudah |udah |udh |dah )?(?:semua(?:nya)? )?(?:udah |udh |sudah )?(?:selesai|beres|kelar)\b|(?:^|[,.;:]\s*)(?:paling\s+|yang\s+)?terakhir(?:nya)?\b(?!\s+kali)|\b(?:langkah|step)\s+terakhir\b|\bterakhirnya\b|\bdi akhir(?:nya)?\b(?=\s*(?:[,.;:]|$|(?:sesi|session|semua|pekerjaan|kerjaan|task|tugas)\b))|\bsebelum (?:selesai|commit|push|berhenti|beres)\b/i
const STANDING = /\b(?:always|never|every time|each time|whenever|every commit|must|from now on|for the rest of (?:the|this) session|going forward|remember(?= that\b|\s*:)|selalu|setiap|tiap kali|wajib|mulai sekarang|seterusnya|ke depannya)\b/i
const DEFER_NEGATION = /\b(?:don't|do not|dont|jangan)\b(?!\s+(?:forget|lupa))/i
const SKIP = /\b(?:skip|ignore|no need|not now|don't bother|leave it|leave the|i'll|i will|i'm going to|we'll|we will|let's|lets|myself|talk later|see you|catch you|nggak usah|gak usah|ga usah|ga perlu|gak perlu|nggak perlu|tidak perlu|biar (?:saya|aku|gw|gue)|^(?:nanti|ntar|entar) (?:aja|saja|dulu|dlu)|(?:saya|aku|gw|gue) nanti)\b/i
const DESCRIBED_LATER = /\b(?:is|are|was|were|be|been|gets?|got)\s+(?:\w+ed|run|called|done|set|used|shown)\s+(?:later|afterwards?)\b|\b(?:runs|happens|fires|executes|loads|starts|is called|gets called|dipanggil|dijalankan|berjalan|jalan)\b[^.!?]{0,30}\b(?:later|afterwards?|nanti)\b/i
const POSITION = /\b(?:put|place|move|append|insert|add it|taruh|letakkan|pindah\w*|simpan)\b[^.!?]{0,40}\b(?:at the end|di akhir)\b/i
const REQUEST_QUESTION = /^(?:can|could|would|will) you\b|^(?:please|bisa|tolong)\b/i
const FIRST_PERSON_ID = /\b(?:nanti|ntar|entar)(?:\s+\p{L}+){0,2}\s+(?:saya|aku|gue|gw)\b/iu
const REPORTED = /\b(?:i|you) (?:already )?(?:asked|told|said|mentioned|wanted)\b|\b(?:saya|aku|gue|gw) (?:sudah |udah |udh |tadi )?(?:bilang|minta|suruh)\b/i
const CLAUSE_BEFORE_DEFERRAL = /(?:,\s*(?:and|then|terus|trus|lalu|dan)?|;|\s(?:and|then|terus|trus|lalu|dan))\s+(?=(?:at the end|later|afterwards|when you|once|before you|nanti|ntar|setelah|abis|habis|di akhir|terakhir)\b)/i
const MIN_DEFERRED_CHARS = 40
const BACK_REFERENCE = /\b(?:that|this|it|those|these|itu|ini|tersebut)\b|\B(?:nya)\b/i

export const MAX_DEFERRED_CHARS = 300

function unquoted(text) {
  return text.replace(INLINE_CODE, ' code ').replace(QUOTED_SPAN, ' quote ')
}

function correctionHasContent(text) {
  const sentences = splitSentences(protectQuotes(text).text)
  return sentences.some((sentence, index) => {
    const body = index === 0 ? sentence.replace(CORRECTION_START, ' ') : sentence
    return CORRECTION_CONTENT.test(body) && !RETRY_ONLY.test(body) && !TEMPORARY.test(body) && !NOT_A_RULE.test(body) && !APPROVAL.test(body)
  })
}

export function isCorrection(prompt) {
  const text = unquoted(stripNonAuthored(String(prompt ?? ''))).replace(/\s+/g, ' ').trim().replace(INTERJECTION, '')
  if (!text || NOT_CORRECTION.test(text) || APPROVAL.test(text.slice(0, 80))) return false
  if (NOT_A_CORRECTION_CONTEXT.test(text)) return false
  if (WHY_DID_YOU.test(text)) return splitSentences(text).some((sentence) => !WHY_DID_YOU.test(sentence) && CORRECTION_CONTENT.test(sentence.replace(/\?/g, '')) && !/\?\s*$/.test(sentence)) || /\?{2,}\s*\S/.test(text)
  if (/\?\s*$/.test(text) && !CORRECTION_ANY.test(text)) return false
  if (CORRECTION_ANY.test(text) || STRONG_CORRECTION.test(text) || ONE_SHOT_UNDO.test(text)) return true
  return CORRECTION_START.test(text) && correctionHasContent(text)
}

export function correctionText(prompt) {
  return clip(stripNonAuthored(String(prompt ?? '')))
}

function isDeferredClause(sentence) {
  const bare = sentence.replace(LIST_ITEM, '')
  if (/\?\s*$/.test(sentence) && !REQUEST_QUESTION.test(bare)) return false
  if (FIRST_PERSON.test(bare) && !ASKS_AGENT.test(bare)) return false
  if (FIRST_PERSON_ID.test(bare) || REPORTED.test(bare) || NOT_A_RULE.test(bare)) return false
  if (STANDING.test(bare) || DEFER_NEGATION.test(bare) || SKIP.test(bare) || DESCRIBED_LATER.test(bare) || POSITION.test(bare)) return false
  const prose = unquoted(sentence.replace(PROTECTED, ' quote '))
  return DEFERRED_EN.test(prose) || DEFERRED_ID.test(prose)
}

function deferredPart(sentence) {
  if (isDeferredClause(sentence)) return sentence
  const match = CLAUSE_BEFORE_DEFERRAL.exec(sentence)
  if (!match) return null
  const tail = sentence.slice(match.index + match[0].length)
  return isDeferredClause(tail) ? tail : null
}

function clipDeferred(text) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_DEFERRED_CHARS ? `${flat.slice(0, MAX_DEFERRED_CHARS - 1)}…` : flat
}

export function extractDeferred(prompt) {
  const text = stripNonAuthored(String(prompt ?? '').replace(/^\/[a-z][\w:-]*\s+/i, ''))
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  const found = []
  let previousLine = ''
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]
    if (!line) continue
    const { text: guarded, restore } = protectQuotes(line.replace(LIST_ITEM, ''))
    const sentences = splitSentences(guarded)
    const lead = previousLine
    previousLine = line
    sentences.forEach((sentence, index) => {
      const part = deferredPart(sentence)
      if (!part) return
      const own = restore(part)
      if (/:\s*$/.test(own) && index === sentences.length - 1) {
        const items = []
        for (let next = at + 1; next < lines.length && LIST_ITEM.test(lines[next]); next += 1) items.push(lines[next].replace(LIST_ITEM, '').trim())
        if (items.length) {
          found.push(clipDeferred(`${own} ${items.join('; ')}`))
          return
        }
      }
      const before = index > 0 ? restore(sentences[index - 1]) : lead
      found.push(clipDeferred(own.length < MIN_DEFERRED_CHARS && BACK_REFERENCE.test(own) && before ? `${before} ${own}` : own))
    })
  }
  return [...new Set(found)]
}
