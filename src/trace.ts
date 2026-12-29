import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { ROOT_CONTEXT, trace, SpanStatusCode } from '@opentelemetry/api'

export type Phase =
  | 'start'
  | 'token'
  | 'call'
  | 'result'
  | 'reuse'
  | 'fault'
  | 'retry'
  | 'finish'
  | 'interrupt'
  | 'failed'
export function telemetry(live: boolean) {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  const tracer = provider.getTracer('invoice-lab')
  const root = tracer.startSpan('invoice.run', { attributes: { 'lab.live': live } })
  const parent = trace.setSpan(ROOT_CONTEXT, root)
  return {
    measure(name: 'turn' | 'mcp', attempt: number) {
      const span = tracer.startSpan(
        'invoice.' + name,
        { attributes: { 'lab.attempt': attempt } },
        parent,
      )
      return (failed = false) => {
        if (failed) span.setStatus({ code: SpanStatusCode.ERROR })
        span.end()
      }
    },
    mark(phase: Phase, attempt: number) {
      const span = tracer.startSpan(
        'invoice.' + phase,
        { attributes: { 'lab.attempt': attempt } },
        parent,
      )
      if (phase === 'failed' || phase === 'fault') span.setStatus({ code: SpanStatusCode.ERROR })
      span.end()
    },
    end(failed = false) {
      if (failed) root.setStatus({ code: SpanStatusCode.ERROR })
      root.end()
    },
    read() {
      return exporter.getFinishedSpans().map((s) => ({
        traceId: s.spanContext().traceId,
        spanId: s.spanContext().spanId,
        parent: s.parentSpanContext?.spanId,
        name: s.name,
        attributes: s.attributes,
        status: s.status.code,
        durationMs: s.duration[0] * 1000 + s.duration[1] / 1e6,
      }))
    },
  }
}
