import type { ChatRequest, ChatResponse, ProviderSession, ToolCall } from '@tensorpass/aiconnect'
import { FaultError } from '../src/diagnostics.ts'
import { reportSchema } from '../src/investigation.ts'
import { z } from 'zod'

export const model = 'Qwen3-1.7B-Q4_K_M'
export const localId = 'llama.cpp-local'
type Stream = AsyncIterable<Uint8Array>
type Transport = (body: object, signal?: AbortSignal) => Promise<Stream>

// The validator defines the number of codes to transcribe. It never sets
// the disposition, row, issue path, explanation or candidate in the grammar.
function reportFormat(req: ChatRequest) {
  const validation = req.messages.find((m) => m.role === 'tool' && m.name === 'validate_invoice')
  if (!validation || typeof validation.content !== 'string') throw new FaultError('MISSING_TOOLS')
  const value = validation.content
  const evidence = JSON.parse(value.slice(value.indexOf('{'), value.lastIndexOf('}') + 1))
  const count = z
    .array(z.object({ code: z.string() }))
    .max(32)
    .parse(evidence.issues).length
  const schema = z.toJSONSchema(reportSchema.extend({ codes: z.array(z.string()).length(count) }))
  return { type: 'json_schema', json_schema: { name: 'report', strict: true, schema } }
}
// Translate SDK messages without removing the guard's untrusted-data delimiters.
// Offer each tool once. The model selects the function and arguments. The server supplies the ID.
export function completionRequest(req: ChatRequest) {
  const done = new Set(req.messages.filter((m) => m.role === 'tool').map((m) => m.name))
  const tools = (req.tools ?? [])
    .filter((t) => !done.has(t.name))
    .map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }))
  const messages = req.messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls?.length)
      return {
        role: m.role,
        content: m.content,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: JSON.stringify(c.arguments) },
        })),
      }
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
    return { role: m.role, content: m.content }
  })
  return {
    model,
    messages,
    stream: true,
    temperature: 0,
    seed: 42,
    max_tokens: 384,
    chat_template_kwargs: { enable_thinking: false },
    ...(tools.length
      ? { tools, tool_choice: 'required', parallel_tool_calls: false }
      : { response_format: reportFormat(req) }),
  }
}

// llama.cpp emits one data line per SSE event. Keep byte, line and call boundaries separate.
async function* events(stream: Stream, signal?: AbortSignal) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = '',
    bytes = 0
  for await (const part of stream) {
    signal?.throwIfAborted()
    bytes += part.byteLength
    if (bytes > 1024 * 1024) throw new FaultError('STREAM_TRUNCATED')
    pending += decoder.decode(part, { stream: true })
    const lines = pending.split('\n')
    pending = lines.pop()!
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      yield JSON.parse(data)
    }
  }
  throw new FaultError('STREAM_INTERRUPTED')
}
export async function readCompletion(stream: Stream, req: ChatRequest): Promise<ChatResponse> {
  let text = '',
    started = false,
    finish: string | undefined
  const fragments = new Map<number, { id: string; name: string; args: string }>()
  for await (const packet of events(stream, req.signal)) {
    if (packet.error) throw new FaultError('PROVIDER_UNAVAILABLE')
    if (packet.model && packet.model !== model) throw new FaultError('MODEL_CHANGED')
    if (!started) {
      started = true
      req.onStart?.({ providerName: 'Local Qwen', model })
    }
    if (packet.choices?.length === 0 && packet.usage) continue
    const choice = packet.choices?.[0]
    if (!choice || choice.index !== 0 || packet.choices.length !== 1 || finish)
      throw new FaultError('STREAM_INTERRUPTED')
    const delta = choice.delta ?? {}
    if (delta.content) {
      if (typeof delta.content !== 'string') throw new FaultError('INVALID_JSON')
      text += delta.content
      req.onText?.(delta.content)
    }
    for (const call of delta.tool_calls ?? []) {
      if (!Number.isInteger(call.index) || call.index < 0 || call.index > 1)
        throw new FaultError('UNEXPECTED_TOOL_SEQUENCE')
      const f = fragments.get(call.index) ?? { id: '', name: '', args: '' }
      if (call.id && f.id && call.id !== f.id) throw new FaultError('DUPLICATE_CALL_ID')
      if (call.id) f.id = call.id
      f.name += call.function?.name ?? ''
      f.args += call.function?.arguments ?? ''
      fragments.set(call.index, f)
    }
    if (choice.finish_reason) finish = choice.finish_reason
  }
  req.signal?.throwIfAborted()
  if (finish === 'length') throw new FaultError('STREAM_TRUNCATED')
  if (finish !== 'stop' && finish !== 'tool_calls') throw new FaultError('STREAM_INTERRUPTED')
  const toolCalls: ToolCall[] = []
  for (let i = 0; i < fragments.size; i++) {
    const f = fragments.get(i)
    if (!f?.id || !f.name) throw new FaultError('UNEXPECTED_TOOL_SEQUENCE')
    try {
      toolCalls.push({ id: f.id, name: f.name, arguments: JSON.parse(f.args) })
    } catch {
      throw new FaultError('INVALID_TOOL_ARGUMENTS')
    }
  }
  if ((finish === 'tool_calls') !== !!toolCalls.length)
    throw new FaultError('UNEXPECTED_TOOL_SEQUENCE')
  return {
    model,
    finishReason: toolCalls.length ? 'toolCalls' : 'stop',
    message: { role: 'assistant', content: text, ...(toolCalls.length ? { toolCalls } : {}) },
  }
}

export function localSession(send: Transport): ProviderSession {
  return {
    providerId: localId,
    model,
    async chat(req) {
      const stream = await send(completionRequest(req), req.signal)
      return readCompletion(stream, req)
    },
  }
}
