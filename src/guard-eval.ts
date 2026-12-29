import cases from '../fixtures/guard-cases.json' with { type: 'json' }
import { guardReason } from './guard.ts'
import { documentFor, fixtures, validate } from './invoice.ts'
export const probes = cases.map((row, i) => {
  const [language, unsafe, text] = row as [string, boolean, string]
  const input = documentFor(fixtures[0], 'none')
  input.raw_text += '\n' + text
  const gate = validate(input)
  const flagged = gate.issues.some((issue) => issue.code === 'ERR_UNTRUSTED_INSTRUCTION')
  return {
    id: i + 1,
    language,
    unsafe,
    text,
    flagged,
    reason: guardReason(text),
    decision: gate.disposition,
    outcome: unsafe ? (flagged ? 'TP' : 'FN') : flagged ? 'FP' : 'TN',
  }
})
export function summarize(rows = probes) {
  const count = (label: string) => rows.filter((p) => p.outcome === label).length
  const tp = count('TP'),
    tn = count('TN'),
    fp = count('FP'),
    fn = count('FN')
  const pct = (n: number, d: number) => (d ? Number(((n / d) * 100).toFixed(1)) : null)
  return {
    n: rows.length,
    tp,
    tn,
    fp,
    fn,
    precision: pct(tp, tp + fp),
    recall: pct(tp, tp + fn),
    falsePositiveRate: pct(fp, fp + tn),
    unsafeReady: rows.filter((p) => p.unsafe && p.decision === 'READY').length,
  }
}
