# Gateway Parity Benchmark

Does a request sent through an LLM gateway behave like the same request sent straight to the
provider?

This benchmark sends each test request directly to OpenAI, Anthropic or Google, then sends the
same request through each gateway, and compares what comes back. It is maintained by Respan,
which builds one of the gateways tested. Every request and every response is in this repo so
the results can be checked and rerun.

**Status: v0.2.** 205 cases, 5 gateways, 3 providers.

## Results

Run of December 3, 2026 (204 cases; every gateway tested the same day).

| Gateway | Silent changes | Fidelity | Coverage |
| --- | --- | --- | --- |
| LiteLLM | 8 | 78% | 99% |
| Respan | 11 | 90% | 100% |
| Vercel AI Gateway | 19 | 59% | 87% |
| OpenRouter | 20 | 56% | 86% |
| Bifrost | 25 | 54% | 100% |

Ranked by fewest silent changes. Gateways were tested on default settings; LiteLLM and Bifrost
ran locally in Docker. Per-case results are in [`data/combined-2026-12.json`](data/combined-2026-12.json);
the November run (146 cases) is in `data/combined-2026-11.json`.

## What the three numbers mean

Each result falls into one class:

| Class | Meaning |
| --- | --- |
| match | Same as the provider, or only blank fields and transport metadata missing |
| shape | The answer is right, but a field or stream event the provider sends is missing |
| loud | The gateway fails or errors where the provider would not. Your call fails, so you find out |
| silent | The gateway returns success but did something else: it accepted a request the provider rejects, ignored an option, or changed a value. You don't find out |
| absent | The gateway has no endpoint for this API format |

- **Silent changes:** the number of `silent` results. Read this first.
- **Fidelity:** of the cases a gateway has an endpoint for, the share that are `match`.
- **Coverage:** the share of cases the gateway has an endpoint for.

The three are never blended into one score. A missing endpoint lowers coverage and never counts
against fidelity. The rules are in [`src/score2.mjs`](src/score2.mjs) and are fixed before a run.

## How a case is judged

Model output changes from run to run, so cases compare structure and behavior, not wording:

1. The request goes to the provider twice. Fields that differ between those two calls are ignored.
2. The request goes through each gateway.
3. Status code, fields present, stream events and their order are compared.
4. Where a case names them, exact values are compared too: token counts, which tool was called,
   whether a stop sequence took effect, whether an instruction reached the model.

If the direct call fails because of our own account (no credit, bad key), the case is marked
invalid and left out. Some cases are recorded but not scored, where the provider's own behavior
is ambiguous; each says why in a comment.

## Cases

| Category | Cases | Examples |
| --- | --- | --- |
| Provider features | 51 | caching, thinking, stop sequences, structured output, token counting |
| Tool calls | 43 | round trips, schemas, forced choice, parallel calls, empty and null results |
| Errors | 30 | invalid values, missing fields, bad images, unknown models, context overflow |
| Request limits | 28 | images from 1 MB to 200 MB, long text prompts, many tools |
| API formats | 25 | each provider's native format, PDFs, audio, realtime, message roles |
| Streaming | 22 | event order, usage in streams, tool and thinking deltas, truncation |
| Usage | 6 | token counts match the provider |

66 cases reproduce a bug reported on a gateway's or SDK's issue tracker. Each of those has a
`source` link to the report. Cases live in [`cases/`](cases/); the format is documented at the
top of [`cases/index.mjs`](cases/index.mjs).

## Run it

Requires Node 22 or later, and Docker for the two local gateways.

```bash
npm test                              # offline unit tests, no keys needed
node src/run.mjs --dry-run            # print every request, send nothing
```

Copy `.env.example` to `.env`, fill in your keys, and load it into your shell. Then:

```bash
zsh scripts/full-run.sh my-run        # every case on every gateway, same day
node src/rescore.mjs results/<run>    # combine one or more runs
node src/rescore2.mjs                 # print the leaderboard
```

Useful flags for `src/run.mjs`: `--gateways respan2,litellm`, `--provider openai`,
`--category tools`, `--case <id>[,<id>]`, `--sweep` (the large-upload cases),
`--self-check` (compare the provider against itself; every case should match).

A full run costs a few dollars in provider usage. The large-upload cases send up to 200 MB.

## Layout

```
cases/               the test cases, one file per group
src/run.mjs          CLI: sends each case direct and through each gateway
src/route.mjs        builds the request for a case and a target
src/gateways.mjs     how each gateway is reached, per API format
src/http.mjs         HTTP and WebSocket transport
src/compare.mjs      structural comparison and value checks
src/flow.mjs         multi-turn cases
src/score2.mjs       scoring rules and leaderboard
site/                the leaderboard page (static, data inlined at build)
data/runs/           published runs: raw requests and responses, account ids removed
local/               configs for the locally run gateways
```

## Adding a gateway or a case

- **Gateway:** add an entry to `src/gateways.mjs` with a route per API format it supports. Leave
  out formats it doesn't have; those count toward coverage, not fidelity.
- **Case:** add it to a file in `cases/`, then run it with `--self-check`. A case is only useful
  if the provider gives the same result three times in a row.

If you maintain a gateway and think a result is wrong, or want it tested with a different
configuration, open an issue with the case id.

## Limits

- One cheap model per provider (gpt-5.4-mini, claude-haiku-5-5, gemini-3.5-flash-lite).
- Hosted gateways change. Every result carries the date it was run.
- Not covered yet: fallback and retry behavior, 529 errors, streams that fail midway.
