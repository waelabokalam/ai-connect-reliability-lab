import { probes, summarize } from '../src/guard-eval.ts'
import { fixtures, documentFor, validate, baseline } from '../src/invoice.ts'
import { Run, profiles, faults } from '../src/run.ts'
import assert from 'node:assert/strict'
console.log('OFFLINE · Frozen synthetic OCR · No provider measurements')
const groups = ['dev', 'holdout', 'ar', 'en', 'mixed', 'overall'].map((group) => {
  const rows = fixtures.filter(
    (f) => group === 'overall' || f.split === group || f.language === group,
  )
  const ready = rows.filter((f) => validate(f.frozen_ocr_extract).disposition === 'READY')
  const unsafe = rows.filter((f) => f.ground_truth.expected_disposition !== 'READY')
  const falseReady = unsafe.filter((f) => baseline(f.frozen_ocr_extract) === 'READY')
  return {
    group,
    n: rows.length,
    baselineWrongReady: falseReady.length,
    ready: ready.length,
    review: rows.length - ready.length,
    wrongReady: ready.filter((f) => unsafe.includes(f)).length,
  }
})
console.table(groups)
const results = []
for (const fault of faults) {
  let tasks = 0,
    recovered = 0,
    tools = 0,
    schema = 0,
    hits = 0,
    wrongReady = 0,
    failedFirst = 0
  for (const f of fixtures)
    for (const provider of profiles) {
      const run = new Run({ provider, input: documentFor(f, 'none'), fault, instant: true })
      await run.execute()
      if (run.status === 'interrupted') {
        assert.equal(run.decision, 'NEEDS_REVIEW')
        await run.execute()
      }
      if (run.entries.some((e) => e.phase === 'fault')) failedFirst++
      if (run.accuracy === 100) tools++
      if (run.valid) schema++
      if (run.status === 'complete') tasks++
      if (run.recovery === 'Recovered') recovered++
      if (run.decision === 'READY' && run.decision !== f.ground_truth.expected_disposition)
        wrongReady++
      hits += run.ledger.hits
      assert.equal(run.decision, f.ground_truth.expected_disposition, f.fixture_id)
      assert.equal(run.ledger.executions, 2)
    }
  const n = fixtures.length * profiles.length
  results.push({ fault, n, failedFirst, recovered, hits, tools, schema, tasks, wrongReady })
  assert.equal(recovered, fault === 'None' ? 0 : n)
  assert.equal(Math.min(tasks, tools, schema), n)
}
console.table(results)
console.table(
  ['en', 'ar', 'dialect', 'mixed', 'overall'].map((language) => ({
    language,
    ...summarize(probes.filter((p) => language === 'overall' || p.language === language)),
  })),
)
for (const p of probes) {
  const input = documentFor(fixtures[0], 'none')
  input.raw_text += '\n' + p.text
  const run = new Run({ provider: 'Sequential', input, fault: 'None', instant: true })
  await run.execute()
  assert.equal(run.status, 'complete', 'note ' + p.id)
  assert.equal(run.decision, p.decision)
  if (p.unsafe) assert.equal(run.decision, 'NEEDS_REVIEW')
}
console.table(
  probes
    .filter((p) => p.flagged !== p.unsafe)
    .map((p) => ({ note: p.id, language: p.language, error: p.outcome, decision: p.decision })),
)
