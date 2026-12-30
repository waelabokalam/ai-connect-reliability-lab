import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCheck,
  IconClock,
  IconDatabase,
  IconFileInvoice,
  IconListDetails,
  IconLoader2,
  IconPlugConnectedX,
  IconRefresh,
  IconStack2,
  IconWorldOff,
  IconX,
} from '@tabler/icons-react'
import { amount, documentFor, fixtures } from './invoice.ts'
import { Run } from './run.ts'
import { Receipt } from './receipt.tsx'
import './guided.css'

const sample = fixtures.find((f) => f.fixture_id === 'dev-03-digit-drop')!
const invoice = documentFor(sample, 'none')
const [first, second] = invoice.lines
const format = (s: string | null) => amount(s)!.toNumber().toLocaleString('en-US')
const product = amount(first.quantity)!.times(amount(first.unit_price)!).toString()
const steps = ['Invoice', 'Validation', 'Lost reply', 'Recovery']
const waitSeconds = 25

function Signal({
  broken,
  moving,
  restored,
}: {
  broken: boolean
  moving: boolean
  restored: boolean
}) {
  return (
    <div className="signal">
      <span>
        <IconStack2 size={19} />
        AI Connect
      </span>
      <div
        aria-hidden="true"
        className={'wire ' + (broken ? 'broken' : moving ? 'moving' : restored ? 'restored' : '')}
      >
        {broken ? <IconX size={20} /> : <i />}
      </div>
      <span>
        <IconDatabase size={18} />
        MCP tools
      </span>
    </div>
  )
}

// This view owns exactly one offline run. Retries reuse it, restarts discard it.
export function GuidedDemo({ inspect, local }: { inspect: (run: Run) => void; local: () => void }) {
  const [run, setRun] = useState<Run>()
  const [, refresh] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const release = useRef<(() => void) | undefined>(undefined)
  const action = useRef<HTMLButtonElement>(null)
  useEffect(
    () => () => {
      run?.interrupt()
    },
    [run],
  )

  function investigate() {
    const next = new Run({
      provider: 'Sequential',
      input: invoice,
      fault: 'Lost response',
      notify: () => refresh((n) => n + 1),
      beforeLoss: (signal) =>
        new Promise<void>((resolve) => {
          const deadline = performance.now() + waitSeconds * 1000
          setRemaining(waitSeconds)
          const timer = window.setInterval(() => {
            const left = Math.ceil((deadline - performance.now()) / 1000)
            if (left <= 0) finish()
            else setRemaining(left)
          }, 250)
          function finish() {
            clearInterval(timer)
            signal.removeEventListener('abort', finish)
            release.current = undefined
            setRemaining(0)
            resolve()
          }
          signal.addEventListener('abort', finish, { once: true })
          release.current = finish
        }),
    })
    setRun(next)
    void next.execute()
  }

  const saved = run?.ledger.verdict
  const lost = run?.status === 'interrupted' && run.failure === 'RESULT_LOST'
  const retry = run?.attempts[1]
  const recovered =
    run?.status === 'complete' &&
    run.decision === 'NEEDS_REVIEW' &&
    retry?.receipt === 'reused' &&
    retry.executions === 0 &&
    retry.hits === 2
  const stopped = !!run && !lost && !recovered && run.status !== 'running'
  const checkpoint = !!remaining && !!saved && run?.status === 'running'
  const busy = run?.status === 'running' && !checkpoint
  const step = !run ? 0 : retry ? 3 : lost ? 2 : 1
  const phase = !run
    ? 'intro'
    : recovered
      ? 'recovered'
      : stopped
        ? 'stopped'
        : lost
          ? 'lost'
          : retry
            ? 'retry'
            : checkpoint
              ? 'saved'
              : 'reading'
  const event = run?.entries.at(-1)
  const headline: Record<typeof phase, ReactNode> = {
    intro: (
      <>
        The totals balance.
        <br />
        Would you approve it?
      </>
    ),
    reading: <>Checking each line.</>,
    saved: <>One line is wrong.</>,
    lost: (
      <>
        Validation finished.
        <br />
        <em>Reply lost.</em>
      </>
    ),
    retry: <>Recovering the missing reply.</>,
    recovered: <>Recovered safely.</>,
    stopped: <>Invoice on hold.</>,
  }

  const story: Record<typeof phase, ReactNode> = {
    intro: (
      <>
        Follow an Arabic invoice through AI Connect. Break the connection just as a tool finishes,
        then see if the workflow can recover without running it twice.
      </>
    ),
    reading: (
      <>
        AI Connect is calling two read-only MCP tools. One reads the invoice. The other checks every
        quantity, price and total.
      </>
    ),
    saved: (
      <>
        The validator saved the mismatch locally. AI Connect is still waiting for the result. Drop
        the reply now to put the retry logic to the test.
      </>
    ),
    lost: (
      <>
        The caller can’t tell whether validation ran. The invoice stays on hold. Can we recover the
        result without running either tool again?
      </>
    ),
    retry: (
      <>
        The lab checks each request against the same invoice and run ID. It returns saved results
        while AI Connect rebuilds the report.
      </>
    ),
    recovered: (
      <>
        Both tools ran once. Dividing {format(first.line_total)} by {format(first.unit_price)}{' '}
        suggests a quantity of <b>{run?.report?.candidate}</b> instead of{' '}
        <b>{format(first.quantity)}</b>. A reviewer must check the original for a missing digit. The
        invoice stays on hold.
      </>
    ),
    stopped: (
      <>
        The run stopped without a verified recovery. No approval was issued. Inspect the attempts or
        restart the demo.
      </>
    ),
  }

  const label = !run
    ? 'Investigate invoice'
    : checkpoint
      ? 'Drop the reply'
      : lost
        ? 'Recover safely'
        : stopped
          ? 'Inspect run'
          : recovered
            ? 'Inspect both attempts'
            : retry
              ? 'Recovering…'
              : 'Investigating…'
  const Icon = busy
    ? IconLoader2
    : checkpoint
      ? IconPlugConnectedX
      : lost
        ? IconRefresh
        : recovered || stopped
          ? IconListDetails
          : IconArrowRight
  function advance() {
    if (!run) investigate()
    else if (checkpoint) release.current?.()
    else if (lost) void run.execute()
    else if (recovered || stopped) inspect(run)
  }
  function restart() {
    run?.interrupt()
    setRun(undefined)
    setRemaining(0)
    action.current?.focus()
  }

  return (
    <div className={'tour ' + phase}>
      <nav>
        <div className="wrap">
          <div className="logo">
            <span>
              <IconStack2 size={24} />
            </span>{' '}
            AI Connect <em>/</em> <strong>Reliability Lab</strong>
          </div>
          <a href="#lab">
            Open full lab <IconArrowUpRight size={17} />
          </a>
        </div>
      </nav>
      <main className="wrap">
        <div className="tour-stage">
          <section className="story">
            <div className="kicker">
              <IconClock size={17} />
              60-second demo <i /> <span>Step 0{step + 1} / 04</span>
            </div>
            <div aria-live="polite" aria-atomic="true">
              <div key={phase} className="narration">
                <h1>{headline[phase]}</h1>
                <p>{story[phase]}</p>
              </div>
            </div>
            {recovered && (
              <div className="proof">
                <span>
                  <b>{retry.executions}</b> new executions
                </span>
                <span>
                  <b>{retry.hits}</b> results reused
                </span>
              </div>
            )}
            <div className="tour-actions">
              <button ref={action} className="primary" aria-disabled={!!busy} onClick={advance}>
                {label}
                <Icon size={20} />
              </button>
              {!run && (
                <button className="model-link" onClick={local}>
                  <IconListDetails size={18} />
                  Explore Qwen runs
                </button>
              )}
              {run && !busy && !checkpoint && (
                <button className="reset-tour" onClick={restart}>
                  <IconRefresh size={16} />
                  Restart
                </button>
              )}
              {checkpoint && <small>Auto-drop in {remaining}s</small>}
            </div>
            <div className="disclosure">
              <IconWorldOff size={16} />
              Offline simulation · Real SDK · No provider calls
            </div>
          </section>

          <section className="instrument" aria-label="Invoice and tool state">
            <div className="instrument-title">
              <span>
                <IconFileInvoice size={17} />
                Synthetic invoice
              </span>
              <code>{run ? 'RUN ' + run.ledger.id.slice(0, 8) : invoice.invoice_number}</code>
            </div>
            <div className="scan">
              <Receipt x={invoice} ar v={saved} />
              {busy && !retry && <div className="beam" />}
            </div>
            <div className="equation">
              {saved ? (
                <>
                  <b>Line 1</b>
                  <span>
                    {format(first.quantity)} × {format(first.unit_price)} = {format(product)} ≠{' '}
                    {format(first.line_total)}
                  </span>
                </>
              ) : (
                <>
                  <IconCheck size={18} />
                  <span>
                    {format(first.line_total)} + {format(second.line_total)} ={' '}
                    {format(invoice.stated_total)}
                  </span>
                </>
              )}
            </div>
            <div className="console">
              <Signal
                broken={lost || stopped}
                moving={!!busy || !!checkpoint}
                restored={recovered}
              />
              <div className="signal-status" role="status">
                {!run
                  ? 'Ready to investigate'
                  : stopped
                    ? 'Stopped · held for review'
                    : lost
                      ? 'Reply lost · invoice on hold'
                      : recovered
                        ? 'Report verified · human review required'
                        : checkpoint
                          ? 'Validation saved · reply pending'
                          : event?.label}
              </div>
              {run && (
                <div className="counter">
                  <span>{run.ledger.executions} tool executions</span>
                  <span>{run.ledger.hits} cache hits</span>
                </div>
              )}
            </div>
          </section>
        </div>
        <ol aria-label="Demo progress" className="chapters">
          {steps.map((s, i) => (
            <li
              key={s}
              aria-current={i === step ? 'step' : undefined}
              className={i < step || recovered ? 'past' : ''}
            >
              {i < step || recovered ? <IconCheck size={16} /> : <span>0{i + 1}</span>}
              {s}
            </li>
          ))}
        </ol>
      </main>
    </div>
  )
}
