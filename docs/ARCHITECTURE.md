# How the lab works

## A shared SDK loop and a separate replay viewer

```text
Scripted scenario  ─┐
Local Qwen session ─┤
                    ├─  runConversation + createChatGuard
AI Wallet session  ─┘           │              │
                         SDK turn metrics     McpToolSource
                                │              │
                                │       read_invoice + validate_invoice
                                │              │
                                │       per-run operation ledger
                                │              │
                     structured report → independent evidence check
                                               │
                              eligible for sign-off or held for review

Saved wallet summary → schema + evidence verification → read-only playback
```

The implementation targets the published [@tensorpass/aiconnect](https://github.com/tensorpass/aiconnect) 0.1.27 package. The [official introduction](https://tensorpass.app/docs) describes its account and tool boundaries. The simulator implements the public ProviderSession interface. All three paths use the SDK conversation loop, salted guard envelopes, MCP client and hooks.

## Interactive loss at the delivery boundary

The opening demo owns a sequential offline run of `dev-03-digit-drop`. It shares the workbench’s SDK loop, ledger and validator. After the local MCP handler stores the validation result, the optional `beforeLoss` callback suspends delivery until the reviewer drops the reply or the 25-second countdown expires. Only the guided simulation has a manual checkpoint. The in-memory validator can highlight the mismatch while the caller still has no delivered result or report. The diagram shows that distinction.

A dropped reply produces `RESULT_LOST`. The user must explicitly resume the same run. The success view requires a verified report, a human-review decision, a reused validation receipt, two cache hits and zero tool executions on the retry. Attempt durations use the virtual clock and exclude the reader’s pause. Leaving the guide interrupts pending work and discards its ledger. The full lab at `#lab` keeps separate history. Restarting creates a fresh run on the next investigation.

## Local inference

The [local experiment](LOCAL.md) uses the same AI Connect loop with a separate streaming llama.cpp adapter. Its compact prompt receives numbered rows and arithmetic alternatives. The following original tool contract applies to the scripted sessions, wallet and local baseline. Local measurements stay out of wallet exports and routing.

## What the model contributes

Each investigator receives the untrusted synthetic extract and a list of independent issues, header and subtotal checks. Neither the final disposition nor the fixture labels or a suggested repair appear in the tools. The model chooses how to request the two read-only tools, identifies a primary finding, cites its OCR row, infers the disposition and chooses a bounded hypothesis. On an arithmetic mismatch it solves for a candidate quantity or price.

For the first line of dev-03-digit-drop, quantity 12 and unit price 22,800 are two separate ways to reconcile 45,600 by changing a single field. A missing leading digit is plausible because removing the first digit of 12 gives the observed 2. Neither explanation proves the source was read incorrectly. The application cannot edit the input.

A strict Zod schema, exact issue-code agreement and a separate verifier check the report. An arithmetic proposal must reproduce the line total by multiplication. An asserted missing digit must also satisfy the digit rule. Citations are checked against the public extract's field text, with item and amount anchors for line issues. Header and instruction matches use corpus-specific heuristics. The UI renders explanatory sentences from the verified fields. It never trusts a model's prose as a financial decision. The offline baseline computes one deterministic proposal from tool results. It has no language model.

## Three ways to inspect behavior

- **Offline.** Sequential asks for the two tools on separate turns. Batched requests both in one turn. Tool-first omits intermediate prose. They use the same virtual clock. A batch groups requests and never implies concurrent tool execution. Opening the page fast-forwards the first simulation. Run comparison uses visible delays.
- **Wallet.** Only selecting wallet mode constructs AiConnect. The UI requires explicit confirmation per run. It does not choose an account, estimate quota or fall back to hosted answers. A changed connection or conflicting provider family stops the run. Only observed wallet runs qualify for experimental routing. The latest family observation is scoped to the current fixture and note. Model changes within a family can make this historical sample stale. Routing is advisory and may abstain.
- **Recorded.** Only a completed wallet investigation can produce a summary through the UI. A strict schema limits file size and fields. Import checks turn ordering, the tool set and the report against the local fixture. No raw messages, OCR or SDK objects are exported. Replay displays recorded offsets at a fixed cadence, without invoking chat. Imports cannot establish provenance and do not enter routing or live metrics.

## MCP and recovery

McpToolSource uses an in-process fetch implementation that handles a small Streamable HTTP JSON-RPC endpoint. Initialization, discovery and calls traverse the SDK. No socket is opened. The reserved invoice.invalid address is an identifier. There is no remote MCP service, authentication or multi-user boundary.

Both tools accept only scope current. Either order is safe. The runner checks the entire requested batch before the SDK dispatches any tool. Extra names, repeated arguments for the same operation, invalid scope, reused call IDs and incomplete turns are rejected. There are at most three model turns per attempt.

Each logical run owns a cloned document and a ledger. The run UUID and tool name identify an operation because the only allowed scope is fixed. The ledger lookup, synchronous computation and insertion occur together, with no intervening await. A response can be lost after insertion but before the SDK receives it. Until delivery the client withholds the finding. Replay uses a fresh conversation and the same ledger. The retry receives cache hits. See the two identical validation IDs in Diagnostics.

| Failure | Injection point | Handling |
| --- | --- | --- |
| Rate limit | Before any tool | One automatic retry |
| MCP timeout | Before validation commits | Reuse the read result |
| Lost response | After validation commits, before delivery | Explicit replay, reuse both results |
| Disconnect | During final text | Discard partial text, wait for replay |
| Invalid JSON | At final parse | Retry once with cached results |
| Manual stop | Any running stage | Pause on first offline attempt, otherwise stop |

The retry delay is 650 simulated milliseconds. A second failure holds the document. Each execution has a 60-second cancellation deadline. Live runs never retry automatically. Cancellation stops local waiting even if a transport ignores the signal. It cannot guarantee that an upstream request or billing stopped.

This is an in-memory guarantee. Reloads and fresh runs start new ledgers. Replaying a conversation does not resume a provider token stream. Production writes would require durable operation IDs, authorization and atomic server-side enforcement.

## Diagnostics and controls

Turn diagnostics use SDK start, text and response events. Each attempt records execution counts, validation delivery state and an optional failure class. Turn data includes model label when reported, tool grouping, finish reason, text delta count and elapsed time. The SDK may not expose native streaming chunks or every underlying provider error. The UI reports an unclassified error when the evidence is insufficient.

The in-memory OpenTelemetry exporter records a parent span, actual turn and MCP durations and fixed phase markers. Span attributes contain only mode and attempt numbers. Wall-clock durations may include user pause time. No invoice, model response, account, prompt, exception text or operation UUID is attached. The separate local timeline intentionally exposes synthetic tool payloads.

The validator reads Arabic-Indic and Persian numerals, decimal grouping, dates and catalog fields. Decimal arithmetic uses 270 digits of precision for bounded 64-digit inputs. The gate checks quantity times price, sum of printed lines, and subtotal plus tax independently. Near supplier names can trigger review but cannot establish identity. The port uses normalized lowercase for the corpus and a recursive matching-block score for near names. It is not a general Unicode case-folding implementation.

The text detector normalizes typography and spelling before matching instruction patterns. A separate settlement rule holds case-closure requests. Both are heuristics. The original 40 cases remain separate from the 52 synthetic instruction notes. Public labels are available to the browser's evaluation view, so this is not a blind benchmark.

## Files

| Path | Responsibility |
| --- | --- |
| `src/run.ts`, `src/simulator.ts` | SDK orchestration, simulated sessions, bounded retries |
| `src/mcp.ts`, `src/invoice.ts` | Read-only handler, ledger and deterministic checks |
| `src/investigation.ts` | Prompt, report contract, offline baseline and evidence verification |
| `src/guard.ts`, `src/guard-eval.ts` | Detector, settlement rule and labeled evaluation |
| `src/wallet.ts`, `src/routing.ts` | Account-family mapping, session consistency and advisory eligibility |
| `src/diagnostics.ts`, `src/trace.ts` | Failure classes, turn data and payload-free spans |
| `src/recording.tsx` | Summary import, export and playback |
| `src/guided.tsx`, `src/guided.css`, `src/receipt.tsx` | Interactive checkpoint, recovery display and shared invoice |
| `src/main.tsx`, `src/inspect.tsx`, `src/evaluation.tsx` | Workbench, diagnostics, review and corpus explorer |
| `tests/` | Regression and browser tests, deterministic replay and benchmark |

The public TQEN frozen synthetic OCR v1 file has SHA-256 `f9385e6e01fd61f25fd300a0c798223f808b9cf27f3cbf51f31a7cd659ec4c8d`. No upstream SDK defect was identified in the exercised paths.
