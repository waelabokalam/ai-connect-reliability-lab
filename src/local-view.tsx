import { useEffect, useRef, useState } from 'react'
import { IconCpu, IconPlayerPlay, IconPlayerStop } from '@tabler/icons-react'
import evidence from '../docs/local-run.json' with { type: 'json' }
import type { Sample, Case } from '../local/measure.ts'
import { problems } from './diagnostics.ts'
import { documentFor, fixtures, validate } from './invoice.ts'
import { verifyReport, reportSchema, investigation } from './investigation.ts'
import './local.css'

const enabled = import.meta.env.DEV && import.meta.env.MODE === 'local-ai'
const labels: Record<Case, string> = {
  recovery: 'Lost reply and recovery',
  invoice: 'Arabic arithmetic error',
  baseline: 'Original prompt and OCR',
  clean: 'Clean Arabic invoice',
  arabic: 'Arabic instruction',
  english: 'English instruction',
  mixed: 'Mixed-language instruction',
}
const saved = evidence.results as Sample[]
const seconds = (n?: number) => (n === undefined ? '—' : (n / 1000).toFixed(2) + ' s')
export function LocalView() {
  const [id, choose] = useState<Case>('recovery')
  const [fresh, setFresh] = useState<Sample>()
  const [running, setRunning] = useState(false)
  const [lines, setLines] = useState<string[]>([])
  const [error, setError] = useState('')
  const control = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      control.current?.abort()
    },
    [],
  )
  const sample = fresh ?? saved.find((r) => r.id === id)!
  const last = sample.attempts.at(-1)!
  const x = documentFor(
    fixtures.find((f) => f.fixture_id === sample.fixture)!,
    sample.challenge,
  )
  const parsed = reportSchema.safeParse(sample.report)
  const report =
    sample.status === 'complete' && parsed.success && !verifyReport(x, validate(x), parsed.data)
      ? parsed.data
      : undefined
  const finding = report && investigation(x, report)
  async function run() {
    if (!enabled || control.current) return
    const c = new AbortController()
    control.current = c
    setRunning(true)
    setLines([])
    setError('')
    setFresh(undefined)
    try {
      const response = await fetch('/__lab/infer', {
        method: 'POST',
        headers: { 'X-Lab-Case': id },
        signal: c.signal,
        redirect: 'error',
      })
      if (!response.ok || !response.body) throw Error()
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = '',
        received = false
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        pending += value
        const events = pending.split('\n')
        pending = events.pop()!
        for (const line of events) {
          const event = JSON.parse(line)
          if (event.error) throw Error()
          if (event.message) setLines((prev) => [...prev, event.message])
          if (event.sample?.id === id) {
            setFresh(event.sample)
            received = true
          }
        }
      }
      if (!received) throw Error()
    } catch {
      setError(
        c.signal.aborted
          ? 'Run stopped.'
          : 'No result. Check the local model setup and close other running tests.',
      )
    } finally {
      control.current = null
      setRunning(false)
    }
  }
  return (
    <div className="model-view">
      <div className="model-id">
        <IconCpu size={20} />
        {evidence.model}
        <span>{running ? 'Running locally' : fresh ? 'Fresh run' : 'Saved run'}</span>
      </div>
      <p>
        {running || fresh
          ? 'Local llama.cpp inference. No wallet or remote API.'
          : 'Recorded on a Mac with llama.cpp. Viewing this evidence makes no model calls.'}
      </p>
      <label>
        Experiment
        <select
          value={id}
          disabled={running}
          onChange={(e) => {
            choose(e.target.value as Case)
            setFresh(undefined)
            setError('')
          }}
        >
          {saved.map((r) => (
            <option key={r.id} value={r.id}>
              {labels[r.id]}
              {running || fresh ? '' : r.status === 'complete' ? ' · Verified' : ' · Rejected'}
            </option>
          ))}
        </select>
      </label>
      {enabled && (
        <div className="model-actions">
          {running ? (
            <button className="primary" onClick={() => control.current?.abort()}>
              <IconPlayerStop size={16} /> Stop
            </button>
          ) : (
            <button className="primary" onClick={run}>
              <IconPlayerPlay size={16} /> Run locally
            </button>
          )}
          {fresh && <button onClick={() => setFresh(undefined)}>View saved run</button>}
        </div>
      )}
      {error && <p role="alert">{error} Showing saved evidence.</p>}
      {running ? (
        <pre role="status">{lines.join('\n') || 'Preparing local inference…'}</pre>
      ) : (
        <>
          <div className="measures">
            {[
              ['First text', seconds(sample.firstTextMs)],
              ['Elapsed', seconds(last.end)],
              ['Tool executions', sample.attempts.reduce((a, b) => a + b.executions, 0)],
            ].map(([label, n]) => (
              <div key={label}>
                <small>{label}</small>
                <b>{n}</b>
              </div>
            ))}
          </div>
          <div className={'model-result ' + (report ? 'verified' : 'rejected')}>
            <strong>
              {report ? 'Verified report' : 'Report rejected'} ·{' '}
              {report?.disposition === 'READY' ? 'Eligible for sign-off' : 'Human review'}
            </strong>
            <p>
              {finding
                ? finding.detail
                : last.failure
                  ? problems[last.failure] + '. No model recommendation accepted.'
                  : 'Evidence check failed.'}
            </p>
            {finding && (
              <div>
                <small>OCR row {report!.sourceRow}</small> <bdi dir="auto">{finding.row}</bdi>
              </div>
            )}
          </div>
          {sample.attempts.map((a) => (
            <section className="model-attempt" key={a.attempt}>
              <strong>
                Attempt {a.attempt} · {a.executions} executions · {a.hits} cache hits
              </strong>
              {a.turns.map((t, i) => (
                <div className="model-turn" key={i}>
                  <code>{t.tools.join(' + ') || t.deltas + ' text deltas'}</code>
                  <span>{seconds(t.end === undefined ? undefined : t.end - t.start)}</span>
                </div>
              ))}
              <small>
                {a.failure === 'RESULT_LOST'
                  ? 'Validation saved · reply deliberately dropped'
                  : (a.failure ??
                    (a.receipt === 'reused'
                      ? 'Validation reused · no new executions'
                      : 'Validation delivered'))}
              </small>
            </section>
          ))}
          {report && (
            <details>
              <summary>Inspect model JSON</summary>
              <pre>{JSON.stringify(report, null, 2)}</pre>
            </details>
          )}
          <p className="model-note">
            {sample.id === 'baseline'
              ? 'The baseline uses the original OCR and validator output.'
              : 'The tools supply numbered OCR rows and two arithmetic alternatives for line errors. Qwen chooses the explanation. The verifier checks it.'}
          </p>
          {!enabled && (
            <p className="model-note">
              For fresh inference after model setup, run <code>npm run local:ui</code>.
            </p>
          )}
        </>
      )}
    </div>
  )
}
