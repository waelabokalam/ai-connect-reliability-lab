import { failureCodeOf, GuardStop, type FinishReason } from '@tensorpass/aiconnect'
import type { Step } from './mcp.ts'

export const problems = {
  MODEL_CHANGED: 'Unexpected local model',
  PROVIDER_RATE_LIMIT: 'Account rate limit',
  PROVIDER_UNAVAILABLE: 'Provider unavailable',
  STREAM_INTERRUPTED: 'Disconnected mid-answer',
  STREAM_TRUNCATED: 'Answer cut at token limit',
  CONTENT_FILTER: 'Provider filtered response',
  CANCELLED: 'Cancelled by reviewer',
  DEADLINE: 'Run deadline exceeded',
  WALLET_DISCONNECTED: 'Wallet disconnected',
  WALLET_CHANGED: 'Wallet provider or session changed',
  MCP_TIMEOUT: 'MCP timeout before execution',
  MCP_FAILED: 'MCP request failed',
  RESULT_LOST: 'Validation committed · response lost',
  INVALID_TOOL_ARGUMENTS: 'Invalid tool arguments',
  UNEXPECTED_TOOL_SEQUENCE: 'Unexpected or repeated tool call',
  DUPLICATE_CALL_ID: 'Missing or duplicate call ID',
  MISSING_TOOLS: 'Answer arrived before both tools',
  INVALID_JSON: 'Malformed JSON',
  SCHEMA_VIOLATION: 'Invalid report structure',
  VALIDATOR_DISAGREEMENT: 'Answer conflicts with validation',
  UNSUPPORTED_EVIDENCE: 'Citation does not support this finding',
  UNSUPPORTED_HYPOTHESIS: 'Hypothesis failed independent checks',
  GUARD_STOP: 'SDK guard stopped the conversation',
  SESSION_ERROR: 'Unclassified session error',
}
export type Failure = keyof typeof problems
export class FaultError extends Error {
  readonly code: Failure
  constructor(code: Failure) {
    super(problems[code])
    this.code = code
  }
}
export function classify(error: unknown): Failure {
  if (error instanceof FaultError) return error.code
  if (error instanceof GuardStop) return 'GUARD_STOP'
  const code = failureCodeOf(error)
  switch (code) {
    case 'account_limit':
    case 'site_daily_limit':
    case 'plan_budget_spent':
      return 'PROVIDER_RATE_LIMIT'
    case 'account_signed_out':
    case 'account_removed':
    case 'site_not_connected':
    case 'wallet_locked':
    case 'no_account':
      return 'WALLET_DISCONNECTED'
    case 'site_tools_failed':
      return 'MCP_FAILED'
    case 'provider_down':
    case 'provider_unreachable':
    case 'model_unavailable':
      return 'PROVIDER_UNAVAILABLE'
    case 'answer_interrupted':
    case 'wallet_stopped':
    case 'answer_stopped':
      return 'STREAM_INTERRUPTED'
    case 'provider_refused':
      return 'CONTENT_FILTER'
  }
  if (error && typeof error === 'object' && 'status' in error && error.status === 429)
    return 'PROVIDER_RATE_LIMIT'
  return 'SESSION_ERROR'
}
export type Turn = {
  start: number
  end?: number
  finish?: FinishReason
  tools: (Step | 'unknown')[]
  deltas: number
  firstEvent?: number
  firstText?: number
  model?: string
}
export type Attempt = {
  attempt: number
  start: number
  end?: number
  turns: Turn[]
  failure?: Failure
  valid?: boolean
  receipt?: 'lost' | 'reused' | 'delivered'
  executions: number
  hits: number
}
