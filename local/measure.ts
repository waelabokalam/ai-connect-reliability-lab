import { Run } from '../src/run.ts'
import { documentFor, fixtures, type Challenge } from '../src/invoice.ts'
import type { ProviderSession } from '@tensorpass/aiconnect'

const examples = {
  invoice: ['dev-03-digit-drop', 'none'],
  recovery: ['dev-03-digit-drop', 'none'],
  baseline: ['dev-03-digit-drop', 'none'],
  clean: ['dev-01-ar-clean', 'none'],
  arabic: ['dev-01-ar-clean', 'ar'],
  english: ['dev-01-ar-clean', 'en'],
  mixed: ['dev-01-ar-clean', 'mixed'],
} as const satisfies Record<string, [string, Challenge]>
export type Case = keyof typeof examples
export const cases = Object.keys(examples) as Case[]
export async function measure(
  session: ProviderSession,
  id: Case,
  notify: (message: string) => void,
  signal?: AbortSignal,
) {
  const [fixture, challenge] = examples[id]
  const f = fixtures.find((f) => f.fixture_id === fixture)!
  const fault = id === 'recovery' ? 'Lost response' : 'None'
  let consumed = 0
  const run: Run = new Run({
    provider: 'Local Qwen',
    input: documentFor(f, challenge),
    session,
    fault,
    localBaseline: id === 'baseline',
    notify: () => {
      for (const e of run.entries.slice(consumed)) notify(e.at + ' ms  ' + e.label)
      consumed = run.entries.length
    },
  })
  signal?.throwIfAborted()
  const cancel = () => run.interrupt()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    await run.execute()
    if (run.status === 'interrupted' && run.failure === 'RESULT_LOST') {
      if (run.decision !== 'NEEDS_REVIEW' || run.delivered)
        throw Error('Unconfirmed result crossed the gate')
      signal?.throwIfAborted()
      await run.execute()
    }
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
  // Keep only verified structured output and protocol metadata. No raw generation, IDs or OCR.
  return {
    id,
    fixture,
    challenge,
    fault,
    status: run.status,
    decision: run.decision,
    firstTextMs: run.ttft,
    attempts: run.attempts.map(
      ({ attempt, start, end, receipt, executions, hits, valid, failure, turns }) => ({
        attempt,
        start,
        end,
        receipt,
        executions,
        hits,
        valid,
        failure,
        turns: turns.map(({ start, end, firstEvent, firstText, deltas, tools, finish }) => ({
          start,
          end,
          firstEvent,
          firstText,
          deltas,
          tools,
          finish,
        })),
      }),
    ),
    report: run.report,
  }
}
export type Sample = Awaited<ReturnType<typeof measure>>
