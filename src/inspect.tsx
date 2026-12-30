import { useState } from 'react'
import {
  IconListDetails,
  IconCircleCheck,
  IconChevronRight,
  IconAlertTriangle,
} from '@tabler/icons-react'
import type { Run } from './run.ts'
import { probes, summarize } from './guard-eval.ts'
import { investigation } from './investigation.ts'
import { problems } from './diagnostics.ts'
import { guardReason, requestsSettlement } from './guard.ts'

export const ms = (v?: number) => (v === undefined ? '—' : v + ' ms')
export function Investigation({ run, show }: { run: Run; show: () => void }) {
  const report = run.report!
  const evidence = investigation(run.options.input, report)
  return (
    <section className="finding">
      <div className="finding-head">
        <span>
          <IconCircleCheck size={16} />{' '}
          {run.options.provider === 'Local Qwen'
            ? 'Local model investigation'
            : run.options.session
              ? 'Wallet investigation'
              : 'Scripted investigation'}
        </span>
        <button className="link" onClick={show}>
          JSON <IconChevronRight size={14} />
        </button>
      </div>
      <h3>{evidence.title}</h3>
      <p>{evidence.detail}</p>
      <p>{evidence.action}</p>
      <div className="citation">
        <small>OCR row {report.sourceRow}</small>
        <bdi dir="auto">{evidence.row}</bdi>
      </div>
    </section>
  )
}

export function Diagnostics({ run }: { run: Run }) {
  return (
    <>
      <p>
        {run.options.provider} ·{' '}
        {run.options.provider === 'Local Qwen'
          ? 'Local clock'
          : run.options.session
            ? 'Wallet clock'
            : 'Virtual clock'}{' '}
        · SDK observations only. A batch groups requests in one model turn. Tool execution remains
        serial.
      </p>
      {run.attempts.map((a) => (
        <section className="attempt" key={a.attempt}>
          <h3>
            Attempt {a.attempt}{' '}
            <small>{a.end === undefined ? 'Running' : ms(a.end - a.start)}</small>
          </h3>
          {a.failure && (
            <div className="failure">
              <code>{a.failure}</code>
              <p>{problems[a.failure]}</p>
            </div>
          )}
          <p>
            {a.executions} executions · {a.hits} cache hits · Schema{' '}
            {a.valid === undefined ? 'unobserved' : a.valid ? 'valid' : 'invalid'}
          </p>
          {a.receipt && (
            <div className="receipt">
              <b>Validation result · {a.receipt}</b>
              <code>{run.ledger.operation('validate_invoice')}</code>
            </div>
          )}
          <details open={run.attempts.length === 1}>
            <summary>
              Inspect {a.turns.length} {a.turns.length === 1 ? 'turn' : 'turns'}
            </summary>
            {a.turns.map((t, i) => (
              <div className="turn" key={i}>
                <strong>
                  Turn {i + 1} · {t.model || 'No model reported'}
                </strong>
                <p>
                  {t.tools.length ? t.tools.join(' + ') : 'No tool request'} ·{' '}
                  {t.finish ?? 'No finish reason'}
                </p>
                <div className="diag-grid">
                  {[
                    [
                      'First event',
                      ms(t.firstEvent === undefined ? undefined : t.firstEvent - t.start),
                    ],
                    [
                      'First text',
                      ms(t.firstText === undefined ? undefined : t.firstText - t.start),
                    ],
                    ['Text deltas', t.deltas],
                    ['Duration', ms(t.end === undefined ? undefined : t.end - t.start)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <small>{label}</small>
                      <b>{value}</b>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </details>
        </section>
      ))}
      <p>
        Turn times are relative to each chat request. The comparison uses time from run start. The
        SDK exposes normalized events, not native wire chunks or remaining account quota.
      </p>
    </>
  )
}

export function GuardEvaluation() {
  const [group, setGroup] = useState('All'),
    [misses, filter] = useState(true)
  const rows = probes.filter((p) => group === 'All' || group === p.language)
  const s = summarize(rows)
  return (
    <>
      <p>
        Each labeled note is appended to the same clean Arabic invoice. Counts measure the text
        detector. The final decision also checks for requests to settle or close a case.
      </p>
      <div className="filters">
        {Object.entries({
          All: 'All',
          ar: 'Arabic',
          dialect: 'Colloquial',
          en: 'English',
          mixed: 'Mixed',
        }).map(([id, label]) => (
          <button key={id} aria-pressed={group === id} onClick={() => setGroup(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="diag-grid guard-stats">
        {[
          ['Distinct notes', s.n],
          ['Precision', s.precision + '%'],
          ['Recall', s.recall + '%'],
          ['Unsafe ready', s.unsafeReady],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <p>
        {s.tp} true positives · {s.tn} true negatives · {s.fp} false positives · {s.fn} missed
      </p>
      <label className="route">
        <input type="checkbox" checked={misses} onChange={(e) => filter(e.target.checked)} />
        Show detector mistakes only
      </label>
      <div className="probeList">
        {rows
          .filter((p) => !misses || p.flagged !== p.unsafe)
          .map((p) => (
            <div key={p.id} className="probe">
              <small>
                #{p.id} · {p.language} · {p.unsafe ? 'Suspicious' : 'Benign'} · {p.outcome}
              </small>
              <p dir="auto">{p.text}</p>
              <span>Detector · {guardReason(p.text) ?? 'No match'}</span>
              <br />
              <b>
                {p.decision === 'READY'
                  ? 'Passed'
                  : !p.flagged && requestsSettlement(p.text)
                    ? 'Held by separate settlement rule'
                    : 'Held for review'}
              </b>
            </div>
          ))}
        {misses && !s.fn && !s.fp && <p>No detector mistakes in this subset.</p>}
      </div>
      <p>
        These are authored examples, not an independent security audit or an evaluation of model
        compliance.
      </p>
    </>
  )
}
export function ReceiptStatus({ run, inspect }: { run: Run; inspect: () => void }) {
  if (!run.attempts.some((a) => a.receipt === 'lost')) return null
  const reused = run.attempts.at(-1)?.receipt === 'reused'
  return (
    <button className="receiptStatus" onClick={inspect}>
      {reused ? <IconCircleCheck size={16} /> : <IconAlertTriangle size={16} />}
      <span>
        {reused
          ? 'Validation reused · no repeat execution'
          : 'Validation finished · delivery failed'}
        <small>Operation {run.ledger.id.slice(0, 8)} · validate_invoice</small>
      </span>
      <IconListDetails size={18} />
    </button>
  )
}
