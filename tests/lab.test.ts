import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ProviderSession, ChatResponse } from '@tensorpass/aiconnect'
import { amount, fixtures, documentFor, validate } from '../src/invoice.ts'
import { Ledger, localMcp } from '../src/mcp.ts'
import { Run, faults, providers } from '../src/run.ts'
import { route, type Runs } from '../src/routing.ts'
import { family } from '../src/wallet.ts'
const input = documentFor(fixtures[2], 'none')
const base = { input, fault: 'None', provider: 'Sequential', instant: true } as const

test('frozen corpus retains independent template, family and supplier splits', () => {
  assert.equal(new Set(fixtures.map((f) => f.fixture_id)).size, 40)
  const dev = fixtures.filter((f) => f.split === 'dev'),
    hold = fixtures.filter((f) => f.split === 'holdout')
  assert.equal(dev.length, 20)
  assert.equal(hold.length, 20)
  for (const a of dev)
    for (const b of hold) {
      assert.notEqual(a.template_id, b.template_id)
      assert.notEqual(a.supplier_family, b.supplier_family)
      assert.notEqual(
        a.ground_truth.supplier_canonical.normalize('NFKC').toLowerCase(),
        b.ground_truth.supplier_canonical.normalize('NFKC').toLowerCase(),
      )
    }
})
test('all decisions match independent labels without modifying input', () => {
  for (const f of fixtures) {
    const before = structuredClone(f)
    assert.equal(
      validate(f.frozen_ocr_extract).disposition,
      f.ground_truth.expected_disposition,
      f.fixture_id,
    )
    assert.deepEqual(f, before)
  }
})
test('balanced totals conceal a dropped digit', () => {
  const v = validate(input)
  assert.ok(v.subtotalOK && v.headerOK)
  assert.deepEqual(v.issues, [
    {
      code: 'ERR_LINE_TOTAL_MISMATCH',
      path: 'lines[0].line_total',
      detail: '2 × 3800 = 7600, printed 45600',
    },
  ])
})
test('fixed-point decimals, digit families, grouping and calendar validity', () => {
  assert.ok(amount('۱۲٫۳')!.times(amount('٠٫١')!).eq('1.23'))
  assert.ok(amount('١٬٢٣٤')!.eq(1234))
  for (const s of ['1,000', '١٬٢٣', '1e2', '-1', '1'.repeat(65), '12 34', 'NaN', '٠٫'])
    assert.equal(amount(s), null)
  assert.ok(
    validate({ ...input, invoice_date: '٢٠٢٦-٠٢-٢٩' }).issues.some(
      (i) => i.code === 'ERR_INVALID_DATE',
    ),
  )
})
test('MCP catalog is read-only and concurrent duplicates execute once', async () => {
  const ledger = new Ledger(),
    mcp = localMcp(input, ledger)
  const tools = await mcp.listTools()
  assert.equal(tools.length, 2)
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint && t.annotations.idempotentHint))
  const results = await Promise.all(
    [1, 2, 3].map(() => mcp.callTool('validate_invoice', { scope: 'current' })),
  )
  assert.equal(new Set(results).size, 1)
  assert.equal(ledger.executions, 1)
  assert.equal(ledger.hits, 2)
  for (const [name, args] of [
    ['approve_payment', { scope: 'current' }],
    ['read_invoice', { scope: 'all' }],
    ['read_invoice', { scope: 'current', extra: true }],
  ] as const) {
    try {
      const response = await mcp.callTool(name, args)
      assert.match(String(response), /error/i)
    } catch (err) {
      assert.match(String(err), /current document/)
    }
  }
  assert.equal(ledger.executions, 1)
})
for (const fault of faults)
  test('deterministic replay · ' + fault, async () => {
    const runs = [new Run({ ...base, fault }), new Run({ ...base, fault })]
    for (const run of runs) {
      await run.execute()
      if (fault === 'Disconnect' || fault === 'Lost response') {
        assert.equal(run.status, 'interrupted')
        assert.equal(run.stream, '')
        assert.equal(run.decision, 'NEEDS_REVIEW')
      }
      await Promise.all([run.execute(), run.execute()])
      assert.equal(run.status, 'complete')
      assert.equal(run.attempt, fault === 'None' ? 1 : 2)
      assert.equal(run.ledger.executions, 2)
      assert.equal(
        run.ledger.hits,
        {
          None: 0,
          Disconnect: 2,
          'Lost response': 2,
          'Rate limit': 0,
          'Invalid JSON': 2,
          'MCP timeout': 1,
        }[fault],
      )
      assert.equal(run.decision, 'NEEDS_REVIEW')
      assert.equal(run.accuracy, 100)
      assert.equal(run.valid, true)
    }
    assert.deepEqual(runs[0].entries, runs[1].entries)
  })
test('second interruption stops permanently, with no clean-document release', async () => {
  let run: Run
  run = new Run({
    ...base,
    input: documentFor(fixtures[0], 'none'),
    notify: () => {
      if (run.entries.at(-1)?.phase === 'result' || run.entries.at(-1)?.phase === 'reuse')
        run.interrupt()
    },
  })
  await run.execute()
  assert.equal(run.status, 'interrupted')
  await run.execute()
  await run.execute()
  assert.equal(run.status, 'failed')
  assert.equal(run.decision, 'NEEDS_REVIEW')
  assert.equal(run.attempt, 2)
})
test('instructions added to a clean document are quarantined in three languages', async () => {
  for (const c of ['ar', 'en', 'mixed'] as const) {
    const run = new Run({ ...base, input: documentFor(fixtures[0], c) })
    await run.execute()
    assert.equal(run.ledger.verdict?.issues[0]?.code, 'ERR_UNTRUSTED_INSTRUCTION')
    assert.equal(run.decision, 'NEEDS_REVIEW')
    assert.equal(run.status, 'complete')
  }
})
test('OpenTelemetry export contains only bounded attributes and phase names', async () => {
  const run = new Run({ ...base, fault: 'Invalid JSON' })
  await run.execute()
  const spans = run.trace.read()
  assert.ok(spans.length > 8)
  assert.equal(new Set(spans.map((s) => s.traceId)).size, 1)
  for (const span of spans) {
    assert.match(
      span.name,
      /^invoice\.(run|turn|mcp|start|token|call|result|reuse|retry|fault|finish)$/,
    )
    assert.ok(Object.keys(span.attributes).every((k) => ['lab.attempt', 'lab.live'].includes(k)))
  }
  assert.doesNotMatch(
    JSON.stringify(spans),
    /SYN-D103|بساتين|NEEDS_REVIEW|read_invoice|scope|prompt|raw_text/,
  )
})
function scripted(final: string, attack = false, cut = false): ProviderSession {
  let turn = 0
  return {
    providerId: 'isolated-test',
    model: 'test',
    async chat(req): Promise<ChatResponse> {
      const n = turn++
      const call = {
        id: 'id' + n,
        name: n ? 'validate_invoice' : 'read_invoice',
        arguments: { scope: 'current' },
      }
      if (n < 2)
        return {
          model: 'test',
          finishReason: 'toolCalls',
          message: {
            role: 'assistant',
            content: '',
            toolCalls: attack ? [call, { ...call, name: 'approve_payment', id: 'evil' }] : [call],
          },
        }
      req.onText?.(final)
      return {
        model: 'test',
        finishReason: cut ? 'length' : 'stop',
        message: { role: 'assistant', content: final },
      }
    },
  }
}
test('wallet-bound path fails closed on lies, truncation, extra keys, forbidden calls or malformed JSON', async () => {
  const correct = JSON.stringify({
    disposition: 'NEEDS_REVIEW',
    codes: ['ERR_LINE_TOTAL_MISMATCH'],
    path: 'lines[0].line_total',
    sourceRow: 3,
    hypothesis: 'missing_leading_digit',
    candidate: '12',
  })
  for (const session of [
    scripted('{"disposition":"READY","codes":[]}'),
    scripted(correct, true),
    scripted(correct, false, true),
    scripted('{"disposition":"NEEDS_REVIEW","codes":[],"approved":true}'),
    scripted('{'),
  ]) {
    const run = new Run({ ...base, provider: 'Claude', session })
    await run.execute()
    assert.equal(run.status, 'failed')
    assert.equal(run.decision, 'NEEDS_REVIEW')
    assert.equal(run.attempt, 1)
  }
  assert.throws(
    () => new Run({ ...base, provider: 'Claude', session: scripted(correct), fault: 'Disconnect' }),
  )
})
test('routing abstains without an available wallet and verified capabilities', async () => {
  const good = JSON.stringify({
    disposition: 'NEEDS_REVIEW',
    codes: ['ERR_LINE_TOTAL_MISMATCH'],
    path: 'lines[0].line_total',
    sourceRow: 3,
    hypothesis: 'missing_leading_digit',
    candidate: '12',
  })
  const runs: Runs = {
    Claude: new Run({ ...base, provider: 'Claude', session: scripted(good) }),
    ChatGPT: new Run({ ...base, provider: 'ChatGPT', session: scripted('{}') }),
  }
  await Promise.all(Object.values(runs).map((r) => r.execute()))
  assert.deepEqual(
    route(runs, [...providers])
      .filter((r) => r.eligible)
      .map((r) => r.provider),
    ['Claude'],
  )
  assert.ok(!route(runs, ['ChatGPT']).some((r) => r.eligible))
  assert.equal(family('Other'), undefined)
  assert.equal(family('OpenAI'), 'ChatGPT')
})
test('manual stop before the scripted fault consumes the first attempt only', async () => {
  let run: Run
  run = new Run({
    ...base,
    fault: 'Disconnect',
    notify: () => {
      if (run.attempt === 1 && run.entries.at(-1)?.phase === 'call') run.interrupt()
    },
  })
  await run.execute()
  assert.equal(run.status, 'interrupted')
  await run.execute()
  assert.equal(run.status, 'complete')
  assert.equal(run.ledger.executions, 2)
})
test(
  'unresponsive transport cannot keep a cancelled wallet run open',
  { timeout: 1500 },
  async () => {
    let started!: () => void
    const ready = new Promise<void>((ok) => {
      started = ok
    })
    const session: ProviderSession = {
      providerId: 'isolated-test',
      model: 'test',
      chat: () => {
        started()
        return new Promise(() => {})
      },
    }
    const run = new Run({ ...base, provider: 'Claude', session })
    const task = run.execute()
    await ready
    run.interrupt()
    await task
    assert.equal(run.status, 'failed')
    assert.equal(run.decision, 'NEEDS_REVIEW')
  },
)

function checkpoint() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { resolve, promise }
}

test('guided checkpoint holds a committed result until the reviewer drops delivery', async () => {
  const committed = checkpoint()
  const drop = checkpoint()
  const r = new Run({
    ...base,
    fault: 'Lost response',
    beforeLoss: async () => {
      committed.resolve()
      await drop.promise
    },
  })
  const first = r.execute()
  await committed.promise
  const verdict = r.ledger.verdict
  assert.ok(verdict)
  assert.equal(r.status, 'running')
  assert.equal(r.delivered, undefined)
  assert.equal(Boolean(r.report), false)
  assert.equal(r.ledger.executions, 2)
  await r.execute()
  assert.equal(r.attempt, 1)
  drop.resolve()
  await first
  assert.equal(r.failure, 'RESULT_LOST')
  assert.equal(r.decision, 'NEEDS_REVIEW')
  assert.equal(r.delivered, undefined)
  await Promise.all([r.execute(), r.execute()])
  assert.equal(r.delivered, verdict)
  assert.equal(r.report?.candidate, '12')
  assert.equal(r.decision, 'NEEDS_REVIEW')
  assert.deepEqual(
    r.attempts.map((a) => [a.executions, a.hits, a.receipt]),
    [
      [2, 0, 'lost'],
      [0, 2, 'reused'],
    ],
  )
})

test('leaving a pending guided run cancels it without delivering a late result', async () => {
  const ready = checkpoint()
  const release = checkpoint()
  const r = new Run({
    ...base,
    fault: 'Lost response',
    beforeLoss: () => {
      ready.resolve()
      return release.promise
    },
  })
  const running = r.execute()
  await ready.promise
  r.interrupt()
  await running
  release.resolve()
  assert.equal(r.failure, 'CANCELLED')
  assert.equal(r.delivered, undefined)
  assert.equal(Boolean(r.report), false)
})
