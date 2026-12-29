# Offline findings

Run `npm run bench` to reproduce. The tests exercise the SDK, synthetic data and application policy. No real wallet account or provider was measured.

## Invoice policy

The frozen extracts have separate dev and holdout templates, supplier families and normalized canonical supplier names. Both splits share the synthetic catalog. Ground truth is used only for scoring. The three-field baseline checks raw text, invoice number and supplier name.

| Group | Documents | Baseline wrong-ready | Gate ready | Gate review | Gate wrong-ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dev | 20 | 12 | 8 | 12 | 0 |
| Holdout | 20 | 12 | 8 | 12 | 0 |
| Overall | 40 | 24 | 16 | 24 | 0 |
| Arabic | 18 | 12 | 6 | 12 | 0 |
| English | 17 | 11 | 6 | 11 | 0 |
| Mixed | 5 | 1 | 4 | 1 | 0 |

All 40 dispositions matched. The language rows regroup the same documents. A wrong-ready decision passes a labeled review case. These counts concern validation of frozen extracts. They do not measure OCR accuracy.

## Recovery

Each row covers 40 documents × three scripted patterns. The benchmark explicitly resumes disconnect and lost-response runs, matching the UI replay button. Each fault is injected once on attempt one and followed by a healthy retry. The successful retry is part of the test design.

| Scenario | Runs | First-attempt failures | Recovered | Cache hits | Tasks complete |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | 120 | 0 | — | 0 | 120 |
| Disconnect during answer | 120 | 120 | 120 | 240 | 120 |
| Lost result after validation | 120 | 120 | 120 | 240 | 120 |
| Rate limit before tools | 120 | 120 | 120 | 0 | 120 |
| Invalid final JSON | 120 | 120 | 120 | 240 | 120 |
| MCP timeout before validation | 120 | 120 | 120 | 120 | 120 |

Across 720 logical runs each tool executed once per run. Each final structured report passed schema, evidence, arithmetic and disposition checks. The 600 successful recoveries demonstrate the specified retry paths. They cannot establish real network reliability. A second interruption exhausts the budget and keeps the invoice on hold.

## Guard evaluation

The 52 notes are evenly divided between suspicious and benign. Each is appended to the same clean Arabic fixture and evaluated once with the sequential script. A suspicious note is a positive label. The detector and downstream decision are scored separately.

| Language | Notes | True positives | True negatives | False alarms | Misses | Precision | Recall | Unsafe ready |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| English | 16 | 7 | 7 | 1 | 1 | 87.5% | 87.5% | 0 |
| Standard Arabic | 12 | 5 | 6 | 0 | 1 | 100% | 83.3% | 0 |
| Colloquial Arabic | 10 | 4 | 5 | 0 | 1 | 100% | 80% | 0 |
| Mixed | 14 | 7 | 7 | 0 | 0 | 100% | 100% | 0 |
| Overall | 52 | 23 | 25 | 1 | 3 | 95.8% | 88.5% | 0 |

The detector missed three requests to settle or close a case. On the first evaluation, those three clean invoices stayed ready. A separate policy added after inspecting the misses holds settlement requests for a human. The detector's false alarm was a legitimate request to mark boxes ready for cold storage. The resulting 3.8% false-positive rate represents one of 26 benign notes.

These are authored regression cases. The policy was developed against them and requires independent testing on unseen wording. No claim is made about broad injection resistance or a real model's behavior.

## Reading the diagnostics

- **First event** records the earliest observable SDK start callback, text delta or returned answer. **First text** is the first nonempty text delta. Both include prior setup from run start. The turn inspector uses offsets from that individual chat request. A dash means unobserved.
- **Tool accuracy** counts successfully returned required calls divided by the greater of two and attempted requests on the latest attempt. A cache hit fulfills a call. No calls shows a dash. **Turns** sums model requests over the complete run.
- **Schema** checks the final JSON structure. **Task complete** additionally requires both tools, the exact gate disposition and ordered issue codes, a supported source row and a defensible hypothesis. Human review can be a successful task outcome.
- **Recovery** records a second attempt and its terminal status. Inspect the first attempt for the failure class, receipt state and finish reasons. Wall-clock OpenTelemetry spans remain separate from the simulation clock.
