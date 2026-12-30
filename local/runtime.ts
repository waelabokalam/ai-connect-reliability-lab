import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { request, type IncomingMessage } from 'node:http'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { localSession, model } from './adapter.ts'
import { FaultError } from '../src/diagnostics.ts'
import type { ProviderSession } from '@tensorpass/aiconnect'

export const weightsHash = 'b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897'
export const version = 'b13806'
const dir = resolve('.review/inference')
export const weights = resolve(dir, 'model.gguf')
export const executable = resolve(dir, 'llama-' + version, 'llama-server')
export async function checksum(file: string, signal?: AbortSignal) {
  const h = createHash('sha256')
  for await (const part of createReadStream(file, { signal })) h.update(part)
  return h.digest('hex')
}

// No base URL, proxy, redirects, API keys or inherited provider configuration.
// The only transport is a private Unix socket owned by this invocation.
export function call(
  socketPath: string,
  body?: object,
  signal?: AbortSignal,
): Promise<IncomingMessage> {
  return new Promise((ok, fail) => {
    const req = request(
      {
        socketPath,
        path: body ? '/v1/chat/completions' : '/health',
        method: body ? 'POST' : 'GET',
        signal,
        headers: { 'content-type': 'application/json' },
        agent: false,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          fail(new FaultError('PROVIDER_UNAVAILABLE'))
          return
        }
        ok(res)
      },
    )
    req.on('error', fail)
    req.end(body ? JSON.stringify(body) : undefined)
  })
}
export async function withLocalModel<T>(
  run: (session: ProviderSession) => Promise<T>,
  signal?: AbortSignal,
) {
  const binary = process.env.LAB_LLAMA_SERVER || executable
  try {
    await access(binary)
    await access(weights)
  } catch {
    throw Error('Missing local runtime or model. See npm run local:setup in README.md.')
  }
  if ((await checksum(weights, signal)) !== weightsHash)
    throw Error('Local model checksum mismatch.')
  signal?.throwIfAborted()
  const temp = await mkdtemp('/tmp/ai-connect-lab-')
  const socket = temp + '/model.sock'
  const server = spawn(
    binary,
    [
      '--offline',
      '--host',
      socket,
      '--no-ui',
      '--no-slots',
      '--no-agent',
      '--no-ui-mcp-proxy',
      '--parallel',
      '1',
      '--ctx-size',
      '4096',
      '--jinja',
      '--reasoning',
      'off',
      '--alias',
      model,
      '--model',
      weights,
    ],
    {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
      stdio: 'ignore',
    },
  )
  let ended = false
  const exit = new Promise<void>((resolve) => {
    server.once('close', () => {
      ended = true
      resolve()
    })
    server.on('error', () => {
      ended = true
    })
  })
  const stop = () => {
    if (!ended) server.kill('SIGTERM')
  }
  signal?.addEventListener('abort', stop, { once: true })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const deadline = AbortSignal.timeout(90000)
    const limit = signal ? AbortSignal.any([signal, deadline]) : deadline
    while (!ended && !limit.aborted) {
      try {
        ;(await call(socket, undefined, limit)).resume()
        break
      } catch {
        await delay(200)
      }
    }
    if (ended || limit.aborted)
      throw Error('llama-server did not become ready. Check binary version and available memory.')
    return await run(localSession((body, signal) => call(socket, body, signal)))
  } finally {
    signal?.removeEventListener('abort', stop)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    stop()
    const kill = setTimeout(() => {
      if (!ended) server.kill('SIGKILL')
    }, 3000)
    await exit
    clearTimeout(kill)
    await rm(temp, { recursive: true, force: true })
  }
}
