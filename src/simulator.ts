import type { ProviderSession } from '@tensorpass/aiconnect'
import { scriptedReport } from './investigation.ts'
import { steps } from './mcp.ts'
import { FaultError } from './diagnostics.ts'
import type { Fault } from './run.ts'
export const profiles = ['Sequential', 'Batched', 'Tool-first'] as const
export type Profile = (typeof profiles)[number]
export function simulate(
  profile: Profile,
  delay: (ms: number) => Promise<void>,
  trigger: (fault: Fault) => boolean,
): ProviderSession {
  return {
    providerId: 'offline',
    model: 'script',
    chat: async ({ messages, onText, onStart }) => {
      const results = messages.filter((m) => m.role === 'tool')
      await delay(180)
      onStart?.({ providerName: 'Simulation', model: 'script' })
      if (trigger('Rate limit')) throw new FaultError('PROVIDER_RATE_LIMIT')
      if (results.length < 2) {
        const content =
          profile === 'Tool-first'
            ? ''
            : results.length
              ? 'Checking line amounts…'
              : 'Reading invoice…'
        await delay(210)
        if (content) onText?.(content)
        await delay(420)
        const names = profile === 'Batched' ? steps : [steps[results.length]]
        return {
          model: 'script',
          finishReason: 'toolCalls',
          message: {
            role: 'assistant',
            content,
            toolCalls: names.map((name) => ({
              name,
              id: 'script-' + name,
              arguments: { scope: 'current' },
            })),
          },
        }
      }
      function result(name: string) {
        const raw = String(results.find((m) => m.name === name)?.content)
        return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
      }
      const report = scriptedReport(result('read_invoice'), result('validate_invoice'))
      const text = JSON.stringify(report)
      const content = trigger('Invalid JSON') ? text.slice(0, -1) : text
      for (const chunk of content.match(/.{1,18}/g) ?? []) {
        await delay(175)
        onText?.(chunk)
        if (trigger('Disconnect')) throw new FaultError('STREAM_INTERRUPTED')
      }
      return { model: 'script', finishReason: 'stop', message: { role: 'assistant', content } }
    },
  }
}
