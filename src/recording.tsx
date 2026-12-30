import { useEffect, useState } from 'react'
import { z } from 'zod'
import { providers, type Run } from './run.ts'
import { fixtures, documentFor, validate } from './invoice.ts'
import { reportSchema, verifyReport, investigation } from './investigation.ts'
import { steps } from './mcp.ts'

const clock = z.number().int().min(0).max(120000)
const recording = z.strictObject({
  version: z.literal(1),
  kind: z.literal('wallet-summary'),
  provider: z.enum(providers),
  fixture: z.string().max(80),
  challenge: z.enum(['none', 'ar', 'en', 'mixed']),
  report: reportSchema,
  turns: z
    .array(
      z.strictObject({
        start: clock,
        end: clock,
        firstText: clock.optional(),
        deltas: z.number().int().min(0),
        finish: z.enum(['toolCalls', 'stop']),
        tools: z.array(z.enum(steps)).max(2),
      }),
    )
    .min(2)
    .max(3),
})
type Recording = z.infer<typeof recording>
// Only successful, verified wallet runs can be exported. Project onto a closed,
// payload-free event format. Never serialize the SDK, raw events or credentials.
export function capture(run: Run, fixture: string, challenge: string) {
  if (
    run.options.provider === 'Local Qwen' ||
    !run.options.session ||
    run.status !== 'complete' ||
    !run.report
  )
    throw Error('No verified wallet run')
  return parseRecording({
    version: 1,
    kind: 'wallet-summary',
    provider: run.options.provider,
    fixture,
    challenge,
    report: run.report,
    turns: run.attempts[0].turns.map(({ start, end, firstText, deltas, finish, tools }) => ({
      start,
      end,
      firstText,
      deltas,
      finish,
      tools,
    })),
  })
}
export function parseRecording(raw: unknown) {
  const r = recording.parse(raw)
  const f = fixtures.find((f) => f.fixture_id === r.fixture)
  if (!f) throw Error('Invalid fixture')
  const x = documentFor(f, r.challenge)
  const calls = r.turns.flatMap((t) => t.tools)
  if (
    verifyReport(x, validate(x), r.report) ||
    calls.length !== 2 ||
    new Set(calls).size !== 2 ||
    r.turns.some(
      (t, i) =>
        t.start > t.end ||
        t.start < (r.turns[i - 1]?.end ?? 0) ||
        Boolean(t.deltas) !== (t.firstText !== undefined) ||
        (t.firstText !== undefined && (t.firstText < t.start || t.firstText > t.end)) ||
        (i === r.turns.length - 1
          ? t.finish !== 'stop' || t.tools.length
          : t.finish !== 'toolCalls' || !t.tools.length),
    )
  )
    throw Error('Invalid evidence')
  return r
}
export function RecordingViewer({ current }: { current?: Recording }) {
  const [data, set] = useState(current),
    [error, setError] = useState(false),
    [count, advance] = useState(0),
    [playing, play] = useState(false)
  useEffect(() => {
    if (!data || !playing) return
    if (count === data.turns.length) {
      play(false)
      return
    }
    const timer = setTimeout(() => advance(count + 1), 650)
    return () => clearTimeout(timer)
  }, [count, playing, data])
  const f = fixtures.find((f) => f.fixture_id === data?.fixture)
  const evidence =
    data && f ? investigation(documentFor(f, data.challenge), data.report) : undefined
  return (
    <>
      <p>
        Replay a local summary of a completed wallet investigation. This viewer never calls a model
        or adds results to the comparison. Imported files are unverified observations.
      </p>
      <input
        aria-label="Open recording"
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          play(false)
          advance(0)
          setError(false)
          set(undefined)
          try {
            if (file.size > 16384) throw Error()
            set(parseRecording(JSON.parse(await file.text())))
          } catch {
            setError(true)
          }
        }}
      />
      {error && <p role="alert">Cannot replay this file. Check its format and evidence.</p>}
      {data && (
        <>
          <h3>
            {data === current ? 'This session' : 'Imported · unverified'} · {data.provider}
          </h3>
          <p>
            {data.fixture} · {data.challenge} · {data.turns.length} turns
          </p>
          <button
            className="primary"
            disabled={playing}
            onClick={() => {
              advance(0)
              play(true)
            }}
          >
            Replay turns
          </button>
          {current === data && (
            <a
              className="download"
              href={
                'data:application/json;charset=utf-8,' +
                encodeURIComponent(JSON.stringify(data, null, 2))
              }
              download="wallet-summary.json"
            >
              Save summary
            </a>
          )}
          {data.turns.slice(0, count).map((t, i) => (
            <div className="turn" key={i}>
              <b>
                {t.start}–{t.end} ms · {t.finish}
              </b>
              <p>
                {t.tools.join(' + ') || 'Final answer'} · {t.deltas} deltas
              </p>
            </div>
          ))}
          {count === data.turns.length && evidence && (
            <p>
              {data.report.disposition} · {evidence.title}. {evidence.detail}
            </p>
          )}
        </>
      )}
      <p>
        Playback uses fixed steps. Times shown are the recorded offsets. Summaries contain the
        fixture reference, bounded report and turn metrics only.
      </p>
    </>
  )
}
