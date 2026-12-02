# Dough-Pro literature on Cloudflare Workers Free

The separate `src/worker.ts` entry point uses the framework's native
`createWorkerHandler`. `src/index.ts`, the Node/Bun CLI, Docker, and the original
tool handlers remain available. This Worker supplies literature for educational
food-science questions; it does not generate answers, call an LLM, or require an
OpenAI API key.

## Local verification

Use the repository's required Bun ≥1.4.4 and Node ≥24. The Workers integration
suite must run on real Node, because Miniflare starts `workerd` subprocesses.

```sh
bun install --frozen-lockfile
bun run build
bun run test
npm run test:worker
cp .dev.vars.example .dev.vars
npm run worker:dev
```

`worker:check` runs `wrangler deploy --dry-run`, writing only a local bundle to
`.wrangler/build`. `test:worker` builds that bundle and runs it in local workerd
with HTTP fakes for NCBI and Europe PMC. It checks initialization, tool discovery,
annotations, search, article/abstract retrieval, input limits, binding injection,
and the verification route. Neither command deploys or provisions anything.
`worker:dev` serves `/mcp` locally. Local simulation does **not** enforce the
hosted Free CPU allowance and cannot certify production performance.

## Deployment configuration, not deployed

`wrangler.toml` selects `src/worker.ts`, `nodejs_compat`, an explicit compatibility
date, stateless HTTP, in-memory storage, disabled telemetry, two concurrent NCBI
requests per isolate, and no retries. There are no KV, R2, D1, Durable Object,
Workers AI, queue, or cron bindings. No paid product is enabled by this change.

Wrangler cannot choose or downgrade an account's subscription. Before a separately
authorized deployment, confirm that the target account is on **Workers Free**.
Do not raise CPU limits or enable Workers Paid to get around a failed check.
The eventual MCP URL is `https://<worker-host>/mcp`. The `workers.dev` hostname is
allocated by Cloudflare; none has been created or assumed here. Configure a
custom hostname only after its owner supplies one.

The default MCP service is unauthenticated (`MCP_AUTH_MODE=none`), intentionally
serving public literature only. Anyone with the eventual URL could consume its
request allowance. If authentication is required, configure the framework's
JWT/OAuth bindings and client registration separately before public deployment;
this change does not implement an OAuth identity provider. The domain verification
route stays publicly readable regardless of MCP authentication.

Worker-only configuration:

| Binding | Purpose |
| --- | --- |
| `OPENAI_APPS_CHALLENGE` | Exact public challenge token supplied by the OpenAI submission portal; no default token is shipped |
| `NCBI_API_KEY` | Optional NCBI key; store as a Worker secret |
| `NCBI_ADMIN_EMAIL` | Optional NCBI contact address |
| `EUROPEPMC_EMAIL` | Optional Europe PMC contact address |

Use `.dev.vars` for local values; it is ignored by Git and MCPB packaging.
After deployment is separately approved, provision these values through Worker
secrets/settings. Do not put credentials in `wrangler.toml`. These bindings belong
to the Worker deployment, not the original Node MCPB/plugin install configuration.
The literature service settings in `[vars]` are forwarded with `extraEnvBindings`
and parsed only during the first MCP request. Keep `EUROPEPMC_ENABLED=true` for
this fixed tool surface. Changes to settings or secrets require a new isolate;
the existing services cache their configuration during initialization.

## OpenAI domain verification

OpenAI requires the exact challenge token as plain text at the portal's URL:
`https://<challenge-base-host>/.well-known/openai-apps-challenge`.
See [OpenAI submission instructions](https://developers.openai.com/plugins/deploy/submission).
The route responds to GET and HEAD, returns 404 when the token is unset, and
returns 405 for other methods. It has `Cache-Control: no-store`, returns no
extra whitespace, and runs before MCP initialization/authentication. It does not
finish verification by itself: set the actual token and route the portal's exact
host to this Worker before asking OpenAI to verify it. No token or domain was
provided for this change, and no live verification has been performed.

## Available literature functionality

The Worker reuses ten existing definitions, including their handlers, error
contracts, cancellation/deadlines, parsers, citation formatters, and text output.
Only Worker input schemas are narrowed; the original Node schemas are unchanged.

| Tool | Worker behavior |
| --- | --- |
| `pubmed_search_articles` | Up to five results and five optional summaries; paginate with `offset` |
| `pubmed_fetch_articles` | Up to five PMIDs; abstracts/metadata, no investigator lists |
| `pubmed_format_citations` | Up to five PMIDs; existing citation styles and notice handling |
| `pubmed_spell_check` | Existing bounded NCBI spelling checks |
| `pubmed_lookup_mesh` | Up to five MeSH results per page |
| `pubmed_lookup_citation` | Original limit of 25 partial references, resolved by NCBI in a batch |
| `pubmed_convert_ids` | Up to five IDs of one type; PMC-indexed articles only |
| `pubmed_fetch_citation_metrics` | Up to five PMIDs; no unbounded clinical-citation PMID lists |
| `pubmed_europepmc_search` | Up to five results; use `cursorMark`, include `AGR` for agriculture |
| `pubmed_europepmc_fetch` | Up to five source/epmcId pairs; abstracts and metadata |

Article/Europe PMC record responses default to a 12,000-character record budget,
capped at 20,000. Deferred records are reported by the existing handlers. This
budget applies **after** upstream bodies are read and parsed; it is not an
upstream download or CPU limit. Envelope fields and formatted output can add size.
Tool annotations explicitly declare `readOnlyHint=true`, `destructiveHint=false`,
`idempotentHint=true`, and `openWorldHint=true`: calls retrieve public remote data
without editing user data, and repeating them does not add side effects. Results
can change as literature databases update. Citation formatting also fetches remote
records, so it remains an open-world operation.

Example educational workflow:

1. Search `sourdough AND (fermentation OR "lactic acid bacteria")` with
   `pubmed_search_articles`, using `maxResults: 5`.
2. Fetch a small set of returned PMIDs with `pubmed_fetch_articles` and read the
   abstracts and any retraction/correction notices.
3. Broaden with Europe PMC, including `sources: ["MED", "PMC", "PPR", "AGR"]`
   when agricultural records or preprints would help. Fetch abstracts using
   the returned `source` and `epmcId`, not a guessed PMID.
4. Cite the retrieved sources with `pubmed_format_citations`; explain evidence
   limitations and distinguish study findings from baking advice. An abstract
   does not establish that the full article was read.

## Free-tier limits and unavailable functionality

As checked on 2026-12-02, [Cloudflare's published limits](https://developers.cloudflare.com/workers/platform/limits/)
include 100,000 requests/day, 10 ms CPU per HTTP request, 128 MB memory, 50 external
subrequests per invocation, and six simultaneous outgoing connections. Waiting
for network I/O does not consume CPU. JSON/XML parsing, schema handling, citation
formatting, and serialization do. When the CPU allowance is exceeded Cloudflare
can terminate the invocation with error 1102. The bounded surface reduces work;
it does **not** guarantee even a cold MCP initialization fits within 10 ms.

The local bundle is roughly 0.7 MiB compressed. Re-run `worker:check` after
dependency updates. Older documentation often quotes a 3 MiB compressed Free
bundle limit; the current limits page lists a 64 MiB Worker-size limit. The
bundle is below both. No account upload or hosted CPU measurement was performed.

Unavailable in this Worker:

| Functionality | Reason / alternative |
| --- | --- |
| `pubmed_fetch_fulltext`, including PMC/Europe PMC full-text JATS | Whole-article parsing/rendering can exceed the Free CPU/memory budget; use the Node server or follow source links |
| Unpaywall publisher HTML/PDF extraction | HTML extraction uses `node:worker_threads`; PDF parsing and up to 50 MiB downloads are inappropriate for this budget; the entire extraction path is excluded from Worker imports |
| `pubmed_find_related` | Multi-provider graph traversal, paging, and fan-out can exhaust subrequest/CPU budgets; use Node |
| Database-info resource, research-plan prompt, and published `pubmed-guide` skill over MCP | The Worker exposes the reduced tool surface and its own instructions; the original prompt/guide recommend full-text/graph tools absent here. All remain served by Node |
| Persistent/shared state, cross-isolate notifications, background jobs | No storage/bus/job bindings are provisioned; isolate memory is disposable |
| DuckDB, filesystem storage, optional framework LLM/parsing integrations, Node OTel export | Native or unused dependencies are replaced by a throwing module through Wrangler-only aliases; they are not installed/enabled to make the bundle pass |

Large abstracts, consortium author lists, pathological upstream payloads, and
schema initialization may still exceed the 10 ms allowance despite five-record
limits. Those workloads have no supported Free-tier guarantee; use the existing
Node deployment. Do not silently fall back to paid products. A hosted validation
of initialization and representative food-science calls, with CPU/error metrics,
remains necessary after deployment is authorized.

Request pacing is per isolate, not a global NCBI quota. Multiple isolates share
neither queues nor rate-limit state, so do not assume `NCBI_MAX_CONCURRENT=2`
enforces a deployment-wide NCBI limit. NCBI upstream throttling is still possible;
no paid coordination service is provisioned. Follow retry guidance and keep calls
small and sequential.

## Validation record

Completed: 2026-12-02. No deployment, domain claim, or paid-service activation.

- [x] TypeScript build and original Node stdio startup/shutdown.
- [x] Existing suite: 5,285 passed, three skipped.
- [x] Wrangler dry-run bundle and seven workerd integration tests.
- [x] MCP definitions, packaging, formatting, typechecking, and framework checks.
- [x] Dependency audit: removed the older duplicate Miniflare runtime and pinned
  the same runtime used by Wrangler; patched its `ws` dependency through an override.
- [ ] Full `devcheck` green: its outdated-dependency gate still flags existing
  application/development dependencies. The audit also reports two pre-existing
  moderate `minimatch` advisories through `depcheck`; the current range cannot
  accept the fixed major version. Application dependencies were not upgraded.
- [ ] Hosted Free CPU measurements and live OpenAI verification, deferred until
  deployment is authorized and a domain/challenge token is supplied.
