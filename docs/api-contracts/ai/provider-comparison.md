# AI Provider Comparison (A6-T5, input to ADR-009)

Status: **Draft, incomplete. No recommendation.** Two things are missing: measured figures (they need cost approval and keys held by the operator) and one candidate whose official pages were not read (§2.4). Under CR-AR-4 this document recommends nothing until every criterion is covered for every candidate or marked "not available". After that, the Architect and the product owner review it before ADR-009 is decided.
Author: Agent 6 · Companions: [`ai-contract-proposal.md`](./ai-contract-proposal.md) (revision 4), [`provider-recommendation.md`](./provider-recommendation.md) (its §8 is superseded and is one input here)
Last updated: 2026-11-23

## 0. Read this first

- **Provider-independent (ADR-009, CR-AR-4).** The contract, the code and the defaults name no provider. This document compares candidates for the operator's `AI_PROVIDER` adapter. It does not change the contract.
- **Published and measured figures are kept apart.** §3 has only published figures, each with its source URL and the date it was read. §4 holds measured figures. **No measurement has been run.** No keys were used and no paid API was called.
- **How the figures were collected.** On 2026-11-23 an automated fetch agent read the official provider pages and summarised them. The pages showed no "last updated" date unless one is given below. Prices and terms change often. **Before ADR-009 is decided, a person must re-check every figure against the linked page** (§6).
- **Disclosure.** This document was drafted by an AI agent running on an Anthropic model, and Anthropic is one of the candidates. The Architect and the product owner should allow for possible bias. The criteria and arithmetic are the same for every candidate. The decision rule (§5) rests on measured results, not on this document's wording.

## 1. Candidates and basis of comparison

| # | Candidate | Why it is included | Self-hosted or regional? |
|---|---|---|---|
| C1 | Anthropic API (first-party) | Strict tool use; considered in the superseded §8 | US-only inference option (§3.4) |
| C2 | OpenAI API | Widely used; strict structured outputs | Regional processing in the EU and other regions (§3.4) |
| C3 | Mistral AI API (La Plateforme) | EU-based provider with an EU inference endpoint | **Regional:** EU endpoint (§3.4) |
| C4 | Self-hosted open-weight model (for example Mistral Small 4 or Ministral 3, Apache 2.0) on infrastructure the operator chooses | Data stays on the operator's infrastructure | **Self-hosted** |
| C5 | Google Gemini on Vertex AI | Regional endpoints under Google Cloud contracts | Regional (not verified, §2.4) |

Each hosted candidate is compared at two tiers, a low-cost tier and a mid tier. The model a deployment would actually use is chosen by the evaluation (`provider-recommendation.md` §7), not here.

| Candidate | Low-cost tier | Mid tier |
|---|---|---|
| C1 | Claude Haiku 5.5 | Claude Sonnet 5.5 |
| C2 | gpt-6-luna | gpt-6.2-sol |
| C3 | Mistral Small 4 | Mistral Large 4 |
| C4 | Mistral Small 4 (open weights) | Mistral Large 4 (Mistral Ecosystem Open Weight License; licence terms to review) |
| C5 | Not verified | Not verified |

## 2. Request profiles (from the contract)

### 2.1 Token profiles

Contract §8.2 caps the context at about 15,000 input tokens plus the system prompt. `provider-recommendation.md` §4.1 estimates the system prompt and tool definition at 1,500 to 2,500 tokens. Contract §11 caps output at `AI_MAX_OUTPUT_TOKENS` = 4,000.

| Profile | Input tokens | Output tokens | Basis |
|---|---|---|---|
| **Typical** | 8,000 | 1,000 | Weighted average of the per-intent estimates in `provider-recommendation.md` §4.1 |
| **At the caps** | 17,500 | 4,000 | 15,000 context + 2,500 system prompt; output at its cap |

Token counts depend on each provider's tokenizer, so the same request is billed as somewhat different counts. The figures ignore prompt caching, which lowers cost, and reasoning or "thinking" tokens billed as output, which raise it. Both must be measured (§4).

### 2.2 Teacher-month

The assumption is 20 requests per teaching day for 20 days, which is **400 requests per active teacher per month**. This is a planning assumption, not an observation.

### 2.3 Quota ceiling

With `AI_DAILY_TOKEN_QUOTA` = 300,000 and a 90 % input / 10 % output mix (270,000 in, 30,000 out), the most one user can cost per day is the "quota day" row in §3.1. Contract §11.1 allows a bounded overshoot of at most `AI_MAX_CONCURRENT_STREAMS` replies.

### 2.4 Candidate C5 not verified

Google Cloud's documentation pages could not be read in this session: the fetch of `docs.cloud.google.com` was denied by this session's permission settings. The Vertex AI pricing and SLA pages returned only their titles. Third-party blogs that list Gemini prices disagree with one another, so none of their figures are used. **Every C5 cell is "not available (not verified)"** until a person, or a session allowed to read those pages, fills them in from the official sources:
- `https://cloud.google.com/vertex-ai/generative-ai/pricing`
- `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance`
- `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations`
- `https://cloud.google.com/vertex-ai/sla`
- `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/quotas`

## 3. Published figures

All prices are list prices in USD per million tokens, standard (non-batch) tier, read on **2026-11-23**. "n/f" means the fact was not found on the official page that was read.

### 3.1 Cost

| | C1 Haiku 5.5 | C1 Sonnet 5.5 | C2 gpt-6-luna | C2 gpt-6.2-sol | C3 Small 4 | C3 Large 4 | C4 | C5 |
|---|---|---|---|---|---|---|---|---|
| Input | $0.10 ¹ | $2.00 | $0.10 | $2.00 | $0.15 | $0.70 | Infrastructure cost, no per-token fee | n/a |
| Cached input (read) | $0.01 | $0.10 | $0.01 | $0.10 | $0.015 | $0.07 | — | n/a |
| Output | $0.50 ¹ | $10.00 | $0.50 | $10.00 | $0.60 | $2.10 | — | n/a |
| Regional or residency uplift | ×1.1 for `inference_geo: "us"` | ×1.1 | ×1.1 on regional processing endpoints ² | ×1.1 ² | ×1.1 on the EU or US endpoint | ×1.1 | — | n/a |
| **Per request, typical** | $0.0013 | $0.026 | $0.0013 | $0.026 | $0.0018 | $0.0077 | n/a ³ | n/a |
| **Per request, at the caps** | $0.0038 | $0.075 | $0.0038 | $0.075 | $0.0050 | $0.021 | n/a ³ | n/a |
| **Per teacher-month, typical** (400 requests) | $0.52 | $10.40 | $0.52 | $10.40 | $0.72 | $3.08 | n/a ³ | n/a |
| **Per teacher-month, at the caps** | $1.50 | $30.00 | $1.50 | $30.00 | $2.01 | $8.26 | n/a ³ | n/a |
| **Quota day, maximum per user** (§2.3) | $0.042 | $0.84 | $0.042 | $0.84 | $0.059 | $0.25 | n/a ³ | n/a |

Add 10 % to every computed row when a regional endpoint is required.

¹ Haiku 5.5 prices apply to prompts of up to 100,000 tokens, which covers every request this contract allows.
² OpenAI applies the 10 % uplift to models released on or after 2026-03-05. Data residency is set per project at creation and needs a sales contact.
³ Self-hosting cost is GPU hosting plus operations. It depends on hardware, utilisation and staffing, so it cannot be computed from a price list. To fill it in, size a deployment for the morning peak (`provider-recommendation.md` §4.3) and price it with the chosen host.

Sources: C1 `https://platform.claude.com/docs/en/about-claude/pricing`. C2 `https://developers.openai.com/api/docs/pricing`. C3 `https://docs.mistral.ai/inference/pricing` and `https://docs.mistral.ai/inference/regional-inference`. Mistral's marketing page `https://mistral.ai/pricing` quotes older figures for "Mistral Large" ($0.50 / $1.50) in its FAQ, so the docs table is used. C4 licences: `https://docs.mistral.ai/getting-started/models/models_overview/`.

### 3.2 Latency

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published time to first token | n/f | n/f | n/f | Depends on hardware | n/a |
| Published total time | n/f | n/f | n/f | Depends on hardware | n/a |

None of the pages read publishes latency figures. Latency is **only** available by measurement (§4). The targets to measure against are in `provider-recommendation.md` §4.2: time to first `delta` p95 ≤ 4 s, and a complete `WORKED_EXAMPLE` p95 ≤ 25 s.

### 3.3 Structured-output reliability

The criterion is **valid proposals as a share of attempts** on the §7 evaluation set. That is a measured figure, and none exists yet (§4). The published capability that determines how proposals can be built is:

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Strict JSON schema output | Yes (`output_config.format` `json_schema`) | Yes (`strict: true` with `json_schema`) | "Custom" structured outputs with a supplied schema; strict enforcement n/f | Depends on the serving stack | n/a |
| Strict tool or function calling | Yes (`strict: true` on tools) | Yes (strict mode) ⁴ | JSON-schema tool parameters; `tool_choice` `auto`, `any` or `none`; strict mode n/f | Depends on the serving stack | n/a |
| Works with streaming | Yes ⁴ | Yes ⁴ | n/f | Depends on the serving stack | n/a |
| Measured valid-proposal rate | **Not measured** | **Not measured** | **Not measured** | **Not measured** | **Not measured** |

⁴ From the fetch agent's summary of the part of a long page it did not quote word for word. Confirm on the page.

Sources: C1 `https://platform.claude.com/docs/en/build-with-claude/structured-outputs`. C2 `https://developers.openai.com/api/docs/guides/structured-outputs`. C3 `https://docs.mistral.ai/inference/conversations/structured-output` and `https://docs.mistral.ai/inference/conversations/function-calling`.

### 3.4 Availability

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published uptime SLA | n/f on the pages read | No API uptime percentage found. Enterprise mentions "SLAs" with no figures. The Services Agreement provides the service "as is". | Enterprise only: "custom SLAs"; no figure | The operator's own | n/a |
| Inference regions | `global` (default) or `us`. **No EU option.** The workspace geography is `us` only. | Regional processing: US, EU (EEA and Switzerland), Australia, India, Japan, UAE (some models). Storage only: Canada, Singapore, South Korea, UK. | Global, EU (`api.eu.mistral.ai`, data centres in EU and EFTA countries), US. The control plane is not regional. | Wherever the operator deploys | n/a |
| Rate limits | Spend-based tiers (Start, Build, Scale, Custom). For example, Haiku 5.5 on Start: 4,000 RPM, 2M input TPM, 400k output TPM. Cache reads do not count toward input TPM. | Spend-based tiers (Free, Build, Launch, Grow). For example, Build: 5,000 RPM; 1M TPM (Astra, Sol, Terra) or 2M TPM (Luna). | Tier figures n/f (the tier page returned 404) | The operator's own capacity | n/a |
| Status page | n/f | `https://status.openai.com` (linked, not read) | n/f | The operator's own | n/a |

Sources: C1 `https://platform.claude.com/docs/en/manage-claude/data-residency` and `https://platform.claude.com/docs/en/api/rate-limits`. C2 `https://developers.openai.com/api/docs/guides/data-residency`, `https://developers.openai.com/api/docs/guides/rate-limits` and `https://openai.com/policies/services-agreement/` (updated 2025-12-01). C3 `https://docs.mistral.ai/inference/regional-inference` and `https://mistral.ai/pricing`.

The contract's per-user limits (contract §11) protect cost. They do not guarantee provider capacity. At the morning peak, check that `teachers × 1 request per 30 s` fits the tier's RPM and TPM (`provider-recommendation.md` §4.3).

### 3.5 Privacy

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Training on API data | "Retained data is never used for model training without your express permission." | Not used for training unless the customer opts in (since 2023-03-01) | **The DPA lets Mistral train as a controller "unless Customer is or has opted-out of training."** An opt-out is needed. | None (the operator's own deployment) | n/a |
| Default retention of prompts and outputs | Not retained by default, except "Covered Models" (Fable and Mythos 5.x), which need 30 days. None of the §1 tiers is a Covered Model. | Up to 30 days for abuse monitoring | For "the duration of the Agreement"; the non-ZDR period for API calls n/f | The operator's own policy | n/a |
| Zero data retention | Per organisation, through sales. Covers Messages, structured outputs and data residency; excludes Batch and Files. | Needs OpenAI approval. Covers `/v1/responses` and `/v1/chat/completions`. | On request, reviewed by Mistral ("may approve or deny"). Covers `/v1/chat/completions`. | Not applicable | n/a |
| DPA | Not found on the pages read; Commercial Terms linked | Available for the API (form; `openai.com/policies/data-processing-addendum`, not read) | Available (`legal.mistral.ai/terms/data-processing-addendum`, effective 2026-07-27); SCCs for transfers; subprocessor list at `trust.mistral.ai/subprocessors` | Not needed with a third-party processor; hosting provider's DPA applies | n/a |
| Processing regions | See §3.4. EU schools have no EU inference option on the first-party API. Cloud-platform routes (Bedrock, Google Cloud) set the region by endpoint and were not assessed. | EU regional processing available. UK is storage only. | EU inference available | The operator's choice | n/a |
| Certifications noted | HIPAA-eligible (BAA) | SOC 2 Type 2; BAA on request | n/f | The operator's own | n/a |

**Suitability for schools, against `provider-recommendation.md` §5.5.** Pupils are never data subjects in prompts (contract §8.6), so the data at stake is teachers' text and board content. The open points per candidate are:
- **C1:** no EU or UK processing region on the first-party API, and the DPA was not read.
- **C2:** EU processing needs a project created with residency through sales; the 30-day abuse-monitoring retention applies unless ZDR is approved; UK processing is not offered.
- **C3:** training opt-out must be confirmed in the contract; the default retention period for API calls was not found; ZDR is discretionary.
- **C4:** strongest on data location, weakest on operations (uptime, scaling and security are the operator's responsibility). Licence terms for Mistral Large 4 need review.
- **C5:** not assessed.

Sources: C1 `https://platform.claude.com/docs/en/manage-claude/api-and-data-retention`. C2 `https://developers.openai.com/api/docs/guides/your-data` and `https://openai.com/enterprise-privacy/` (updated 2026-01-08). C3 `https://legal.mistral.ai/terms/data-processing-addendum` and `https://docs.mistral.ai/admin/monitor-comply/zero-data-retention`.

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
| C1 Haiku 5.5, C2 gpt-6-luna | about $1.70 |
| C3 Small 4 | about $2.30 |
| C3 Large 4 | about $9.30 |
| C1 Sonnet 5.5, C2 gpt-6.2-sol | about $34 |

The total for these six hosted models is about **$83**, before regional uplift and reasoning tokens. C4 needs a GPU host for the run, priced separately. Two blockers come first: the evaluation set must be written (`docs/modules/ai-assistant/eval/`, Agent 6), and the runner must exist behind the `AiProvider` port (backend test sources, Agent 3, A3-T7).

## 5. How the decision will be made (no recommendation yet)

`provider-recommendation.md` §7.4 still applies. Among the candidates that pass every §7.3 threshold, choose the cheapest per completed task. If costs are within 20 %, choose the lower p95 latency. If none passes, AI stays disabled. Privacy (§3.5) is a **gate before** cost: a candidate whose terms fail the deployment's requirements is excluded whatever it costs.

A recommendation is written here only when all of these hold:
- [ ] C5 cells are filled from official pages, or C5 is withdrawn by the Architect.
- [ ] Every "n/f" cell is resolved or confirmed "not available" with the provider.
- [ ] The measured runs in §4 are approved, run and recorded with dates.
- [ ] Each candidate's DPA is read for the target deployment region.

## 6. Re-verification checklist (on the day ADR-009 is decided)

- [ ] Re-read every source URL in §3 and update figures and dates.
- [ ] Confirm the model IDs in §1 are current and not deprecated.
- [ ] Confirm the structured-output and streaming items marked ⁴.
- [ ] Record the provider tier the deployment would actually be on, and its rate limits.
- [ ] Record the name of the person who verified, and the date.
