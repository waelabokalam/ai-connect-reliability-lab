import type { Plugin } from 'vite'
import { withLocalModel } from './runtime.ts'
import { cases, measure, type Case } from './measure.ts'

// Development only. No user-supplied prompts, model URLs, commands or file access.
export function localInference(): Plugin {
  let busy = false
  return {
    name: 'local-inference',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== '/__lab/infer') return next()
        const host = '127.0.0.1:5174'
        const id = req.headers['x-lab-case'] as Case
        if (
          req.method !== 'POST' ||
          req.headers.host !== host ||
          req.headers.origin !== 'http://' + host ||
          !cases.includes(id)
        ) {
          res.writeHead(403).end()
          return
        }
        if (busy) {
          res.writeHead(409).end()
          return
        }
        busy = true
        const control = new AbortController()
        res.on('close', () => control.abort())
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
        const emit = (event: object) => {
          if (!control.signal.aborted) res.write(JSON.stringify(event) + '\n')
        }
        emit({ message: 'Starting local Qwen…' })
        try {
          const sample = await withLocalModel(
            (session) => measure(session, id, (message) => emit({ message }), control.signal),
            control.signal,
          )
          emit({ sample })
        } catch {
          emit({ error: 'Local inference stopped. Check model setup and available memory.' })
        } finally {
          res.end()
          busy = false
        }
      })
    },
  }
}
