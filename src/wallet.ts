import { FaultError } from './diagnostics.ts'
import { AiConnect, type ConnectionState, type ProviderSession } from '@tensorpass/aiconnect'
import type { Provider } from './run.ts'
export function family(name: string): Provider | undefined {
  if (/^(chatgpt|openai)(\b|$)/i.test(name)) return 'ChatGPT'
  if (/^(claude|anthropic)(\b|$)/i.test(name)) return 'Claude'
  if (/^(gemini|google)(\b|$)/i.test(name)) return 'Gemini'
}
export function identify(state?: ConnectionState) {
  if (state?.status === 'connected' && !state.account) return family(state.providerName)
}
export function walletSession(client: AiConnect): ProviderSession {
  const initial = client.state
  if (initial.status !== 'connected' || !identify(initial)) throw Error('Unsupported wallet')
  const session = initial.session
  return {
    providerId: session.providerId,
    model: session.model,
    async chat(req) {
      if (client.state !== initial)
        throw new FaultError(
          client.state.status === 'connected' ? 'WALLET_CHANGED' : 'WALLET_DISCONNECTED',
        )
      let switched = false
      const result = await session.chat({
        ...req,
        onStart: (info) => {
          if (family(info.providerName) !== identify(initial)) switched = true
          else req.onStart?.(info)
        },
      })
      if (switched || client.state !== initial)
        throw new FaultError(
          client.state.status === 'connected' ? 'WALLET_CHANGED' : 'WALLET_DISCONNECTED',
        )
      return result
    },
  }
}
