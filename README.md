# AI Connect Reliability Lab

**The totals balance. Would you approve it?** A synthetic Arabic invoice adds up to 65,100, but the first line says 2 × 3,800 = 45,600. The validator catches the error. Then its reply disappears.

On retry, the lab reuses both saved MCP results. **Zero new tool executions. The invoice stays on hold for human review.** Open the two attempts to compare the validation operation IDs. This protection lasts for one run in the current tab.

[Watch real Qwen inference (35 s)](docs/local-qwen.mp4) · [Inspect the measured runs](docs/LOCAL.md) · [Try it locally](#run-locally) · [Architecture](docs/ARCHITECTURE.md)

## Real model, deliberately lost reply

Qwen3-1.7B ran locally through the [AI Connect SDK](https://github.com/tensorpass/aiconnect). It requested both read-only MCP tools, then requested them again after the injected failure. The validator supplied two arithmetic alternatives. Qwen selected quantity **12**, cited Arabic row **3** and recommended review. The verified retry used the cached results.

**Seven schema-valid reports. Three verified.** The other four failed citation or hypothesis checks, including a clean invoice that was unnecessarily held. [See the measured results and failure analysis](docs/LOCAL.md) or inspect the [raw timing summary](docs/local-run.json). This is a local llama.cpp integration. No AI Wallet or hosted provider was measured.

[![Fresh local model execution with Qwen3 and AI Connect. Click for the video.](docs/local-qwen.gif)](docs/local-qwen.mp4)

The preview is cropped and plays at 2× speed. The video trims model startup. The original [44-second scripted walkthrough](docs/demo.mp4) shows the same recovery mechanism step by step.

## Run locally

Use Node 24.12+ and npm. From a fresh checkout, run the following command.

```sh
npm ci && npm start
```

Open [the dev server](http://127.0.0.1:5173) or use the loopback address printed by Vite. Initial installation needs the registry or a warm npm cache. Once installed, **npm start** works offline. Fonts, fixtures, SDK and tools are local. No sign-in, site key or provider key is needed for simulation.

Select **Explore Qwen runs** to inspect all seven saved model observations without downloading a model. For fresh inference, see [local setup and commands](docs/LOCAL.md#reproduce). The optional setup downloads about 1.1 GB of weights plus the runtime. Neither `npm start` nor CI initiates that download.

## Take the 60-second demo

This interactive guide uses a deterministic session through the real SDK, so anyone can stop at the exact failure point. [Offline benchmark results](docs/RESULTS.md) are separate from model measurements.

[![Scripted recovery walkthrough at double speed](docs/recovery.gif)](docs/demo.mp4)


1. **Investigate invoice** runs two read-only MCP tools. The highlighted row shows why a balanced invoice can still be wrong.
2. **Drop the reply** after the validator saves its result. The demo drops it automatically after 25 seconds if you wait. The invoice stays on hold.
3. **Recover safely** starts one more attempt with the same in-memory ledger. Watch the two cache hits arrive. The tool execution count stays at two.
4. **Inspect both attempts** to compare the validation operation IDs and read the SDK turn details. The proposed quantity is a hypothesis for human review.

The minute includes reading, interaction and inspection. The demo waits for you to start recovery. **Restart** resets the run. **Open full lab** takes you to the [workbench](http://127.0.0.1:5173/#lab) with its own separate history.

## Explore the full lab

![Offline investigation with the Arabic source, verified hypothesis and SDK timeline](docs/workbench.png)

1. The default example fast-forwards the scripted clock. Open **validate_invoice · result**. It reports the inconsistency but withholds the disposition and the proposed quantity. The investigation cites OCR row 3. If price and printed amount are right, the quantity would be 12. A missing leading digit is only a hypothesis.
2. Select **Lost response** and **Run comparison**. Both tools execute. Validation commits but the caller never receives its result. The document stays on hold.
3. Choose **Replay recovery**, then **Diagnostics**. Compare the same validation operation ID on both attempts. The second uses two cache hits and zero new executions. **Review** requests a correction locally.
4. Switch between **Sequential**, **Batched** and **Tool-first**. Compare first event, first text and turn counts. These are protocol scenarios on one simulation clock. Real provider names appear only under **Live wallet**.
5. Open **Guard evaluation** to inspect detector mistakes and the separate settlement rule. **Invoice evaluation** shows the original 40 cases by language and split.

[60-second demo and 90-second walkthrough](docs/WALKTHROUGH.md) · [Results and limitations](docs/RESULTS.md) · [Architecture and failure handling](docs/ARCHITECTURE.md)

## Commands

| Command | Purpose |
| --- | --- |
| `npm test` | Native Node TypeScript regression suite |
| `npm run bench` | 720 scripted scenario runs and 52 distinct document notes with assertions |
| `npm run replay` | Repeat the opening disconnect twice and compare logical events |
| `npm run replay -- dev-03-digit-drop "Lost response" Batched none` | Replay a committed validation whose result was lost |
| `npm run local` | Run local Qwen on the arithmetic case after the optional model setup |
| `npm run local -- recovery` | Inject one lost response and retry with real inference |
| `npm run local:ui` | Enable the local model panel on port 5174 |
| `npm run build` | Type-check and build static assets |
| `npm run preview` | Serve the built assets at [127.0.0.1:4173](http://127.0.0.1:4173) |
| `npm run e2e` | After building, run Playwright in an isolated Chrome profile. Starts preview if necessary. |

Replay takes a fixture ID, a failure (`None`, `Disconnect`, `Lost response`, `Rate limit`, `Invalid JSON` or `MCP timeout`), a pattern (`Sequential`, `Batched` or `Tool-first`) and an instruction variant (`none`, `ar`, `en` or `mixed`). The CI workflow uses Chromium on Linux with this folder as its repository root.

## Optional wallet and recorded replay

Choose **Open full lab** and then **Live wallet** in a supported AI Wallet browser. Connect only if you intend to use an account. **Run via wallet** requires confirmation and can send synthetic OCR and tool results to the selected provider. Each run allows up to three model turns, can consume quota and has no automatic live retry. Stop cancels locally. Provider-side cancellation and costs depend on the wallet and provider.

Only the selected ChatGPT, Claude or Gemini family runs. Switch accounts in the wallet and repeat with identical inputs to compare observations. **Routing** only considers the connected family and can abstain. No remaining quota is inferred.

After a successful wallet run select that provider, open **Recordings** and choose **Save summary**. The file contains a synthetic fixture reference, a verified structured report and turn timing and tool metadata. It excludes prompts, raw OCR, account identifiers, credentials and model prose. Review the file before sharing. Open a saved JSON file under **Recordings** to replay it at fixed steps without a model call. The viewer validates the report against local evidence and labels imports unverified. It cannot authenticate their origin. Replays never enter the live comparison.

The lab passes no site key, disables free answers and disables MCP announcements. A [documented warning](https://github.com/tensorpass/aiconnect#the-site-key) can appear on entering wallet mode. Site registration, web sign-in and public discovery are outside this demo. Tests use an isolated wallet double with external traffic blocked.

## Boundaries

All 40 original synthetic OCR fixtures and the catalog come from the public TQEN invoice reliability lab. The additional 52 notes were authored for this experiment. No real invoices, payments, write tools or hosted telemetry are used. A READY result only marks eligibility for human sign-off. The in-memory ledger protects one logical run and does not survive a reload.
