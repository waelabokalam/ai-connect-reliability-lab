import { providers, type Provider, type Target, type Run } from './run.ts'
export type Runs = Partial<Record<Target, Run>>
export function route(runs: Runs, available: Provider[]) {
  return providers
    .map((provider) => {
      const r = runs[provider]
      const active = available.includes(provider)
      const compatible = r && !!r.options.session && r.options.provider === provider
      const eligible =
        active &&
        compatible &&
        r.status === 'complete' &&
        r.valid &&
        r.accuracy === 100 &&
        r.ttft !== undefined
      const reason = !active
        ? 'Unavailable'
        : !compatible
          ? 'No sample'
          : r.status !== 'complete'
            ? 'Incomplete task'
            : !r.valid || r.accuracy !== 100
              ? 'Tool or schema failure'
              : r.ttft === undefined
                ? 'No streaming text'
                : r.ttft + ' ms · ' + r.attempt + ' attempt' + (r.attempt === 1 ? '' : 's')
      return {
        provider,
        reason,
        eligible: !!eligible,
        rank: eligible ? [r.attempt, r.ttft!] : [Infinity, Infinity],
      }
    })
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1])
}
