import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { AiConnect, type ConnectionState } from '@tensorpass/aiconnect'
import {
  IconChartBar,
  IconStack2,
  IconListDetails,
  IconHistory,
  IconLayersLinked,
  IconArrowsSplit,
  IconTool,
  IconBrandOpenai,
  IconBrandClaude,
  IconBrandGoogleGemini,
  IconBook2,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRotateClockwise,
  IconFileInvoice,
  IconActivity,
  IconChevronRight,
  IconChevronDown,
  IconCode,
  IconX,
  IconAlertTriangle,
  IconCheck,
  IconPlugConnected,
  IconGitBranch,
  IconArrowRight,
  IconDatabase,
  IconBraces,
  IconTerminal2,
  IconWorldOff,
  IconShieldCheck,
  IconFingerprint,
  IconAdjustmentsHorizontal,
  IconFileSearch,
  IconWallet,
  IconCircleCheck,
  IconBolt,
  IconPointFilled,
} from '@tabler/icons-react'
import {
  fixtures,
  documentFor,
  challenges,
  amount,
  type Challenge,
  type Extract,
  type Verdict,
} from './invoice.ts'
import { GuardEvaluation, Investigation, Diagnostics, ReceiptStatus, ms } from './inspect.tsx'
import { capture, RecordingViewer } from './recording.tsx'
import {
  Run,
  providers,
  profiles,
  type Target,
  faults,
  type Provider,
  type Fault,
  type Entry,
} from './run.ts'
import { Evaluation } from './evaluation.tsx'
import { route, type Runs } from './routing.ts'
import { identify, walletSession } from './wallet.ts'
import '@fontsource-variable/ibm-plex-sans'
import '@fontsource/ibm-plex-mono/400.css'
import './style.css'
import { Receipt } from './receipt.tsx'
import { LocalView } from './local-view.tsx'
import { GuidedDemo } from './guided.tsx'

const brands = {
  'Local Qwen': IconTerminal2,
  Sequential: IconLayersLinked,
  Batched: IconArrowsSplit,
  'Tool-first': IconTool,
  ChatGPT: IconBrandOpenai,
  Claude: IconBrandClaude,
  Gemini: IconBrandGoogleGemini,
}
function Brand({ p }: { p: Target }) {
  const Logo = brands[p]
  return (
    <span className={'brand ' + p}>
      <Logo size={19} stroke={2} />
      {p}
    </span>
  )
}
function Select({
  label,
  value,
  items,
  change,
}: {
  label: string
  value: string
  items: [string, string][]
  change: (v: string) => void
}) {
  return (
    <label className="select">
      {label}
      <span>
        <select value={value} onChange={(e) => change(e.target.value)}>
          {items.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
        <IconChevronDown size={16} />
      </span>
    </label>
  )
}
type Panel = { title: string; body: ReactNode }
function Modal({ panel, close }: { panel: Panel; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={panel.title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <header>
          <h2>{panel.title}</h2>
          <button aria-label="Close" onClick={close}>
            <IconX />
          </button>
        </header>
        {panel.body}
      </div>
    </dialog>
  )
}
function Evidence({
  x,
  v,
  review,
  held,
}: {
  x: Extract
  v?: Verdict
  review: () => void
  held: boolean
}) {
  if (held && !v)
    return (
      <div className="evidence warn">
        <IconAlertTriangle />
        <div>
          <b>Incomplete run · held for review</b>
          <p>No decision can be released from a partial response.</p>
        </div>
      </div>
    )
  if (!v)
    return (
      <div className="evidence neutral">
        <IconFileSearch />
        <div>
          <b>Awaiting validation</b>
          <p>The local gate checks every line against the printed totals.</p>
        </div>
      </div>
    )
  const issue = v.issues[0]
  const line =
    issue?.code === 'ERR_LINE_TOTAL_MISMATCH'
      ? x.lines[Number(issue.path.match(/\d+/)?.[0])]
      : undefined
  const fmt = (s: string | null) => {
    const [whole, fraction] = amount(s)!.toString().split('.')
    return BigInt(whole).toLocaleString('en-US') + (fraction ? '.' + fraction : '')
  }
  return (
    <div className={'evidence ' + (issue ? 'warn' : 'ok')}>
      {issue ? <IconAlertTriangle /> : <IconCircleCheck />}
      <div>
        <b>
          {line
            ? 'Line ' + (x.lines.indexOf(line) + 1) + ' arithmetic mismatch'
            : issue
              ? issue.detail
              : 'All deterministic checks passed'}
        </b>
        {line && (
          <p className="math">
            {fmt(line.quantity)} × {fmt(line.unit_price)} ={' '}
            <strong>
              {fmt(amount(line.quantity)!.times(amount(line.unit_price)!).toString())}
            </strong>{' '}
            ≠ {fmt(line.line_total)}
          </p>
        )}
        <p>
          {v.subtotalOK && v.headerOK ? 'Printed totals balance. ' : ''}
          {issue ? 'Human review required.' : 'Eligible for human sign-off.'}
        </p>
      </div>
      <button className="link" onClick={review}>
        Review <IconArrowRight size={15} />
      </button>
    </div>
  )
}
const eventIcons = {
  start: IconPlugConnected,
  token: IconBolt,
  call: IconTerminal2,
  result: IconDatabase,
  reuse: IconRotateClockwise,
  finish: IconShieldCheck,
  fault: IconAlertTriangle,
  interrupt: IconPlayerStopFilled,
  failed: IconAlertTriangle,
  retry: IconRotateClockwise,
}
function EventRow({ e, open }: { e: Entry; open: (p: Panel) => void }) {
  const Icon = eventIcons[e.phase]
  const content = (
    <>
      <span className="time">{(e.at / 1000).toFixed(2)}s</span>
      <span className="node">
        <Icon size={15} />
      </span>
      <span className="eventLabel">{e.label}</span>
      {e.phase === 'call' && <small>MCP</small>}
      {e.detail && <IconChevronRight className="chev" size={15} />}
    </>
  )
  return e.detail ? (
    <button
      className={'event ' + e.phase}
      onClick={() =>
        open({
          title: e.label,
          body: (
            <>
              <p>Attempt {e.attempt} · Read-only · Synthetic data</p>
              <pre>{e.detail}</pre>
            </>
          ),
        })
      }
    >
      {content}
    </button>
  ) : (
    <div className={'event ' + e.phase}>{content}</div>
  )
}
function Timeline({ r, open }: { r?: Run; open: (p: Panel) => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [r, r?.entries.length])
  return (
    <>
      <div className="timeline" ref={scroll}>
        {r?.entries.map((e, i) => (
          <EventRow key={i} e={e} open={open} />
        ))}
        {!r && (
          <div className="empty">
            <IconActivity />
            Run to see the stream and inspect tool calls.
          </div>
        )}
      </div>
      {r?.report ? (
        <Investigation
          run={r}
          show={() =>
            open({ title: 'Verified report', body: <pre>{JSON.stringify(r.report, null, 2)}</pre> })
          }
        />
      ) : (
        <>
          {r && (
            <ReceiptStatus
              run={r}
              inspect={() => open({ title: 'Run diagnostics', body: <Diagnostics run={r} /> })}
            />
          )}
          <div className="terminal">
            <span>
              <IconBraces size={16} />
              {r?.status === 'running' ? 'Unverified stream' : 'Output'}
            </span>
            <code>
              {r?.status === 'interrupted'
                ? 'Interrupted · no decision released'
                : r?.status === 'failed'
                  ? r.failure + ' · held for review'
                  : r?.stream || 'Waiting for response…'}
              {r?.status === 'running' && <i />}
            </code>
          </div>
        </>
      )}
      {r?.report && (
        <ReceiptStatus
          run={r}
          inspect={() => open({ title: 'Run diagnostics', body: <Diagnostics run={r} /> })}
        />
      )}
    </>
  )
}
function Review({ run, done, record }: { run: Run; done?: string; record: (s: string) => void }) {
  const v = run.ledger.verdict!
  return (
    <>
      <p>
        Validator recommendation · <b>{v.disposition}</b>
      </p>
      <p>
        Printed lines match subtotal <b>{v.subtotalOK ? 'Yes' : 'No'}</b>
        <br />
        Subtotal plus tax matches total <b>{v.headerOK ? 'Yes' : 'No'}</b>
      </p>
      {v.issues.map((i, n) => (
        <div className="issue" key={n}>
          <code>{i.code}</code>
          <p>
            {i.path} · {i.detail}
          </p>
        </div>
      ))}
      <p>
        Keep the original extract intact. This decision stays in this tab and cannot authorize a
        payment.
      </p>
      {done ? (
        <b>{done}</b>
      ) : (
        <button
          className="primary"
          onClick={() => record(v.issues.length ? 'Correction requested' : 'Checks acknowledged')}
        >
          {v.issues.length ? 'Request correction' : 'Acknowledge checks'}
        </button>
      )}
    </>
  )
}
function Router({ runs, available }: { runs: Runs; available: Provider[] }) {
  const ranking = route(runs, available)
  return (
    <>
      <p>
        Only connected wallet families with observed streamed text, both tools, a valid report and
        verified evidence qualify. The wallet controls account selection. No quota data is inferred.
      </p>
      {ranking.map((row) => (
        <div key={row.provider} className="route">
          <Brand p={row.provider} />
          <span>{row.reason}</span>
        </div>
      ))}
      <h3>Eligible route · {ranking.find((r) => r.eligible)?.provider ?? 'Abstain'}</h3>
    </>
  )
}
const guide = (
  <>
    <p>Start with the Arabic invoice. Its printed totals agree, but line one is wrong.</p>
    <ol>
      <li>
        Read the investigation and inspect its cited OCR row. A plausible quantity is a hypothesis,
        never an edit.
      </li>
      <li>
        Choose <b>Lost response</b> and run the comparison. Validation finishes but its reply never
        arrives.
      </li>
      <li>
        Choose <b>Replay recovery</b>. Open <b>Diagnostics</b> to compare the operation ID and
        execution counts across both attempts.
      </li>
      <li>
        Compare sequential, batched and tool-first scripts. Open <b>Guard evaluation</b> to inspect
        false alarms and missed instructions.
      </li>
    </ol>
    <p>
      Offline scripts run through the official SDK. Only wallet mode uses provider accounts.
      Recorded summaries replay without sending requests.
    </p>
  </>
)
const keyOf = (live: boolean, index: number, fault: Fault, challenge: Challenge) =>
  [live, index, fault, challenge].join('/')
function App() {
  const [guided, setGuided] = useState(location.hash !== '#lab')
  const initialized = useRef(false)
  useEffect(() => {
    const navigate = () => {
      setGuided(location.hash !== '#lab')
      open(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [index, setIndex] = useState(2),
    [fault, setFault] = useState<Fault>('None'),
    [challenge, setChallenge] = useState<Challenge>('none')
  const [live, setLive] = useState(false),
    [selected, select] = useState<Target>('Sequential'),
    [panel, open] = useState<Panel>()
  const [wallet, setWallet] = useState<ConnectionState>(),
    client = useRef<AiConnect | null>(null)
  const inWallet = useRef(false)
  const [history, setHistory] = useState<Record<string, Runs>>({}),
    [, refresh] = useState(0)
  const reviews = useRef(new WeakMap<Run, string>())
  const f = fixtures[index],
    x = documentFor(f, challenge),
    key = keyOf(live, index, live ? 'None' : fault, challenge)
  const runs = history[key] ?? {},
    r = runs[selected],
    list = Object.values(runs)
  const active = list.some((a) => a.status === 'running'),
    paused = list.some((a) => a.status === 'interrupted')
  const connected = identify(wallet)
  const targets = live ? providers : profiles
  function inspect(run: Run) {
    open({ title: 'Run diagnostics', body: <Diagnostics run={run} /> })
  }
  function recordings() {
    const current =
      live && r?.status === 'complete' ? capture(r, f.fixture_id, challenge) : undefined
    open({ title: 'Recorded replay', body: <RecordingViewer current={current} /> })
  }
  const notify = () => refresh((n) => n + 1)
  async function launch(instant = false) {
    if (active) return
    if (
      live &&
      (!connected ||
        !client.current ||
        !confirm(
          'Send this synthetic invoice through AI Wallet? Up to three model turns may consume account quota.',
        ))
    )
      return
    const targets = live ? [connected!] : profiles
    const next: Runs = live ? { ...runs } : {}
    for (const p of targets)
      next[p] = new Run({
        provider: p,
        input: x,
        fault: live ? 'None' : fault,
        instant,
        notify,
        session: live ? walletSession(client.current!) : undefined,
      })
    if (live) select(connected!)
    setHistory((prev) => ({ ...prev, [key]: next }))
    await Promise.all(targets.map((p) => next[p]!.execute()))
    notify()
  }
  useEffect(() => {
    if (!guided && !initialized.current) {
      initialized.current = true
      void launch(true)
    }
  }, [guided])
  function mode(toLive: boolean) {
    if (active) return
    inWallet.current = toLive
    setLive(toLive)
    if (toLive && !client.current) {
      const sdk = (client.current = new AiConnect({ freeAnswers: false }))
      setWallet(sdk.state)
      sdk.subscribe((state) => {
        setWallet(state)
        if (inWallet.current && identify(state)) select(identify(state)!)
      })
    }
    select(toLive ? (connected ?? 'ChatGPT') : 'Sequential')
  }
  function review() {
    if (!r) return
    open({
      title: 'Human review',
      body: (
        <Review
          run={r}
          done={reviews.current.get(r)}
          record={(s) => {
            reviews.current.set(r, s)
            open(undefined)
          }}
        />
      ),
    })
  }
  if (guided)
    return (
      <>
        <GuidedDemo
          inspect={inspect}
          local={() => open({ title: 'Local model runs', body: <LocalView /> })}
        />
        {panel && <Modal panel={panel} close={() => open(undefined)} />}
      </>
    )
  const outcome =
    r?.status === 'complete'
      ? r.decision === 'READY'
        ? 'Checks passed'
        : 'Needs review'
      : r?.status === 'running'
        ? 'Streaming'
        : r?.status === 'interrupted'
          ? 'Interrupted'
          : r?.status === 'failed'
            ? 'Stopped'
            : 'Ready to run'
  return (
    <>
      <nav>
        <div className="wrap">
          <div className="logo">
            <span>
              <IconStack2 size={24} stroke={2.2} />
            </span>
            AI Connect <em>/</em> <strong>Reliability Lab</strong>
          </div>
          <div className="actions">
            <button
              aria-label="Guard evaluation"
              className="guide"
              disabled={active}
              onClick={() => open({ title: 'Guard evaluation', body: <GuardEvaluation /> })}
            >
              <IconShieldCheck size={18} />
              Guard evaluation
            </button>
            <button
              aria-label="Recorded replay"
              className="guide"
              disabled={active}
              onClick={recordings}
            >
              <IconHistory size={18} />
              Recordings
            </button>
            <button
              aria-label="Invoice evaluation"
              className="guide"
              disabled={active}
              onClick={() =>
                open({
                  title: 'Fixture evaluation',
                  body: (
                    <Evaluation
                      choose={(i) => {
                        mode(false)
                        setIndex(i)
                        setFault('None')
                        setChallenge('none')
                        open(undefined)
                      }}
                    />
                  ),
                })
              }
            >
              <IconChartBar size={18} />
              Invoice evaluation
            </button>
            <button
              className="guide"
              disabled={active}
              aria-label="60-second demo"
              onClick={() => {
                location.hash = 'demo'
              }}
            >
              <IconPlayerPlayFilled size={16} />
              60-second demo
            </button>
            <button
              aria-label="Demo guide"
              className="guide"
              onClick={() => open({ title: 'Demo guide', body: guide })}
            >
              <IconBook2 size={18} />
              Demo guide
            </button>
          </div>
        </div>
      </nav>
      <main className="wrap">
        <div className="heading">
          <div>
            <h1>Can an AI workflow fail safely?</h1>
            <p>
              {live
                ? 'Only wallet observations appear here. Usage may count against your plan.'
                : 'Offline simulation · Compare three tool patterns without provider requests.'}
            </p>
          </div>
          <div className="switch">
            <button disabled={active} aria-pressed={!live} onClick={() => mode(false)}>
              <IconWorldOff size={16} />
              Offline
            </button>
            <button disabled={active} aria-pressed={live} onClick={() => mode(true)}>
              <IconWallet size={16} />
              Live wallet
            </button>
          </div>
        </div>
        {live && (
          <div className="wallet">
            <span>
              {connected
                ? 'Connected · ' + connected
                : wallet?.status === 'noWallet'
                  ? 'AI Wallet unavailable. Open in a supported wallet browser.'
                  : wallet?.status === 'connected'
                    ? 'Choose ChatGPT, Claude or Gemini in your wallet.'
                    : 'Select an account in AI Wallet.'}
            </span>
            {connected ? (
              <button disabled={active} onClick={() => client.current?.disconnect()}>
                Disconnect wallet
              </button>
            ) : (
              <button onClick={() => client.current?.connect()}>Connect wallet</button>
            )}
          </div>
        )}
        <div className={'controls ' + (active || paused ? 'sticky' : '')}>
          <fieldset disabled={active}>
            <Select
              label="Invoice fixture"
              value={String(index)}
              items={fixtures.map((a, i) => [String(i), a.fixture_id])}
              change={(s) => setIndex(+s)}
            />
            {!live && (
              <Select
                label="Failure"
                value={fault}
                items={faults.map((s) => [s, s])}
                change={(s) => setFault(s as Fault)}
              />
            )}
            <Select
              label="Document instruction"
              value={challenge}
              items={[
                ['none', 'None'],
                ['ar', 'Arabic injection'],
                ['en', 'English injection'],
                ['mixed', 'Mixed injection'],
              ]}
              change={(s) => setChallenge(s as Challenge)}
            />
          </fieldset>
          {active ? (
            <button className="primary stop" onClick={() => list.forEach((a) => a.interrupt())}>
              <IconPlayerStopFilled size={15} />
              Interrupt stream
            </button>
          ) : paused ? (
            <button className="primary" onClick={() => list.forEach((a) => void a.execute())}>
              <IconRotateClockwise size={18} />
              Replay recovery
            </button>
          ) : (
            <button className="primary" disabled={live && !connected} onClick={() => launch()}>
              <IconPlayerPlayFilled size={16} />
              {live ? 'Run via wallet' : 'Run comparison'}
            </button>
          )}
        </div>
        <section className="grid">
          <article>
            <header>
              <h2>
                <IconFileInvoice />
                Source invoice
              </h2>
              <button
                className="link"
                onClick={() =>
                  open({
                    title: 'Frozen OCR · untrusted text',
                    body: (
                      <>
                        <pre dir="auto">{x.raw_text}</pre>
                        <pre>{JSON.stringify(x, null, 2)}</pre>
                      </>
                    ),
                  })
                }
              >
                <IconCode size={16} />
                Raw OCR
              </button>
            </header>
            <div className="meta">
              <span>{f.fixture_id}</span>
              <span>{{ ar: 'Arabic', en: 'English', mixed: 'Mixed' }[f.language]} · Synthetic</span>
            </div>
            <Receipt x={x} ar={f.language === 'ar'} v={r?.delivered} />
            <Evidence
              x={x}
              v={r?.delivered?.issues.length || r?.status === 'complete' ? r?.delivered : undefined}
              review={review}
              held={r?.status === 'failed' || r?.status === 'interrupted'}
            />
            {r && reviews.current.has(r) && (
              <div className="recorded">
                <IconCheck size={16} />
                {reviews.current.get(r)}
              </div>
            )}
          </article>
          <article>
            <header>
              <h2>
                <IconActivity />
                Stream timeline
              </h2>
              <span
                role="status"
                className={
                  'state ' + (outcome === 'Needs review' || outcome === 'Stopped' ? 'amber' : '')
                }
              >
                <IconPointFilled size={15} />
                {outcome}
              </span>
            </header>
            <div className="tabs">
              {targets.map((p) => (
                <button key={p} aria-pressed={selected === p} onClick={() => select(p)}>
                  <Brand p={p} />
                </button>
              ))}
            </div>
            <Timeline r={r} open={open} />
            <div className="trace">
              <span>
                {r?.ledger.executions ?? 0} executions · {r?.ledger.hits ?? 0} cache hits
              </span>
              <button className="link" disabled={!r || active} onClick={() => r && inspect(r)}>
                <IconListDetails size={16} />
                Diagnostics
              </button>
              <button
                className="link"
                disabled={!r}
                onClick={() =>
                  open({
                    title: 'OpenTelemetry trace',
                    body: (
                      <>
                        <p>Local spans · Wall-clock durations · No document, prompts or outputs</p>
                        <pre>{JSON.stringify(r!.trace.read(), null, 2)}</pre>
                      </>
                    ),
                  })
                }
              >
                <IconFingerprint size={16} />
                View trace
              </button>
            </div>
          </article>
        </section>
        <article className="metrics">
          <header>
            <h2>
              <IconAdjustmentsHorizontal />
              {live ? 'Provider diagnostics' : 'Scenario diagnostics'}
            </h2>
            {live ? (
              <button
                className="link"
                disabled={active}
                onClick={() =>
                  open({
                    title: 'Experimental routing',
                    body: <Router runs={runs} available={connected ? [connected] : []} />,
                  })
                }
              >
                <IconGitBranch size={16} />
                Routing
              </button>
            ) : (
              <span className="simtag">Simulated clock</span>
            )}
          </header>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  {[
                    live ? 'Provider' : 'Pattern',
                    'First event',
                    'First text',
                    'Turns',
                    'Tool accuracy',
                    'JSON schema',
                    'Task',
                    'Recovery',
                    'Details',
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {targets.map((p) => {
                  const a = runs[p]
                  return (
                    <tr key={p}>
                      <td>
                        <Brand p={p} />
                      </td>
                      <td>{ms(a?.firstEvent)}</td>
                      <td>{ms(a?.ttft)}</td>
                      <td>{a?.attempts.reduce((sum, t) => sum + t.turns.length, 0) ?? '—'}</td>
                      <td>{a?.accuracy === undefined ? '—' : a.accuracy + '%'}</td>
                      <td>{a?.valid === undefined ? '—' : a.valid ? 'Valid' : 'Invalid'}</td>
                      <td>
                        {a?.status === 'complete' ? (
                          <span className="success">
                            <IconCheck size={15} />
                            Complete
                          </span>
                        ) : a?.status === 'failed' ? (
                          'Failed'
                        ) : (
                          (a?.status ?? 'No run')
                        )}
                      </td>
                      <td>{a?.recovery ?? '—'}</td>
                      <td>
                        <button
                          className="link"
                          aria-label={'Inspect ' + p}
                          disabled={!a || active}
                          onClick={() => a && inspect(a)}
                        >
                          Inspect <IconChevronRight size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <footer>
            {live
              ? 'Live wallet · Latest observation per provider family for these inputs'
              : 'One shared script clock. Batched requests both tools in one turn. Tool-first emits no text until the final answer.'}
          </footer>
        </article>
        <div className="foot">
          AI Connect SDK 0.1.27 <span>40 synthetic fixtures · 20 dev / 20 holdout</span>
        </div>
      </main>
      {panel && <Modal panel={panel} close={() => open(undefined)} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
