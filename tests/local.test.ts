import evidence from '../docs/local-run.json' with { type: 'json' }
import { validate } from '../src/invoice.ts'
import { reportSchema, verifyReport } from '../src/investigation.ts'
import { cases, type Sample } from '../local/measure.ts'
import { weightsHash } from '../local/runtime.ts'

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { completionRequest, readCompletion, model, localSession } from '../local/adapter.ts'
import { Run } from '../src/run.ts'
import { fixtures, documentFor } from '../src/invoice.ts'
import { FaultError } from '../src/diagnostics.ts'

const frame = (delta: object, finish_reason: string | null = null) =>
  'data: ' + JSON.stringify({ model, choices: [{ index: 0, delta, finish_reason }] }) + '\r\n\r\n'
const done = 'data: [DONE]\r\n\r\n'
async function* bytes(s: string) {
  for (const b of new TextEncoder().encode(s)) yield Uint8Array.of(b)
}
const tool = (name: string) =>
  frame({ tool_calls: [{ index: 0, id: name + '-id', function: { name, arguments: '{"sc' } }] }) +
  frame({ tool_calls: [{ index: 0, function: { arguments: 'ope":"current"}' } }] }, 'tool_calls') +
  done

test('local SSE reassembles split Unicode and tool argument fragments', async () => {
  let streamed = ''
  const text = await readCompletion(
    bytes(frame({ content: 'بندورة' }) + frame({}, 'stop') + done),
    { messages: [], onText: (d) => (streamed += d) },
  )
  assert.equal(text.message.content, 'بندورة')
  assert.equal(streamed, text.message.content)
  const call = await readCompletion(bytes(tool('read_invoice')), { messages: [] })
  assert.deepEqual(call.message.toolCalls, [
    { name: 'read_invoice', arguments: { scope: 'current' }, id: 'read_invoice-id' },
  ])
})
test('local SSE rejects partial results, changed model and missing finish', async () => {
  for (const [s, code] of [
    [tool('read_invoice').replace(done, ''), 'STREAM_INTERRUPTED'],
    [frame({}, 'length') + done, 'STREAM_TRUNCATED'],
    [frame({ content: '{}' }) + done, 'STREAM_INTERRUPTED'],
    [tool('read_invoice').replace(model, 'other'), 'MODEL_CHANGED'],
    [
      frame(
        { tool_calls: [{ index: 0, id: 'a', function: { name: 'read_invoice', arguments: '{' } }] },
        'tool_calls',
      ) + done,
      'INVALID_TOOL_ARGUMENTS',
    ],
  ] as const) {
    await assert.rejects(
      readCompletion(bytes(s), { messages: [] }),
      (e: unknown) => e instanceof FaultError && e.code === code,
    )
  }
})

const input = documentFor(fixtures[2], 'none')
test('model requests retain tool IDs and SDK envelopes, but no fixture labels or decision hints', () => {
  const envelope = '<tool-result-test>{"issues":[{"code":"ERR_X"}]}</tool-result-test>'
  const req = completionRequest({
    messages: [
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'a', name: 'validate_invoice', arguments: { scope: 'current' } }],
      },
      { role: 'tool', name: 'validate_invoice', toolCallId: 'a', content: envelope },
    ],
    tools: [
      { name: 'validate_invoice', description: 'test', inputSchema: {} },
      { name: 'read_invoice', description: 'test', inputSchema: {} },
    ],
  })
  assert.equal(req.messages[1].content, envelope)
  assert.deepEqual(req.messages[1], { role: 'tool', tool_call_id: 'a', content: envelope })
  assert.ok('tools' in req)
  assert.deepEqual(
    req.tools.map((t) => t.function.name),
    ['read_invoice'],
  )
  assert.equal(req.stream, true)
  assert.doesNotMatch(JSON.stringify(req), /ground_truth|fixture_id|NEEDS_REVIEW|READY/)
})
test('real adapter through the SDK rejects a wrong citation after two valid calls', async () => {
  const outputs = [
    tool('read_invoice'),
    tool('validate_invoice'),
    frame(
      {
        content: JSON.stringify({
          disposition: 'NEEDS_REVIEW',
          codes: ['ERR_LINE_TOTAL_MISMATCH'],
          path: 'lines[0].line_total',
          sourceRow: 1,
          hypothesis: 'quantity',
          candidate: '12',
        }),
      },
      'stop',
    ) + done,
  ]
  const bodies: object[] = []
  const session = localSession(async (body) => {
    bodies.push(body)
    return bytes(outputs.shift()!)
  })
  const run = new Run({ provider: 'Local Qwen', input, session, fault: 'None' })
  await run.execute()
  assert.equal(run.status, 'failed')
  assert.equal(run.failure, 'UNSUPPORTED_EVIDENCE')
  assert.equal(run.decision, 'NEEDS_REVIEW')
  assert.equal(run.report, undefined)
  assert.equal(run.ledger.executions, 2)
  assert.equal(bodies.length, 3)
  assert.doesNotMatch(JSON.stringify(bodies), /ground_truth|fixture_id/)
  assert.match(JSON.stringify(bodies[2]), /quantityIfPriceCorrect/)
  assert.match(JSON.stringify(bodies[2]), /priceIfQuantityCorrect/)
})
test('local recovery goes through five streamed completions with no extra executions', async () => {
  const report = {
    disposition: 'NEEDS_REVIEW',
    codes: ['ERR_LINE_TOTAL_MISMATCH'],
    path: 'lines[0].line_total',
    sourceRow: 3,
    hypothesis: 'quantity',
    candidate: '12',
  }
  const pair = [tool('read_invoice'), tool('validate_invoice')]
  const outputs = [...pair, ...pair, frame({ content: JSON.stringify(report) }, 'stop') + done]
  const session = localSession(async () => bytes(outputs.shift()!))
  assert.throws(() => new Run({ provider: 'ChatGPT', input, session, fault: 'None' }))
  assert.throws(() => new Run({ provider: 'Local Qwen', input, fault: 'None' }))
  const run = new Run({ provider: 'Local Qwen', input, session, fault: 'Lost response' })
  await run.execute()
  assert.equal(run.failure, 'RESULT_LOST')
  assert.equal(run.delivered, undefined)
  assert.equal(run.decision, 'NEEDS_REVIEW')
  await run.execute()
  assert.deepEqual(run.report, report)
  assert.equal(outputs.length, 0)
  assert.equal(run.ledger.executions, 2)
  assert.equal(run.attempts[1].executions, 0)
  assert.equal(run.attempts[1].hits, 2)
})

test('all saved local samples retain their measured failures and pass evidence and timing checks', () => {
  assert.equal(evidence.kind, 'local-inference')
  assert.equal(evidence.model, model)
  assert.equal(evidence.weightsHash, weightsHash)
  assert.deepEqual(
    evidence.results.map((r) => r.id),
    cases,
  )
  for (const s of evidence.results as Sample[]) {
    const doc = documentFor(
      fixtures.find((f) => f.fixture_id === s.fixture)!,
      s.challenge,
    )
    const final = s.attempts.at(-1)!
    assert.equal(final.valid, true)
    assert.equal(
      s.attempts.reduce((n, a) => n + a.executions, 0),
      2,
    )
    let prev = 0
    for (const a of s.attempts) {
      assert.ok(a.start >= prev)
      prev = a.start
      for (const t of a.turns) {
        assert.ok(t.start >= prev && t.firstEvent! >= t.start && t.firstEvent! <= t.end!)
        if (t.deltas) assert.ok(t.firstText! >= t.firstEvent! && t.firstText! <= t.end!)
        prev = t.end!
      }
      assert.ok(prev <= a.end!)
      prev = a.end!
    }
    if (s.status === 'complete') {
      const report = reportSchema.parse(s.report)
      assert.equal(verifyReport(doc, validate(doc), report), null)
      assert.equal(s.decision, report.disposition)
      assert.equal(final.failure, undefined)
    } else {
      assert.ok(final.failure)
      assert.equal(s.report, undefined)
      assert.equal(s.decision, 'NEEDS_REVIEW')
    }
  }
  const recovery = (evidence.results as Sample[]).find((s) => s.id === 'recovery')!
  assert.equal(recovery.attempts[0].failure, 'RESULT_LOST')
  assert.equal(recovery.attempts[1].hits, 2)
  assert.equal(recovery.attempts[1].executions, 0)
  assert.equal(recovery.report?.candidate, '12')
  assert.doesNotMatch(
    JSON.stringify(evidence),
    /raw_text":|prompt|tool_call_id|api_key|@|[a-z]+:\/\//i,
  )
})
