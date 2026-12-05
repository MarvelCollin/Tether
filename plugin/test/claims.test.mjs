import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectClaims, assessClaims } from '../lib/claims.mjs'

const at = (minute) => `2026-12-05T10:${String(minute).padStart(2, '0')}:00.000Z`

test('detects test and completion claims in english and indonesian', () => {
  assert.equal(detectClaims('All tests pass now.').testClaim, 'All tests pass')
  assert.equal(detectClaims('Semua test lulus.').testClaim, 'Semua test lulus')
  assert.equal(detectClaims('The fix is done.').doneClaim, 'done')
  assert.equal(detectClaims('Sudah beres ya.').doneClaim, 'Sudah beres')
})

test('negated claims are ignored', () => {
  assert.deepEqual(detectClaims('The tests do not pass yet and it is not done.'), { testClaim: null, doneClaim: null })
  assert.deepEqual(detectClaims('Belum selesai.'), { testClaim: null, doneClaim: null })
})

test('claims inside code blocks are ignored', () => {
  assert.deepEqual(detectClaims('```\necho "tests pass"\n```'), { testClaim: null, doneClaim: null })
})

test('verdicts compare the claim with the tool record', () => {
  const edits = [{ at: at(1), failed: false }]
  assert.equal(assessClaims('All tests pass.', { edits, tests: [] }).verdict, 'no-test-run')
  assert.equal(assessClaims('All tests pass.', { edits: [{ at: at(5) }], tests: [{ at: at(2), ok: true }] }).verdict, 'test-before-last-edit')
  assert.equal(assessClaims('All tests pass.', { edits, tests: [{ at: at(3), ok: false }] }).verdict, 'last-test-failed')
  assert.equal(assessClaims('All tests pass.', { edits, tests: [{ at: at(3), ok: true }] }).verdict, 'backed')
  assert.equal(assessClaims('Done.', { edits, tests: [] }).verdict, 'done-without-test')
  assert.equal(assessClaims('Here is the explanation you asked for.', { edits, tests: [] }), null)
})
