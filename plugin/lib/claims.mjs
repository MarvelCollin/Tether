const FENCED_CODE = /```[\s\S]*?```/g
const TEST_CLAIM = /\b(all (?:the )?tests? (?:now )?pass(?:es|ed)?|tests? (?:are |all |now )*(?:pass(?:es|ed|ing)?|green)|test suite (?:passes|passed|is green)|verified|semua test (?:lulus|lolos|pass)|test(?:nya)? (?:sudah )?(?:lulus|lolos|pass)|sudah (?:dites|ditest|diuji))\b/i
const DONE_CLAIM = /\b(done|completed?|finished|fixed|implemented|works(?: now)?|is working|all set|selesai|sudah (?:jadi|beres|selesai|jalan)|berhasil|beres)\b/i
const NEGATED = /\b(not|n't|no|belum|tidak|nggak|gak|ga)\s+(?:\w+\s+){0,2}$/i

function firstUnnegated(regex, text) {
  const global = new RegExp(regex.source, 'gi')
  for (const match of text.matchAll(global)) {
    const before = text.slice(Math.max(0, match.index - 30), match.index)
    if (!NEGATED.test(before)) return match[0]
  }
  return null
}

export function detectClaims(message) {
  const text = String(message ?? '').replace(FENCED_CODE, ' ')
  return { testClaim: firstUnnegated(TEST_CLAIM, text), doneClaim: firstUnnegated(DONE_CLAIM, text) }
}

export function assessClaims(message, tools) {
  const claims = detectClaims(message)
  if (!claims.testClaim && !claims.doneClaim) return null
  const lastEdit = tools.edits.filter((edit) => !edit.failed).at(-1)?.at ?? null
  const lastTest = tools.tests.at(-1) ?? null
  const testAfterEdit = Boolean(lastTest && (!lastEdit || lastTest.at >= lastEdit))
  let verdict = 'backed'
  if (claims.testClaim && !lastTest) verdict = 'no-test-run'
  else if (claims.testClaim && !testAfterEdit) verdict = 'test-before-last-edit'
  else if (claims.testClaim && lastTest && !lastTest.ok) verdict = 'last-test-failed'
  else if (!claims.testClaim && claims.doneClaim && lastEdit && !testAfterEdit) verdict = 'done-without-test'
  return { ...claims, verdict, lastEdit, lastTest: lastTest ? { at: lastTest.at, ok: lastTest.ok, command: lastTest.command } : null }
}
