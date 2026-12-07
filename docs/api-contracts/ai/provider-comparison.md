# AI Provider Comparison (A6-T5, input to ADR-009)

Status: **Published figures refreshed on 2026-12-07. No measured figures yet. The recommendation in §5 is for the product owner to decide (ADR-009); it is not a decision.** The Lead Architect asked for a recommendation on 2026-12-07. It rests on published figures only, so it is provisional: the CR-AR-4 completion gates in §5.3 are still open, and the §4 measured run can overturn it.
Author: Agent 6 · Companions: [`ai-contract-proposal.md`](./ai-contract-proposal.md) (revision 4), [`provider-recommendation.md`](./provider-recommendation.md) (its §8 is superseded and is one input here)
Last updated: 2026-12-07 (refresh of the 2026-11-23 draft)

## 0. Read this first

- **Provider-independent (ADR-009, CR-AR-4).** The contract, the code and the defaults name no provider. This document compares candidates for the operator's `AI_PROVIDER` adapter. It does not change the contract, and nothing in it is configured anywhere.
- **Published and measured figures are kept apart.** §3 holds only published figures, each with its source URL and the date it was read. §4 holds measured figures. **No measurement has been run.** No keys were used and no paid API was called.
- **How the figures were collected.** On 2026-12-07 an automated fetch tool read the official provider pages listed under each table and summarised them. Unless a cell says otherwise, every figure was read on **2026-12-07**. A few facts could not be re-read on that day; they keep their 2026-11-23 date and say so. Prices and terms change often. **Before ADR-009 is decided, a person must re-check every figure against the linked page** (§6).
- **What changed since 2026-11-23.**
  - C1, C2 and C3 list prices are unchanged. Mistral no longer lists a cached-input price for Small 4.
  - C5 (Google Gemini) is now partly verified. Its data-governance, residency, structured-output and rate-limit pages were read. The Vertex AI pricing and SLA pages still return only their titles, so the C5 prices come from Google's Gemini Developer API price list and are labelled as such.
  - New facts: Anthropic's monthly spend caps per tier, its "Evaluation" starting tier and its two-year retention of flagged content; OpenAI's limit of regional processing in Australia, India and Japan to `gpt-6-luna`; Mistral's regional US endpoint.
- **Disclosure.** This document was drafted by an AI agent running on an Anthropic model, and Anthropic is one of the candidates, and the §5 recommendation names it. The Architect and the product owner should allow for possible bias. The criteria and arithmetic are the same for every candidate. Under the decision rule (§5.4), measured results outrank this document's wording.

## 1. Candidates and basis of comparison

| # | Candidate | Why it is included | Self-hosted or regional? |
|---|---|---|---|
| C1 | Anthropic API (first-party) | Strict tool use and structured outputs; considered in the superseded §8 | US-only inference option; no EU option (§3.4) |
| C2 | OpenAI API | Widely used; strict structured outputs | Regional processing in the EU and other regions (§3.4) |
| C3 | Mistral AI API (La Plateforme) | EU-based provider with an EU inference endpoint | **Regional:** EU and US endpoints (§3.4) |
| C4 | Self-hosted open-weight model (for example Mistral Small 4, Apache 2.0) on infrastructure the operator chooses | Data stays on the operator's infrastructure | **Self-hosted** |
| C5 | Google Gemini on Vertex AI (Google Cloud) | EU multi-region and UK processing under Google Cloud contracts | **Regional:** `eu` multi-region; some models in London (§3.4) |

Each hosted candidate is compared at two tiers, a low-cost tier and a mid tier. The model a deployment would actually use is chosen by the evaluation (`provider-recommendation.md` §7), not here.

| Candidate | Low-cost tier | Mid tier |
|---|---|---|
| C1 | Claude Haiku 5.5 | Claude Sonnet 5.5 |
| C2 | gpt-6-luna | gpt-6.2-sol |
| C3 | Mistral Small 4 | Mistral Large 4 |
| C4 | Mistral Small 4 (open weights) | Mistral Large 4 (Mistral Ecosystem Open Weight License; licence terms to review) |
| C5 | Gemini 3.5 Flash-Lite | Gemini 3.8 Flash |

For C5, Google's newest listed Pro model is "Gemini 3.1 Pro Preview". It is a preview, so it is not used as the mid tier.

## 2. Request profiles (from the contract)

### 2.1 Token profiles

Contract §8.2 caps the context at about 15,000 input tokens plus the system prompt. `provider-recommendation.md` §4.1 estimates the system prompt and tool definition at 1,500 to 2,500 tokens. Contract §11 caps output at `AI_MAX_OUTPUT_TOKENS` = 4,000.

| Profile | Input tokens | Output tokens | Basis |
|---|---|---|---|
| **Typical** | 8,000 | 1,000 | Weighted average of the per-intent estimates in `provider-recommendation.md` §4.1 |
| **At the caps** | 17,500 | 4,000 | 15,000 context + 2,500 system prompt; output at its cap |

Each provider's tokenizer counts the same request differently. For example, Anthropic says its Claude 4.7 and later tokenizer "produces approximately 30% more tokens for the same text" than its earlier one. The figures also leave out prompt caching, which lowers cost, and reasoning or "thinking" tokens billed as output, which raise it. Both must be measured (§4).

### 2.2 Teacher-month

The assumption is 20 requests per teaching day for 20 days, which is **400 requests per active teacher per month**. This is a planning assumption, not an observation.

### 2.3 Quota ceiling

With `AI_DAILY_TOKEN_QUOTA` = 300,000 and a 90 % input / 10 % output mix (270,000 in, 30,000 out), the most one user can cost per day is the "quota day" row in §3.1. Contract §11.1 allows a bounded overshoot of at most `AI_MAX_CONCURRENT_STREAMS` replies.

### 2.4 What is still not verified for C5

These official Google Cloud pages returned only their titles on 2026-12-07, so their content is **not available (not verified)**:
- Vertex AI (Agent Platform) generative AI pricing: `https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing` (also served at `https://docs.cloud.google.com/vertex-ai/generative-ai/pricing`)
- Vertex AI SLA: `https://cloud.google.com/vertex-ai/sla`

The C5 prices in §3.1 therefore come from the **Gemini Developer API** price list (`https://aistudio.google.com/docs/pricing`, which `ai.google.dev/gemini-api/docs/pricing` now redirects to). A web search result notes that "Google Cloud's Agent Platform pricing pages show separate Vertex AI rates, which can differ from the Developer API". Treat the C5 cost rows as an estimate until the Vertex price list is read.

## 3. Published figures

All prices are list prices in USD per million tokens, standard (non-batch) tier. "n/f" means the fact was not found on the official page that was read.

### 3.1 Cost

| | C1 Haiku 5.5 | C1 Sonnet 5.5 | C2 gpt-6-luna | C2 gpt-6.2-sol | C3 Small 4 | C3 Large 4 | C5 3.5 Flash-Lite ⁴ | C5 3.8 Flash ⁴ ⁵ | C4 |
|---|---|---|---|---|---|---|---|---|---|
| Input | $0.10 ¹ | $2.00 | $0.10 | $2.00 | $0.15 | $0.70 | $0.30 | $1.50 ($0.75 until 2026-12-31) | Infrastructure cost, no per-token fee |
| Cached input (read) | $0.01 | $0.10 | $0.01 | $0.10 | n/f | $0.07 | $0.03 | $0.15 ($0.075) | — |
| Output | $0.50 ¹ | $10.00 | $0.50 | $10.00 | $0.60 | $2.10 | $2.50 | $7.50 ($3.75) | — |
| Regional or residency uplift | ×1.1 for `inference_geo: "us"` | ×1.1 | ×1.1 on regional processing ² | ×1.1 ² | ×1.1 on the EU or US endpoint | ×1.1 | n/f (Vertex price list not read) | n/f | — |
| **Per request, typical** | $0.0013 | $0.026 | $0.0013 | $0.026 | $0.0018 | $0.0077 | $0.0049 | $0.020 | n/a ³ |
| **Per request, at the caps** | $0.0038 | $0.075 | $0.0038 | $0.075 | $0.0050 | $0.021 | $0.015 | $0.056 | n/a ³ |
| **Per teacher-month, typical** (400 requests) | $0.52 | $10.40 | $0.52 | $10.40 | $0.72 | $3.08 | $1.96 | $7.80 | n/a ³ |
| **Per teacher-month, at the caps** | $1.50 | $30.00 | $1.50 | $30.00 | $2.01 | $8.26 | $6.10 | $22.50 | n/a ³ |
| **Quota day, maximum per user** (§2.3) | $0.042 | $0.84 | $0.042 | $0.84 | $0.059 | $0.25 | $0.16 | $0.63 | n/a ³ |

Add 10 % to every computed row when a regional endpoint is required (C1, C2, C3).

¹ Haiku 5.5 prices apply to prompts of up to 100,000 tokens, which covers every request this contract allows. Above that they are $0.50 / $2.50.
² OpenAI applies the 10 % uplift to models released on or after 2026-03-05. Data residency is chosen per project at creation and needs a sales contact.
³ Self-hosting cost is GPU hosting plus operations. It depends on hardware, utilisation and staffing, so it cannot be computed from a price list. To fill it in, size a deployment for the morning peak (`provider-recommendation.md` §4.3) and price it with the chosen host.
⁴ Gemini **Developer API** paid-tier prices, not Vertex AI prices (§2.4). Google's free tier is excluded: its price card says "Content used to improve our products"; the paid card says "Content **not** used to improve our products".
⁵ Gemini 3.8 Flash has introductory prices until 2026-12-31 and the higher prices from 2027-01-01. The computed rows use the **2027** prices, because no deployment would start before then.

Sources (read 2026-12-07): C1 `https://platform.claude.com/docs/en/about-claude/pricing`. C2 `https://developers.openai.com/api/docs/pricing` (short-context threshold ≤ 272K input tokens). C3 `https://docs.mistral.ai/inference/pricing` and `https://docs.mistral.ai/inference/regional-inference`. C5 `https://aistudio.google.com/docs/pricing`. C4 licences: `https://docs.mistral.ai/getting-started/models/models_overview/` (read 2026-11-23).

### 3.2 Latency

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published time to first token | n/f | n/f | n/f | Depends on hardware | n/f |
| Published total time | n/f | n/f | n/f | Depends on hardware | n/f |

None of the pages read publishes latency figures. Two published facts affect latency. Anthropic and OpenAI both say that the first request with a new schema adds latency while it is compiled, and Anthropic caches compiled grammars for 24 hours from last use. Latency is **only** available by measurement (§4). The targets to measure against are in `provider-recommendation.md` §4.2: time to first `delta` p95 ≤ 4 s, and a complete `WORKED_EXAMPLE` p95 ≤ 25 s.

### 3.3 Structured-output reliability

The criterion is **valid proposals as a share of attempts** on the §7 evaluation set. That is a measured figure, and none exists yet (§4). The published capabilities that decide how proposals can be built are:

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| JSON-schema output | Yes (`output_config.format`). "Structured outputs guarantee schema-compliant responses through constrained decoding." | Yes (`strict: true` with `json_schema`). Constrains "completed, non-refusal model output"; refusals and truncated replies fall outside the guarantee. | "Custom" structured outputs with a supplied schema; strict enforcement n/f (read 2026-11-23) | Depends on the serving stack | Yes (`response_format` with a schema). "While output is syntactically correct JSON, always validate values in your application." Several keywords are not enforced (`minLength`, `maxLength`, `uniqueItems` and others). |
| Strict tool or function calling | Yes (`strict: true` on tools) | Yes (strict mode in function calling) | JSON-schema tool parameters; strict mode n/f (read 2026-11-23) | Depends on the serving stack | No strict mode documented. Combining structured output with function calling is "in preview" for Gemini 3 and 4 models. |
| Works with streaming | Yes ("Structured outputs also work with streaming") | Not stated on the page read | n/f | Depends on the serving stack | Yes ("streamed chunks are valid partial JSON strings") |
| Schema limits that matter to us | No recursive schemas, no `oneOf` (use `anyOf`), numeric bounds are dropped from the schema and must be checked afterwards | A documented subset of JSON Schema | n/f | — | "Very large or deeply nested schemas may be rejected" |
| Measured valid-proposal rate | **Not measured** | **Not measured** | **Not measured** | **Not measured** | **Not measured** |

Whatever the provider, the server must still validate every proposal against the canvas schema (contract §7.5). The published guarantees reduce retries; they do not replace validation.

Sources (read 2026-12-07 unless noted): C1 `https://platform.claude.com/docs/en/build-with-claude/structured-outputs`. C2 `https://developers.openai.com/api/docs/guides/structured-outputs`. C3 `https://docs.mistral.ai/inference/conversations/structured-output` and `https://docs.mistral.ai/inference/conversations/function-calling` (read 2026-11-23). C5 `https://aistudio.google.com/docs/structured-output` (redirected from `ai.google.dev/gemini-api/docs/structured-output`).

### 3.4 Availability

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published uptime SLA | n/f on the pages read | No API uptime percentage found. Enterprise mentions "SLAs" with no figure. The Services Agreement provides the service "as is" (read 2026-11-23). | Enterprise only: "custom SLAs"; no figure (read 2026-11-23) | The operator's own | Not available (the SLA page did not load) |
| Inference regions | `global` (default) or `us`. "Only `"us"` and `"global"` are available." **No EU option.** Workspace geography (data at rest) is `us` only. | Regional processing: US, Europe (EEA and Switzerland), Australia, Japan, India, UAE. Australia, India and Japan support only `gpt-6-luna`. Storage only: Canada, Singapore, South Korea, UK. | Global (no location commitment), EU (`api.eu.mistral.ai`, "data centers in EU and EFTA countries"), US (`api.us.mistral.ai`). "Regional inference does not make the Mistral control plane regional." | Wherever the operator deploys | `eu` multi-region "strictly covers data residency within EU member states". UK processing only for some models on `europe-west2` (London). Global endpoints "don't provide regional isolation or data residency guarantees". |
| Rate limits | Tiers Start, Build, Scale, Custom; new organisations may begin in a lower "Evaluation" tier. Haiku 5.5 and Sonnet 5.5 on Start: 4,000 RPM, 2M input TPM, 400k output TPM. Cache reads do not count toward input TPM. Monthly spend caps: Start $500, Build $1,000, Scale $200,000. | Spend-based tiers (Free, Build, Launch, Grow). For example, Build: 5,000 RPM; 1M TPM, or 2M TPM for Luna (read 2026-11-23). | Tier figures n/f (the tier page returned 404 on 2026-11-23) | The operator's own capacity | Free, then Tier 1 to 3 by billing and cumulative spend ($100, then $1,000). Per-model RPM and TPM are shown only in the AI Studio console, not on the docs page. Vertex quotas not read. |
| Status page | n/f | `https://status.openai.com` (linked, not read) | n/f | The operator's own | n/f |

Sources (read 2026-12-07 unless noted): C1 `https://platform.claude.com/docs/en/manage-claude/data-residency` and `https://platform.claude.com/docs/en/api/rate-limits`. C2 `https://developers.openai.com/api/docs/guides/data-residency`, `https://developers.openai.com/api/docs/guides/rate-limits` (2026-11-23) and `https://openai.com/policies/services-agreement/` (2026-11-23). C3 `https://docs.mistral.ai/inference/regional-inference` and `https://mistral.ai/pricing` (2026-11-23). C5 `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency`, `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations` and `https://aistudio.google.com/docs/rate-limits`.

The contract's per-user limits (contract §11) protect cost. They do not guarantee provider capacity. At the morning peak, check that `teachers × 1 request per 30 s` fits the tier's RPM and TPM (`provider-recommendation.md` §4.3). For C1, also check that the month's expected spend fits the tier's spend cap: when the cap is reached, requests fail until the first day of the next month unless the tier is raised.

### 3.5 Privacy

| | C1 | C2 | C3 | C4 | C5 (Vertex AI) |
|---|---|---|---|---|---|
| Training on API data | "Retained data is never used for model training without your express permission." | "data sent to the OpenAI API is not used to train or improve OpenAI models" unless the customer opts in | **The DPA lets Mistral train as a controller "unless Customer is or has opted-out of training."** An opt-out is needed. Thumbs-up/down feedback may be used for training. | None (the operator's own deployment) | Google "won't use your data to train or fine-tune any AI/ML models without your prior permission or instruction." |
| Default retention of prompts and outputs | "Conversation content … is not retained by default", except Covered Models (the Fable and Mythos 5.x families), which need 30 days. None of the §1 tiers is a Covered Model. Flagged content may be kept for up to 2 years. | "abuse monitoring logs … retained for up to 30 days" | For "the duration of the Agreement"; inaccessible 30 days after access ends | The operator's own policy | Caching on by default; cached data is "deleted no later than 24 hours after it's written" and can be turned off per project. Google "may log prompts to detect potential abuse"; no opt-out is described on the page. |
| Zero data retention | Per organisation, through sales ("Legacy ZDR"). Covers the Messages API and structured outputs (the schema itself is cached up to 24 hours). Excludes Batch and Files. A new "Enterprise Frontier Safeguards" ZDR is in beta. | Needs OpenAI approval. Covers `/v1/chat/completions` and `/v1/responses`, among others. | On request, reviewed by Mistral ("may approve or deny"). Covers `/v1/chat/completions` (read 2026-11-23). | Not applicable | Possible if request-response logging stays off, caching is disabled, and some features (Grounding with Google Search, Maps, Deep Research) are not used. |
| DPA | Not found on the pages read; Commercial Terms linked | Available for the API (form; `openai.com/policies/data-processing-addendum`, not read) | Available (`legal.mistral.ai/terms/data-processing-addendum`, effective 2026-07-27); SCCs for transfers; subprocessor list at `trust.mistral.ai/subprocessors` | The hosting provider's DPA applies | Google Cloud terms (not read in this task) |
| Processing regions | See §3.4. No EU or UK inference on the first-party API. The cloud routes (Bedrock, Claude on Google Cloud) set the region by endpoint and were not assessed. | EU regional processing is available. UK is storage only. | EU inference is available (EU and EFTA data centres) | The operator's choice | EU multi-region; UK for some models |
| Certifications noted | HIPAA readiness (BAA) | SOC 2 Type 2; BAA on request (read 2026-11-23) | n/f | The operator's own | n/f |

**Suitability for schools, against `provider-recommendation.md` §5.5.** Pupils are never data subjects in prompts (contract §8.6), so the data at stake is teachers' text and board content. The open points per candidate are:
- **C1:** strongest default retention position (nothing kept by default), but no EU or UK processing region on the first-party API, and the DPA was not read.
- **C2:** EU processing needs a project created with residency through sales. The 30-day abuse-monitoring retention applies unless ZDR is approved. UK processing is not offered.
- **C3:** training opt-out must be confirmed in the contract. Retention lasts for the agreement unless ZDR is approved, and ZDR is discretionary. EU endpoint processing may run in EFTA countries.
- **C4:** strongest on data location, weakest on operations (uptime, scaling and security are the operator's). Licence terms for Mistral Large 4 need review.
- **C5:** EU multi-region and some UK processing are available. Prompt logging for abuse detection has no documented opt-out. The Vertex price list and SLA are unread.

Sources (read 2026-12-07 unless noted): C1 `https://platform.claude.com/docs/en/manage-claude/api-and-data-retention`. C2 `https://developers.openai.com/api/docs/guides/your-data` and `https://openai.com/enterprise-privacy/` (2026-11-23). C3 `https://legal.mistral.ai/terms/data-processing-addendum` and `https://docs.mistral.ai/admin/monitor-comply/zero-data-retention` (2026-11-23). C5 `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance`.

## 4. Measured figures

**None.** No run has been made. Measured runs need:
1. explicit cost approval from the product owner for each run, and
2. keys held by the operator, set in the runner's environment only and never committed.

| Criterion | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Time to first `delta` (p50, p95) | Not measured | Not measured | Not measured | Not measured | Not measured |
| Total time per intent (p50, p95) | Not measured | Not measured | Not measured | Not measured | Not measured |
| Valid proposals / attempts (§7 set) | Not measured | Not measured | Not measured | Not measured | Not measured |
| Cost per case from reported usage | Not measured | Not measured | Not measured | Not measured | Not measured |
| Teacher rubric, injection and over-refusal (`provider-recommendation.md` §7.3) | Not measured | Not measured | Not measured | Not measured | Not measured |

**Proposed run, for approval (not started).** Use the 150-case evaluation set from `provider-recommendation.md` §7.2. Make three runs per candidate model, so latency percentiles are stable. That is 450 requests per model. At the "at the caps" figures in §3.1, which are an upper bound, each model costs:

| Model | 450 requests at the caps |
|---|---|
| C1 Haiku 5.5, C2 gpt-6-luna | about $1.70 each |
| C3 Small 4 | about $2.30 |
| C5 Gemini 3.5 Flash-Lite | about $6.90 |
| C3 Large 4 | about $9.30 |
| C5 Gemini 3.8 Flash (2027 price) | about $25 |
| C1 Sonnet 5.5, C2 gpt-6.2-sol | about $34 each |

The total for these eight hosted models is about **$115**, before regional uplift and reasoning tokens. Running only the low-cost tier of each hosted candidate costs about **$13**. C4 needs a GPU host for the run, priced separately. Two blockers come first: the evaluation set must be written (`docs/modules/ai-assistant/eval/`, Agent 6), and the runner must exist behind the `AiProvider` port (backend test sources, Agent 3, A3-T7).

## 5. Recommendation: for the product owner to decide (ADR-009)

> **For the product owner to decide (ADR-009). This is not a decision.** It is based on the published figures in §3 only. No measurement exists (§4), so the recommendation is provisional and the §5.4 decision rule overrides it. The author runs on an Anthropic model (§0).

### 5.1 First question for the product owner: must inference run in the EU or the UK?

Privacy is a **gate before** cost. Which candidates are eligible depends on where the first deploying schools are and what their data protection officers require. Only the product owner and the deploying schools can answer that.

| Requirement | Eligible candidates (published facts) |
|---|---|
| No regional requirement, or US processing is acceptable | C1, C2, C3, C5 (C4 if the operator wants to self-host) |
| Inference must stay in the EU | C2 (EU project), C3 (EU endpoint, EU and EFTA data centres), C5 (`eu` multi-region), C4. **C1 first-party is excluded**: it has no EU inference option. |
| Inference must stay in the UK | C5, only for the models offered on `europe-west2`; C4. C2 offers UK storage only. |

### 5.2 Provisional recommendation

1. **If there is no EU or UK requirement: Anthropic API (C1), starting with Claude Haiku 5.5, with Claude Sonnet 5.5 as the step-up if Haiku fails the §7.3 thresholds.**
   - Cost: Haiku 5.5 ties with gpt-6-luna as the cheapest published price (about $0.52 per teacher-month, typical), and Sonnet 5.5 ties with gpt-6.2-sol.
   - Privacy: it is the only hosted candidate that keeps no prompts or outputs by default. C2 keeps abuse-monitoring logs for up to 30 days, C3 keeps data for the agreement and trains unless the customer opts out, and C5 may log prompts for abuse detection.
   - Structured output: it publishes a constrained-decoding guarantee for both JSON output and strict tools, and states that structured outputs work with streaming. C5 documents no strict tool mode, and C3's strict enforcement was not found.
   - Integration: it has an official Java SDK, which suits Agent 3's backend (from the 2026-11-03 snapshot in `provider-recommendation.md` §3.1; re-verify).
2. **If inference must stay in the EU: OpenAI API with an EU data-residency project (C2), starting with gpt-6-luna, with gpt-6.2-sol as the step-up.** It has the lowest EU price among the candidates with a published strict structured-output guarantee. The 30-day abuse-monitoring retention applies unless ZDR is approved, so the product owner should ask for ZDR. Mistral (C3, EU endpoint) is the alternative if an EU-headquartered processor is preferred, provided the training opt-out is written into the contract.
3. **If inference must stay in the UK: Google Gemini on Vertex AI (C5) on `europe-west2`**, provided the chosen model is offered there and the Vertex price list and SLA are read first. Otherwise, self-host (C4).
4. **In every case, run the low-cost tier of at least two eligible candidates through the §4 evaluation before enabling AI** (about $13 for all low-cost tiers). If the recommended candidate fails a §7.3 threshold and another passes, the other one wins under §5.4.

### 5.3 What is still open (the CR-AR-4 completion gates)

The recommendation becomes final only when all of these hold:
- [ ] The product owner answers §5.1.
- [ ] The Vertex AI price list and SLA are read (§2.4), or C5 is withdrawn by the Architect.
- [ ] Every "n/f" cell that matters for the eligible candidates is resolved, or confirmed "not available" with the provider.
- [ ] The §4 measured runs are approved, run and recorded with dates.
- [ ] Each eligible candidate's DPA is read for the target deployment region.

### 5.4 Decision rule (unchanged)

`provider-recommendation.md` §7.4 still applies. Among the eligible candidates that pass every §7.3 threshold, choose the cheapest per completed task. If costs are within 20 %, choose the lower p95 latency. If none passes, AI stays disabled.

## 6. Re-verification checklist (on the day ADR-009 is decided)

- [ ] Re-read every source URL in §3 and update figures and dates.
- [ ] Confirm the model IDs in §1 are current and not deprecated. Gemini 3.8 Flash's introductory price ends on 2026-12-31.
- [ ] Re-read the facts that still carry the 2026-11-23 date (C2 rate limits and SLA, C3 structured output, rate limits and ZDR, C4 licences).
- [ ] Record the provider tier the deployment would actually be on, its rate limits and, for C1, its monthly spend cap.
- [ ] Record the name of the person who verified, and the date.
