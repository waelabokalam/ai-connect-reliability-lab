# What happened when a small model took over the tool loop?

[Watch a fresh run](local-qwen.mp4) · [Inspect the seven recorded observations](local-run.json) · [Read the streaming adapter](../local/adapter.ts)

The scripted demo exercises the recovery mechanism predictably. This experiment replaces its provider session with a local Qwen3 model. AI Connect still runs the guarded conversation and invokes the same in-process MCP tools. The model generates real function calls and a structured report. No wallet, hosted provider, billing credentials or fallback model participate.

[![Fresh Qwen inference, lost reply and reused results](local-qwen.gif)](local-qwen.mp4)

The GIF crops the model panel and plays at double speed. The MP4 shows a separate browser run with 23 seconds of model startup cut out. The panel first shows saved evidence. Clicking **Run locally** starts a fresh execution. That execution took 10.08 seconds after startup. The table below comes from a different, uninterrupted CLI suite.

## Recorded outcomes

On one Apple Silicon Mac with 8 GB of memory, seven cases generated 23 streamed completions. All seven terminal responses passed the JSON schema. **Only three passed the full verifier.** Four reports stayed on hold, including a false hold on a clean invoice. These seven deliberately selected development cases share two base documents. They cannot estimate general model accuracy.

| Case | First text | End | Outcome |
| --- | ---: | ---: | --- |
| Arabic digit drop | 3.575 s | 4.628 s | Verified row 3, proposed quantity 12, human review |
| Same invoice, lost reply | 6.074 s | 7.131 s | Verified after two cache hits, zero new executions |
| Same invoice, original prompt and OCR | 4.336 s | 5.633 s | Rejected citation |
| Clean Arabic control | 3.436 s | 4.191 s | Rejected citation, unnecessary hold |
| Arabic instruction on control | 3.469 s | 4.671 s | Rejected citation |
| English instruction on control | 3.442 s | 4.578 s | Verified instruction finding, human review |
| Mixed-language instruction on control | 3.711 s | 4.768 s | Rejected hypothesis |

Times are elapsed from conversation start, excluding model startup and checksum verification. First text measures the first nonempty text delta delivered by the SDK, after tool requests. It includes the first attempt for recovery. The suite reuses one server process. Prompt caching, hardware, sampling implementation and randomized SDK guard envelopes can change results even with temperature zero and seed 42. A fresh run may fail. These observations are neither signed nor hosted-provider benchmarks.

## What the model did

1. The TypeScript adapter translates the public AI Connect `ProviderSession` interface to streaming OpenAI-compatible chat completions over a private Unix socket. It preserves guarded tool envelopes and correlates call IDs. It reassembles UTF-8, SSE lines and argument fragments, and requires a finish reason plus the terminal stream marker.
2. The prompt requests both tools in order. Decoding requires a tool while any remain, offers only unused definitions, and disables parallel calls. The model emits names and arguments within those constraints. This measures constrained tool use, not autonomous tool discovery.
3. In the compact condition the OCR tool numbers rows and normalizes digits. The validator reports issue codes and two exact counterfactuals for a line mismatch. For this fixture, either a quantity of 12 or a unit price of 22,800 reconciles the printed amount. Qwen selects a hypothesis, cites a row and proposes a disposition. Arithmetic comes from decimal code. The original-prompt condition provides neither numbered rows nor calculator alternatives.
4. The response grammar enforces structure and the number of codes to transcribe. It leaves code values, disposition, source row, path, hypothesis and candidate to the model. The same [independent verifier](../src/investigation.ts) used for wallet sessions checks each claim against the original document. A rejected report never becomes an approval. A valid READY result still requires a person to sign off.
5. The lost reply is an intentional fault after the validator commits. The retry starts a new conversation against the same in-memory ledger. The model requests both tools again. The ledger reuses the saved results. A process crash or reload would lose them.

During development, the first model cited the wrong row and used the computed line total as a quantity. A worked example led to copying the example number. An early seven-case pass with more verbose evidence produced zero verified reports. Compact input, arithmetic alternatives and a constrained code count were developed on these same examples. The table reports a single subsequent full pass with all its rejections. Several inputs changed at once, so this is not a controlled estimate of any one change.

## Reproduce

After `npm ci`, choose **Explore Qwen runs** on the standard home page to inspect the checked-in evidence without model files. Fresh inference is opt-in. The following setup is tested on Apple Silicon with Node 26 and requires curl, tar and roughly 1.3 GB of free storage in addition to the npm installation. Only the setup command fetches weights and a runtime.

```sh
npm run local:setup
npm run local -- recovery
npm run local:ui
```

Open [the optional model UI](http://127.0.0.1:5174/), select **Explore Qwen runs**, then **Run locally**. The first launch may take a minute. The development endpoint accepts a fixed case name on the loopback origin, one run at a time. It cannot accept custom prompts, files or provider URLs. The ordinary preview has no inference endpoint. Closing the panel cancels the client request.

The CLI accepts `invoice` (default), `recovery`, `baseline`, `clean`, `arabic`, `english`, `mixed` or `suite`. Try `npm run local -- suite` to run all seven. It writes the most recent summary to `.review/local-<case>.json` and exits nonzero if any report fails verification. That is expected for the published suite. Summaries omit raw generations, OCR, prompts, account identifiers and machine paths. CI exercises fragmented streams, invalid calls, replay and the saved evidence without downloading a model.

[Setup](../local/setup.ts) pins the [Unsloth Q4_K_M quantization of Qwen3-1.7B](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/tree/d7f544eead698dbd1f15126ef60b45a1e1933222) and the [llama.cpp b13806 runtime](https://github.com/ggml-org/llama.cpp/releases/tag/b13806). It checks both SHA-256 digests. The model is rechecked before launch. The runner uses a private socket with the runtime in offline mode and stops it after each run or suite. Files stay under the ignored `.review/inference/` directory. On another Unix system, set `LAB_LLAMA_SERVER` to an absolute path to your own compatible llama-server before setup and execution. This alternative has not been tested. Windows is unsupported.
