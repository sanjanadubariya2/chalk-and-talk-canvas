# AI Provider Comparison (A6-T5, input to ADR-009)

Status: **Proposal. Published figures only, read on 2026-12-07. No measured figures. This document does not choose or recommend a provider.** ADR-009 is decided by the product owner and the Lead Architect (delivery plan §4 "Agent 6" and §5; MPD §6 and §7 gate 5). §5 lists the trade-offs and the criteria that decide; it does not rank the candidates.
Author: Agent 6 · Companions: [`ai-contract-proposal.md`](./ai-contract-proposal.md) (revision 4, approved), [`provider-recommendation.md`](./provider-recommendation.md) (cost model, latency targets, privacy rules and evaluation method; its §8 is superseded)
Last updated: 2026-12-07 (revision 4 of this document)

## 0. Read this first

- **Provider-independent (ADR-009, CR-AR-4).** The contract, the code and the defaults name no provider. This document compares candidates for the operator's `AI_PROVIDER` adapter behind the backend `AiProvider` port. It changes no contract and configures nothing.
- **No choice is made here.** The previous revision (PR #45) carried a provisional recommendation that the Architect had asked for. The delivery plan (PR #79, §4 "Agent 6") now says Agent 6 does not choose, so that recommendation is **withdrawn**. §5 states the decision questions, the eligibility each answer leaves, and the trade-offs.
- **Published and measured figures are kept apart.** §3 holds only published figures from the providers' own documentation, pricing and legal pages, each with its URL and the date it was read. §4 holds measured figures. **No measurement has been run, no API key was used and no paid API was called.** Every criterion that can only be measured (latency, valid-proposal rate) says "not measured".
- **"n/f"** means the fact was not found on the official page that was read. **"Not available"** means the provider does not publish it, or the page could not be read; the cell says which.
- **How the figures were collected.** An automated fetch tool read each official page and returned quotations and summaries. Pages marked **†** were re-read for this revision on 2026-12-07. The others were read for PR #45 earlier on 2026-12-07, or on 2026-11-23 where the cell says so. Prices and terms change often: **before ADR-009 is decided, a person must re-check every figure against the linked page** (§6).
- **Disclosure.** This document was drafted by an AI agent that runs on an Anthropic model, and Anthropic is candidate C1. The Architect and the product owner should allow for possible bias. To limit it, every candidate is held to the same criteria and the same arithmetic, the document makes no ranking, and the §5.4 decision rule puts measured results above any published claim, including claims in this document.

## 1. Candidates and tiers

| # | Candidate | Why it is included | Self-hosted or regional? |
|---|---|---|---|
| C1 | Anthropic Claude API (first-party) | Constrained-decoding structured outputs and strict tools; considered in the superseded `provider-recommendation.md` §8 | Global or US-only inference; no EU or UK option on the first-party API (§3.4) |
| C2 | OpenAI API | Widely used; strict structured outputs | EU (EEA and Switzerland) regional processing, and others (§3.4) |
| C3 | Mistral AI API (Mistral AI Studio, formerly La Plateforme) | EU-headquartered provider with an EU endpoint | **Regional:** EU and US endpoints (§3.4) |
| C4 | Self-hosted open-weight model, for example Mistral Small 4 (Apache 2.0), on infrastructure the operator chooses | Data stays on the operator's infrastructure | **Self-hosted** |
| C5 | Google Gemini on Vertex AI (Google Cloud "Agent Platform") | EU multi-region and some UK processing under Google Cloud terms | **Regional:** `eu` multi-region; some models in London (§3.4) |
| C1b-AWS | Claude through Amazon Bedrock ("Claude in Amazon Bedrock", `bedrock-mantle` endpoint) | Same models as C1 under AWS data handling; added at the Architect's request (revision 4) | **Regional:** EU inference profile, single-region endpoints in Stockholm and Ireland (§3.10) |
| C1b-GCP | Claude on Google Cloud (Google managed, Vertex AI) | Same models as C1 under Google Cloud data governance; added at the Architect's request | **Regional:** `eu` multi-region (§3.10) |
| C2b | OpenAI models sold by Azure (Azure OpenAI in Microsoft Foundry) | Same models as C2 under Microsoft terms; added at the Architect's request | **Regional:** EU Data Zone (§3.10) |

C1b and C2b are **sub-routes**: the same model families as C1 and C2, sold and run by a cloud provider under that provider's terms. They are assessed separately in §3.10, because their prices, regions, limits and data terms differ from the first-party APIs. Where §3.10 says nothing about a criterion, nothing was found; the first-party figure in §3.1 to §3.9 must **not** be assumed to carry over.

Each hosted candidate is compared at a low-cost tier and a mid tier. Which tier a deployment would use is settled by the evaluation (§4), not here.

| Candidate | Low-cost tier | Mid tier |
|---|---|---|
| C1 | Claude Haiku 5.5 | Claude Sonnet 5.5 |
| C2 | `gpt-6-luna` | `gpt-6.2-sol` |
| C3 | Mistral Small 4 | Mistral Large 4 |
| C4 | Mistral Small 4 (open weights) | Mistral Large 4 (Mistral Ecosystem Open Weight License; terms to review) |
| C5 | Gemini 3.5 Flash-Lite | Gemini 3.8 Flash |
| C1b-AWS | Claude Haiku 5.5 (`anthropic.claude-haiku-5-5`) | Claude Sonnet 5.5 (`anthropic.claude-sonnet-5-5`) |
| C1b-GCP | Claude Haiku 5.5 | Claude Sonnet 5.5 |
| C2b | `gpt-6-luna` (version 2026-09-22) | `gpt-6.2-sol` (version 2026-11-17) |

For C5, Google also lists "Gemini 4 Hydrogen" at the same price as Gemini 3.8 Flash from 2027 ($1.50 / $7.50)†, so the C5 mid-tier cost rows would not change if the evaluation used it instead. Google's newest "Pro" model is "Gemini 3.1 Pro Preview"; it is a preview, so it is not a tier here.

## 2. Request profiles and method

### 2.1 Token profiles

Contract §8.2 caps the context at about 15,000 input tokens plus the system prompt. `provider-recommendation.md` §4.1 estimates the system prompt and tool definition at 1,500 to 2,500 tokens. Contract §11 caps output at `AI_MAX_OUTPUT_TOKENS` = 4,000.

| Profile | Input tokens | Output tokens | Basis |
|---|---|---|---|
| **Typical teaching request** | 8,000 | 1,000 | Weighted average of the per-intent estimates in `provider-recommendation.md` §4.1 (for example `WORKED_EXAMPLE` 7,000 / 1,000; `LESSON_NOTES` 12,000 / 1,500) |
| **At the caps** | 17,500 | 4,000 | 15,000 context + 2,500 system prompt; output at its cap |

### 2.2 Formula

```
cost per request = inputTokens × inputPrice / 1,000,000
                 + outputTokens × outputPrice / 1,000,000
```

This leaves out three effects, all of which must be measured (§4):
- **Prompt caching** lowers cost (the system prompt and tool definition repeat on every request).
- **Reasoning or "thinking" tokens** are billed as output and raise cost. Google states that its output prices include thinking tokens†.
- **Tokenizers differ.** The same request is a different number of tokens on each provider. Anthropic says its Claude 4.7 and later tokenizer "produces approximately 30% more tokens for the same text"† than its earlier one; the other providers publish no comparable figure. §3.1 shows the effect of +30 % on C1 as a sensitivity row, because it is the only published figure.

### 2.3 Teacher-month and quota day

- **Teacher-month:** 20 requests per teaching day for 20 days = **400 requests per active teacher per month**. This is a planning assumption, not an observation.
- **Quota day:** with `AI_DAILY_TOKEN_QUOTA` = 300,000 and a 90 % input / 10 % output mix, that is 270,000 input and 30,000 output tokens: the most one user can cost per day. Contract §11.1 allows a bounded overshoot of at most `AI_MAX_CONCURRENT_STREAMS` replies.

### 2.4 Morning peak

`provider-recommendation.md` §4.3 asks that `teachers × 1 request per 30 s` fit the provider's limits. Per active teacher at the typical profile that is **2 requests, 16,000 input tokens and 2,000 output tokens per minute**. §3.5 divides each published limit by these figures.

### 2.5 What could not be read

These official Google Cloud pages returned only their titles to the fetch tool, again on 2026-12-07†, so their content is **not available**:
- Vertex AI (Agent Platform) generative AI pricing: `https://cloud.google.com/vertex-ai/generative-ai/pricing`
- Vertex AI SLA: `https://cloud.google.com/vertex-ai/sla`

The C5 prices in §3.1 therefore come from the **Gemini Developer API** price list, which may differ from Vertex AI rates. Treat the C5 cost rows as an estimate until the Vertex price list is read.

For the sub-routes (§3.10), these prices are also **not available**:
- C1b-AWS: the Amazon Bedrock pricing page (`https://aws.amazon.com/bedrock/pricing/`†) was read, but its Claude Haiku 5.5 and Claude Sonnet 5.5 price rows were not in the content returned.
- C1b-GCP: Anthropic's page sends readers to the Vertex AI pricing page, which is the unreadable page above.
- C2b: on the Azure OpenAI pricing page (`https://azure.microsoft.com/en-us/pricing/details/azure-openai/`†), every price cell for GPT-6 Luna and GPT-6.2 Sol came back as a blank placeholder ("$-"). The prices appear to be filled in by script, which the fetch tool does not run. The Azure pricing calculator was not used.

## 3. Published figures

All prices are list prices in USD per million tokens, standard (non-batch) tier, short context.

### 3.1 Cost per typical teaching request, with the arithmetic

**List prices†**

| Model | Input | Cached input (read) | Output | Regional or residency uplift |
|---|---|---|---|---|
| C1 Claude Haiku 5.5 (prompts ≤ 100,000 tokens) | $0.10 | $0.01 | $0.50 | ×1.1 with `inference_geo: "us"` |
| C1 Claude Sonnet 5.5 | $2.00 | $0.10 | $10.00 | ×1.1 with `inference_geo: "us"` |
| C2 `gpt-6-luna` | $0.10 | $0.01 | $0.50 | +10 % on regional processing endpoints (models released on or after 2026-03-05) |
| C2 `gpt-6.2-sol` | $2.00 | $0.10 | $10.00 | +10 %, as above |
| C3 Mistral Small 4 | $0.15 | not listed | $0.60 | "Regional inference (+10%)"; which columns it applies to is not stated |
| C3 Mistral Large 4 | $0.70 | $0.07 | $2.10 | as above |
| C5 Gemini 3.5 Flash-Lite ¹ | $0.30 | $0.03 (+ storage per hour) | $2.50 (includes thinking) | Not available (Vertex price list unread) |
| C5 Gemini 3.8 Flash ¹ ² | $1.50 ($0.75 until 2026-12-31) | $0.15 ($0.075) | $7.50 ($3.75) (includes thinking) | Not available |
| C4 self-hosted | no per-token fee | — | — | — |

¹ Gemini **Developer API** paid-tier prices, not Vertex AI prices (§2.5). The free tier is excluded: Google's price list says free-tier content is used to improve its products and paid-tier content is not†.
² Introductory prices end on 2026-12-31. The arithmetic uses the 2027 prices, because no deployment would start before then.

**Typical request (8,000 input, 1,000 output tokens)**

| Model | Input: 8,000 × price / 1M | Output: 1,000 × price / 1M | **Per request** | **Per teacher-month** (× 400) |
|---|---|---|---|---|
| C1 Haiku 5.5 | 8,000 × 0.10 = $0.00080 | 1,000 × 0.50 = $0.00050 | **$0.0013** | **$0.52** |
| C1 Sonnet 5.5 | 8,000 × 2.00 = $0.01600 | 1,000 × 10.00 = $0.01000 | **$0.0260** | **$10.40** |
| C2 `gpt-6-luna` | 8,000 × 0.10 = $0.00080 | 1,000 × 0.50 = $0.00050 | **$0.0013** | **$0.52** |
| C2 `gpt-6.2-sol` | 8,000 × 2.00 = $0.01600 | 1,000 × 10.00 = $0.01000 | **$0.0260** | **$10.40** |
| C3 Small 4 | 8,000 × 0.15 = $0.00120 | 1,000 × 0.60 = $0.00060 | **$0.0018** | **$0.72** |
| C3 Large 4 | 8,000 × 0.70 = $0.00560 | 1,000 × 2.10 = $0.00210 | **$0.0077** | **$3.08** |
| C5 3.5 Flash-Lite | 8,000 × 0.30 = $0.00240 | 1,000 × 2.50 = $0.00250 | **$0.0049** | **$1.96** |
| C5 3.8 Flash (2027) | 8,000 × 1.50 = $0.01200 | 1,000 × 7.50 = $0.00750 | **$0.0195** | **$7.80** |
| C4 | n/a ³ | n/a ³ | n/a ³ | n/a ³ |

**At the caps (17,500 input, 4,000 output tokens)**

| Model | Input | Output | **Per request** | **Per teacher-month** (× 400) |
|---|---|---|---|---|
| C1 Haiku 5.5 / C2 `gpt-6-luna` | 17,500 × 0.10 = $0.00175 | 4,000 × 0.50 = $0.00200 | **$0.0038** | **$1.50** |
| C1 Sonnet 5.5 / C2 `gpt-6.2-sol` | 17,500 × 2.00 = $0.03500 | 4,000 × 10.00 = $0.04000 | **$0.0750** | **$30.00** |
| C3 Small 4 | 17,500 × 0.15 = $0.00263 | 4,000 × 0.60 = $0.00240 | **$0.0050** | **$2.01** |
| C3 Large 4 | 17,500 × 0.70 = $0.01225 | 4,000 × 2.10 = $0.00840 | **$0.0207** | **$8.26** |
| C5 3.5 Flash-Lite | 17,500 × 0.30 = $0.00525 | 4,000 × 2.50 = $0.01000 | **$0.0153** | **$6.10** |
| C5 3.8 Flash (2027) | 17,500 × 1.50 = $0.02625 | 4,000 × 7.50 = $0.03000 | **$0.0563** | **$22.50** |

**Quota day, the most one user can cost per day (270,000 input, 30,000 output tokens)**

| Model | Arithmetic | **Per user per day** |
|---|---|---|
| C1 Haiku 5.5 / C2 `gpt-6-luna` | 270,000 × 0.10 + 30,000 × 0.50 = $0.027 + $0.015 | **$0.042** |
| C1 Sonnet 5.5 / C2 `gpt-6.2-sol` | $0.540 + $0.300 | **$0.84** |
| C3 Small 4 | $0.0405 + $0.018 | **$0.059** |
| C3 Large 4 | $0.189 + $0.063 | **$0.25** |
| C5 3.5 Flash-Lite | $0.081 + $0.075 | **$0.16** |
| C5 3.8 Flash (2027) | $0.405 + $0.225 | **$0.63** |

**Adjustments**
- **Regional endpoint:** multiply by 1.1 for C1 (`"us"` only), C2 and C3. Example: C2 `gpt-6-luna` in the EU, typical request: $0.0013 × 1.1 = **$0.00143**; teacher-month $0.57.
- **Tokenizer sensitivity, C1 only (§2.2):** if the same request is 30 % more tokens on C1, the typical request is 10,400 input and 1,300 output tokens. Haiku 5.5: 10,400 × 0.10 + 1,300 × 0.50 = $0.00104 + $0.00065 = **$0.0017** (teacher-month $0.68). Sonnet 5.5: $0.0208 + $0.0130 = **$0.0338** (teacher-month $13.52). Whether the other providers' tokenizers count more or fewer tokens than the 8,000 / 1,000 estimate is not published; only measurement settles it.
- **Caching example, C1 Haiku 5.5:** if the 2,500-token system prompt and tool definition are cache reads, input cost is 5,500 × 0.10 + 2,500 × 0.01 = $0.00055 + $0.000025 = $0.000575 instead of $0.00080. Cache writes cost extra (1.25× input for a 5-minute cache on C1†), so the saving depends on traffic. Every hosted candidate except C3 Small 4 lists a cache-read price.

³ Self-hosting cost is GPU hosting plus operations. It depends on hardware, utilisation and staffing, so it cannot be computed from a price list. To fill it in, size a deployment for the §2.4 morning peak and price it with the chosen host.

The sub-routes C1b and C2b have no cost rows: their price lists could not be read (§2.5, §3.10).

Sources: C1 `https://platform.claude.com/docs/en/about-claude/pricing`†. C2 `https://developers.openai.com/api/docs/pricing`† (short context ≤ 272K input tokens). C3 `https://docs.mistral.ai/inference/pricing`†. C5 `https://aistudio.google.com/docs/pricing`†. C4 licences: `https://docs.mistral.ai/getting-started/models/models_overview/` (read 2026-11-23).

### 3.2 Latency

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published time to first token | Not available (not published) | Not available | Not available | Depends on hardware | Not available |
| Published total time | Not available | Not available | Not available | Depends on hardware | Not available |
| Measured (§4) | Not measured | Not measured | Not measured | Not measured | Not measured |

None of the official pages read publishes latency figures. Two published facts affect latency: Anthropic and OpenAI both say that the first request with a new schema adds latency while the schema is compiled, and Anthropic caches compiled grammars for up to 24 hours from last use†. Latency is **only** available by measurement. The targets are in `provider-recommendation.md` §4.2: time to first `delta` p95 ≤ 4 s; a complete `WORKED_EXAMPLE` with proposal p95 ≤ 25 s.

### 3.3 Structured-output and tool-calling reliability

The criterion is **valid proposals as a share of attempts** on the evaluation set (`provider-recommendation.md` §7.3: model tool-call validity ≥ 98 %). That is a measured figure, and none exists. What each provider publishes about its guarantees:

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| JSON-schema output | Yes. "Structured outputs guarantee schema-compliant responses through constrained decoding." | Yes (`strict: true` with `json_schema`). The guarantee covers "completed, non-refusal model output"; refusals and truncated replies fall outside it. | "Custom" structured outputs with a supplied schema, described as "more reliable". A `"strict": true` field appears in the example; the page does not say what it guarantees†. | Depends on the serving stack | Yes (`response_format` with a schema). "While output is syntactically correct JSON, always validate values in your application." Some keywords (`minLength`, `maxLength`, `uniqueItems` and others) are not enforced. |
| Strict tool or function calling | Yes (`strict: true` on tools) | Yes (strict mode in function calling) | JSON-schema tool parameters; strict mode n/f (read 2026-11-23) | Depends on the serving stack | No strict mode documented. Structured output combined with function calling is "in preview" for Gemini 3 and 4 models. |
| Works with streaming | Yes ("Structured outputs also work with streaming") | Not stated on the page read | Not stated† | Depends on the serving stack | Yes ("streamed chunks are valid partial JSON strings") |
| Schema limits that matter to us | No recursive schemas; no `oneOf` (use `anyOf`); numeric bounds are not enforced and must be checked afterwards | A documented subset of JSON Schema | n/f | — | "Very large or deeply nested schemas may be rejected" |
| **Measured valid-proposal rate** | **Not measured** | **Not measured** | **Not measured** | **Not measured** | **Not measured** |

Whatever the provider, the server validates every proposal against the canvas schema (contract §7.5) and the client validates it again before preview. Published guarantees reduce retries; they do not replace validation.

Sources: C1 `https://platform.claude.com/docs/en/build-with-claude/structured-outputs`. C2 `https://developers.openai.com/api/docs/guides/structured-outputs`. C3 `https://docs.mistral.ai/inference/conversations/structured-output`† and `https://docs.mistral.ai/inference/conversations/structured-output/custom`†; function calling `https://docs.mistral.ai/inference/conversations/function-calling` (2026-11-23). C5 `https://aistudio.google.com/docs/structured-output`.

### 3.4 Availability and regions

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Published uptime SLA | n/f on the pages read | No API uptime percentage found; the Services Agreement provides the service "as is" (read 2026-11-23) | Enterprise only: "custom SLAs", no figure (read 2026-11-23) | The operator's own | Not available (the SLA page did not load†) |
| Inference regions | `global` (default) or `us`. "Only `"us"` and `"global"` are available." Workspace geography (data at rest): "`"us"` is the only available workspace geo"†. **No EU or UK option.** | Regional processing: US; Europe (EEA and Switzerland); Australia, Japan and India (`gpt-6-luna` only); UAE (specific models, via sales). Storage only, inference may run elsewhere: Canada, Singapore, South Korea, **UK**†. | Global; EU (`api.eu.mistral.ai`, "data centers in EU and EFTA countries"); US. "Regional inference does not make the Mistral control plane regional." | Wherever the operator deploys | `eu` multi-region "strictly covers data residency within EU member states". UK processing only for some models on `europe-west2` (London). Global endpoints "don't provide regional isolation or data residency guarantees". |
| How residency is enabled | Per request (`inference_geo`) or as a workspace default† | Contact sales for eligibility, then create a project with a region; the region cannot be changed after creation† | Use the regional endpoint | — | Choose the regional endpoint |
| Status page | n/f | `https://status.openai.com` (linked, not read) | n/f | The operator's own | n/f |

Sources: C1 `https://platform.claude.com/docs/en/manage-claude/data-residency`†. C2 `https://developers.openai.com/api/docs/guides/data-residency`† and `https://openai.com/policies/services-agreement/` (2026-11-23). C3 `https://docs.mistral.ai/inference/regional-inference` and `https://mistral.ai/pricing` (2026-11-23). C5 `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency` and `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations`.

### 3.5 Rate limits

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Tiers | Start, Build, Scale, Custom. New organisations "may start in the Evaluation tier, with limits below the standard limits"† | Free, Build ($5 credit), Launch ($100), Grow ($500)† | Set by plan (Free, Pay-as-you-go, Pro, Education, Team); numeric limits are shown only in the Admin Panel†: **not available** publicly | The operator's capacity | Free, then Tier 1 to 3 by billing and cumulative spend. Per-model limits are shown only in the AI Studio console. Vertex quotas not read. |
| Lowest paid tier, low-cost model | Haiku 5.5 on Start: 4,000 RPM, 2,000,000 input TPM, 400,000 output TPM† | `gpt-6-luna` on Build: 5,000 RPM, 2,000,000 TPM† | Not available | — | Not available |
| Lowest paid tier, mid model | Sonnet 5.5 on Start: 4,000 RPM, 2,000,000 ITPM, 400,000 OTPM† | Sol family on Build: 5,000 RPM, 1,000,000 TPM† (the page does not map `gpt-6.2-sol` to a row by name) | Not available | — | Not available |
| Monthly spend cap | Start $500, Build $1,000, Scale $200,000; at the cap requests fail until the next month unless the tier is raised† | Free $100, Build $500, Launch $5,000, Grow $200,000† | Not available | — | n/f |
| Notes | Cache reads do not count toward input TPM†. Ramp limits can return 429 after a sharp rise in traffic†. | Confirm per model in the organisation's Limits page† | Requests per second and tokens per minute are enforced separately | — | — |

**Morning-peak arithmetic (§2.4: 2 requests, 16,000 input and 2,000 output tokens per active teacher per minute), lowest paid tier, no caching:**

| Model | Binding limit | Teachers at peak |
|---|---|---|
| C1 Haiku 5.5 or Sonnet 5.5, Start | 2,000,000 ITPM ÷ 16,000 | **125** (RPM allows 2,000; OTPM allows 200). Build tier: 5,000,000 ÷ 16,000 = 312. With the 2,500-token system prompt cached: 2,000,000 ÷ 11,000 = 181 on Start. |
| C2 `gpt-6-luna`, Build | 2,000,000 TPM ÷ 18,000 (TPM assumed to count input and output) | **111** |
| C2 Sol family, Build | 1,000,000 TPM ÷ 18,000 | **55** |
| C3, C5 | Not published | Not available |
| C1b-AWS, C1b-GCP, C2b | See §3.10 | C1b-AWS 125; C1b-GCP not available; C2b EU Data Zone Tier 1: 5 |

Monthly spend caps also matter: at the typical profile on a mid model ($10.40 per teacher-month), C1's Start cap of $500 covers about 48 active teachers, and C2's Build cap of $500 the same. Low-cost models ($0.52) fit about 960 teachers under either cap. Higher tiers are reached by spend history, so a new deployment starts at the lowest limits.

Sources: C1 `https://platform.claude.com/docs/en/api/rate-limits`†. C2 `https://developers.openai.com/api/docs/guides/rate-limits`†. C3 `https://docs.mistral.ai/admin/billing-usage/usage-limits`†. C5 `https://aistudio.google.com/docs/rate-limits`.

### 3.6 Data retention

| | C1 | C2 | C3 | C4 | C5 (Vertex AI) |
|---|---|---|---|---|---|
| Default retention of prompts and outputs | "Conversation content (your prompts and Claude's outputs) is not retained by default"; the exception is "Covered Models" (the Fable and Mythos 5.x families), which need 30 days. No tier in §1 is a Covered Model†. | Abuse-monitoring logs "retained for up to 30 days", longer only if the law requires or to prevent harm† | No period stated in the Commercial Terms†. The DPA (read 2026-11-23) keeps data for "the duration of the Agreement"; inaccessible 30 days after access ends. | The operator's own policy | Caching is on by default and cached data is "deleted no later than 24 hours after it's written"; it can be turned off per project. Google "may log prompts to detect potential abuse"; no opt-out is described on the page. |
| Retention regardless of arrangement | Flagged content: "Anthropic may retain inputs and outputs for up to 2 years"† | Longer retention where required by law† | n/f | — | n/f |
| Zero data retention | Per organisation through sales ("Legacy ZDR"); covers the Messages API and structured outputs (only the JSON schema is cached, up to 24 hours); excludes Batch and Files. "Enterprise Frontier Safeguards" ZDR is in beta†. | "Subject to prior approval by OpenAI"; covers `/v1/chat/completions` and `/v1/responses`† | "Available on pay-as-you-go for supported stateless API calls"; "We review each request and may approve or deny it"; not for stateful APIs or preview models† | Not applicable | Possible if request-response logging stays off, caching is disabled and some features (Grounding with Google Search or Maps) are not used |

Our own retention is separate and provider-independent: conversations are stored by the backend (contract §12) and can be deleted by the teacher (`DELETE /ai/conversations/{id}`, contract §4.5).

Sources: C1 `https://platform.claude.com/docs/en/manage-claude/api-and-data-retention`†. C2 `https://developers.openai.com/api/docs/guides/your-data`†. C3 `https://legal.mistral.ai/terms/commercial-terms-of-service`† (effective 2026-09-25), `https://docs.mistral.ai/admin/monitor-comply/privacy-data-controls`†, `https://legal.mistral.ai/terms/data-processing-addendum` (2026-11-23). C5 `https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance`.

### 3.7 Use of data for training

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Training on API data | "Retained data is never used for model training without your express permission."† | "data sent to the OpenAI API is not used to train or improve OpenAI models" unless the customer opts in† | Commercial Terms §4.2: Mistral "will not use Customer Data or Outputs to train its artificial intelligence models except" in listed cases, which include "products that opt in by default when the customer has not opted out", Feedback, and Labs or Preview models†. The help centre describes an API opt-out toggle in the Admin panel ("Vibe and API opt-out toggles are separate") but does not state the API default†. The DPA (2026-11-23) lets Mistral train as a controller "unless Customer is or has opted-out". | None (the operator's own deployment) | Google Cloud Service Specific Terms §18: "Google will not use Customer Data to train or fine-tune any AI/ML models without Customer's prior permission or instruction."† |
| Default | Off | Off | **Not stated for the API; set the opt-out explicitly and confirm it in the contract** | Off | Off (paid Vertex). The free Gemini Developer API tier is used to improve Google's products and is excluded (§3.1 ¹). |

Sources: as §3.6, plus C3 `https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training`† and C5 `https://cloud.google.com/terms/service-terms`†.

### 3.8 Privacy terms: DPA, processing regions, certifications

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| DPA | Not found on the pages read; Commercial Terms linked | Available for the API (`openai.com/policies/data-processing-addendum`, not read) | Available (`legal.mistral.ai/terms/data-processing-addendum`, effective 2026-07-27); SCCs for transfers; subprocessor list at `trust.mistral.ai/subprocessors` | The hosting provider's DPA | Google Cloud terms (not read in this task) |
| Processing regions | §3.4: no EU or UK inference on the first-party API | EU processing available; UK storage only | EU and EFTA data centres on the EU endpoint | The operator's choice | EU multi-region; UK for some models |
| Certifications noted | HIPAA readiness (BAA) | SOC 2 Type 2; BAA on request (2026-11-23) | n/f | The operator's own | n/f |

### 3.9 Education and child-data terms

Context for these terms (MPD §1 and §4.2; contract §8.6):
- Teachers are the only account holders, and only teachers use the Copilot. There are **no student accounts in v1**.
- Pupils can still see the product. A board is shown on a classroom panel, and students may *view* a board read-only through a teacher's view link. AI output a teacher accepts becomes board content that pupils may see.
- The server never sends user identity, asset names, pixels or PDF text (contract §8.6). What teachers type can still contain a pupil's name; the organisational rule against that is in `provider-recommendation.md` §5.

| | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Minimum age or restriction on minors | Organisations "providing minors with the ability to directly interact with products that incorporate our API(s)" must add safeguards: examples include age verification, content moderation, monitoring and reporting, educational resources and a child-safety system prompt Anthropic "may provide". "Organizations must disclose to their users that they are interacting with an AI system rather than a human." "Anthropic will periodically audit organizations for compliance with these safeguards."† (updated 2026-03-16) | "Organizations serving minors must comply with all applicable child protection, safety, and privacy laws", naming COPPA. "You should not use OpenAI services to process any personal data of children under 13 or the applicable age of digital consent without first implementing zero data retention in our API." Age assurance "where required by law or appropriate for the use case."† | Commercial Terms §2.2(c): the customer must not "include any personal information of children under 13 or the applicable age of digital consent as Customer Data" or "allow minors to use the Mistral AI Products without legally adequate consent from their parent or guardian"† | No provider terms. Mistral Small 4 is Apache 2.0 (no use restriction); Mistral Large 4's licence terms need review. The operator carries all compliance. | **Gemini API terms:** "You must be 18 years of age or older to use the APIs", and API clients must not be "directed towards or … likely to be accessed by individuals under the age of 18"† (effective 2026-03-23). **Google Cloud Service Specific Terms §20(d), which cover Vertex AI:** "Customer will not, and will not allow End Users to, use a Generative AI Service as part of a website, Customer Application, or other online service that is directed towards or is likely to be accessed by individuals under the age of 18."† |
| Education-specific terms | n/f | n/f | The plan list includes an "Education" plan†; its terms were not read | — | n/f (Google Workspace for Education terms were not assessed) |
| What it would mean for this product | Pupils do not interact with the Copilot directly, so the safeguards may not apply. Whether showing accepted output to pupils counts as "direct interaction" is a legal reading. | Keep pupils' personal data out of prompts (already the rule), or obtain ZDR before any under-13 data could be processed | Same as C2, without a ZDR route named for this case | The operator decides | **Potentially excluding.** If the product counts as "likely to be accessed by individuals under the age of 18" (pupils see boards in class and through view links), these terms forbid using C5 for it, unless Google agrees otherwise. This is a legal question for the product owner. |

Sources: C1 `https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors`†. C2 `https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance`†. C3 `https://legal.mistral.ai/terms/commercial-terms-of-service`† and `https://docs.mistral.ai/admin/billing-usage/usage-limits`†. C5 `https://aistudio.google.com/docs/terms`† (redirected from `ai.google.dev/gemini-api/terms`) and `https://cloud.google.com/terms/service-terms`†. Not read: OpenAI Business Terms and Services Agreement (a search snippet shows a clause on personal information of children under 13 and parental consent; it needs reading in full), Anthropic Commercial Terms, Google Cloud education terms.

### 3.10 Cloud sub-routes C1b and C2b

All pages in this section were read on 2026-12-07 (†). The same evidence rules apply: published facts only, "n/f" when the page read does not state it, "not available" when the provider does not publish it or the page could not be read. **No first-party fact from §3.1 to §3.9 is carried over**, even where the model is the same.

**Cost, latency and model support**

| | C1b-AWS (Claude in Amazon Bedrock) | C1b-GCP (Claude on Google Cloud, Google managed) | C2b (Azure OpenAI in Microsoft Foundry) |
|---|---|---|---|
| List prices, both tiers | **Not available** (§2.5) | **Not available** (§2.5) | **Not available** (§2.5) |
| Published price relation | Global endpoint: "No pricing premium". Regional endpoints and inference profiles "carry a 10 percent pricing premium over global endpoints" | Multi-region and regional endpoints cost 10 % more than global | Separate price rows for Global and Data Zone, for short and long context, and for cache writes; all values blank in the page read |
| Cost per typical request, teacher-month, quota day | Not available (no price) | Not available (no price) | Not available (no price) |
| Latency | Not available; not measured | Not available; not measured | Not available; not measured. Microsoft says Global Standard customers "with high sustained levels of usage might see more variabilities in response latency" |
| Haiku 5.5 / `gpt-6-luna` and Sonnet 5.5 / `gpt-6.2-sol` offered | Yes. Access for both is "See Access": "Amazon Bedrock sets access criteria for each Claude model individually"; the criteria are in the AWS console, not read | Yes (Anthropic's Google Cloud page) | Yes. "Some quota tiers require quota requests for the GPT-6 family to deploy these models. Tier 5 and Tier 6 subscriptions have quota by default." |
| JSON-schema output | "Structured outputs" listed as supported. The C1 constrained-decoding wording (§3.3) is from the Claude API page and is not repeated here | Structured outputs supported | "Structured outputs" listed for both models |
| Tool calling | "Tool use" supported; strict tool mode n/f | n/f | `gpt-6-luna`: "Functions, tools, and parallel tool calling". `gpt-6.2-sol`: the same, "(Responses API only)". Strict mode n/f (Azure structured-output guide not read) |
| Streaming | "standard SSE streaming" | n/f | `gpt-6-luna`: "Streaming" listed. `gpt-6.2-sol`: not listed in its capability row |
| Not supported | Message Batches, Files API, server-side tools, server-side fallback | n/f | — |

**Regions, limits and availability**

| | C1b-AWS | C1b-GCP | C2b |
|---|---|---|---|
| Inference regions | **Global** ("dynamic routing across all available regions"). **EU inference profile**: Frankfurt, Zurich, Stockholm, Milan, Spain, Ireland, London and Paris; Zurich and London are outside the EU. **Single region without a profile ("In-region only")** in Europe: Stockholm (`eu-north-1`) and Ireland (`eu-west-1`) only. The region table is for the endpoint, not per model; per-model availability must be confirmed with AWS | **Global**; **multi-region** `us` or `eu` ("any region in the European Union"); single-region endpoints serve only Sonnet 4.6 and earlier, so not these tiers | **Global Standard**: "may be processed in any geography where the relevant model sold by Azure is deployed". **Data Zone (EU)**: "may be processed in that or any other European Union Member Nation"; listed for both models in EU regions including France Central, Germany West Central, Italy North, Poland Central, Spain Central, Sweden Central and West Europe. Data at rest, "including the abuse monitoring data store", stays in the customer-designated geography. **Standard (single region)**: neither model is listed |
| UK-only processing | No: London is in the Global and EU routes but is not "In-region only" | No | No: UK South is listed for Global Standard only, which can process anywhere |
| Published uptime SLA | n/f (not read) | n/f (not read) | n/f (not read) |
| Rate limits | Default "2 million input tokens per minute"; up to 5,000,000 input and 500,000 output TPM "without additional Anthropic approval". RPM is set by AWS: **not available** | Quotas are on Google's page, not read: **not available** | Subscription quota tiers: Free, then 1 to 6. The tier depends on usage, payment history, the Azure offer and any enterprise agreement. **Tier 1**, both models: Data Zone 100 RPM and 100,000 TPM; Global 250 RPM and 250,000 TPM. **Tier 2**: Data Zone 333 RPM and 333,000 TPM; Global 1,000 RPM and 1,000,000 TPM. Free-tier subscriptions cannot request increases |
| Morning peak (§2.4), lowest published quota | 2,000,000 ÷ 16,000 = **125** teachers (RPM not available) | Not available | EU Data Zone, Tier 1: 100,000 ÷ 18,000 = **5** teachers (RPM allows 50). Global, Tier 1: 250,000 ÷ 18,000 = **13**. EU Data Zone, Tier 2: 333,000 ÷ 18,000 = **18**. TPM is assumed to count input and output, as for C2 |
| Monthly spend cap | n/f | n/f | n/f. Microsoft: "quota isn't the recommended tool for managing costs" |

**Data, training and terms**

| | C1b-AWS | C1b-GCP | C2b |
|---|---|---|---|
| Who handles the data | "Amazon Bedrock governs data handling" (Anthropic). Anthropic personnel have "zero operator access". Model providers "don't have access to Amazon Bedrock logs or to customer prompts and completions" (AWS) | "Data governance follows Google Cloud" (Anthropic's page); the Google Cloud page for partner models was not read | Microsoft hosts the models; they "do NOT interact with any services operated by" OpenAI. Prompts and completions are "NOT available to OpenAI" |
| Default retention of prompts and outputs | Set by the customer per account, project and Region. Mode `none`: "Zero data retention. No request or response data is written to durable storage by AWS or shared with the model provider." Mode `default`: the model's own policy; "AWS may retain the data for safety and abuse-prevention purposes." Models that need retention are listed by name: Claude Fable 5, 5.1 and 5.2 (all traffic, up to 30 days, possible human review by AWS) and some OpenAI models. **Haiku 5.5 and Sonnet 5.5 are not on that list**; whether `none` is in their `allowed_modes` must be checked through the models endpoint. "Amazon Bedrock does not share your content with model providers for any current mode." An organisation can enforce `none` with a service control policy | n/f for partner models. The C5 facts in §3.6 describe Google's governance for Gemini and are not assumed to apply | Abuse monitoring: prompts and completions flagged for human review are stored in a data store in the customer's geography; **the period is not stated** on the pages read. Automated review does not store them. Reviewers for deployments in the European Economic Area are "located in the European Economic Area". Stateful features (Responses API storage, Assistants threads, stored completions) keep data until the customer deletes it |
| Zero retention | `none` mode, set by the customer, for models that allow it. ZDR for models that require retention is "evaluated on a per-account, per-model basis" | n/f | **Modified abuse monitoring** (no storage, no human review) needs an application under "Limited Access eligibility criteria". "For models made available on or after November 1, 2026, Modified Abuse Monitoring will no longer be available, beginning on a future date to be announced." The `gpt-6.2-sol` version is dated 2026-11-17; `gpt-6-luna` is 2026-09-22 |
| Training on API data | Anthropic on Bedrock Commercial Terms: "Anthropic may not train models on Customer Content from Services." | n/f for partner models (Google's §18 statement in §3.7 is about Customer Data in Google services; whether it covers Claude was not confirmed) | Prompts and completions "are NOT used to train any generative AI foundation models without your permission or instruction" |
| DPA | Anthropic on Bedrock terms: data "will be processed in accordance with the Anthropic Data Processing Addendum" (not read). AWS GDPR material is linked, not read | Google Cloud terms (not read) | The Microsoft Products and Services Data Protection Addendum "governs data processing" (not read) |
| Certifications | n/f | n/f | n/f (Microsoft compliance offerings linked, not read) |
| Minimum age or restriction on minors | "Anthropic on Bedrock - Commercial Terms of Service" (version 2025-08-18) apply and incorporate Anthropic's Usage Policy. The terms read do not mention minors; they say "Services under these Terms are not for consumer use." Whether C1's minors guidance (§3.9) applies through the Usage Policy was not checked: the Usage Policy was not read. AWS Service Terms on minors: not read | Google Cloud Service Specific Terms §20(d) (quoted in §3.9) forbids using "a Generative AI Service" in a service "likely to be accessed by individuals under the age of 18". **Whether Claude on Vertex counts as a Generative AI Service under those terms, or is governed only by Anthropic's terms, was not confirmed.** If it does, the C5 reading applies (potentially excluding) | Microsoft Enterprise AI Services Code of Conduct (version 4.0, 2026-05-01): no minimum age or under-18 restriction found. Usage restriction 7 forbids using the services "To exploit any of the vulnerabilities of a person due to their age, disability, or a specific socio- or economic situation" to distort behaviour in a harmful way. Requirement 8: "Provide all necessary notices and obtain all necessary consents as required by applicable law". The Microsoft Product Terms were not read |

Sources (all †): `https://platform.claude.com/docs/en/build-with-claude/claude-in-amazon-bedrock`; `https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed`; `https://aws.amazon.com/bedrock/pricing/`; `https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html`; `https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html`; `https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html`; `https://aws.amazon.com/legal/bedrock/third-party-models/` (first part of the page only); `https://azure.microsoft.com/en-us/pricing/details/azure-openai/`; `https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy` (changed 2026-11-17); `https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/abuse-monitoring`; `https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure`; `https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure-region-availability`; `https://learn.microsoft.com/en-us/azure/foundry/openai/quotas-limits`; `https://learn.microsoft.com/en-us/azure/foundry/foundry-models/quotas-limits`; `https://learn.microsoft.com/en-us/legal/ai-code-of-conduct`.

## 4. Measured figures

**None.** No run has been made. Measured runs need:
1. explicit cost approval from the product owner for each run, and
2. keys held by the operator, set in the runner's environment only and never committed.

| Criterion | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Time to first `delta` (p50, p95) | Not measured | Not measured | Not measured | Not measured | Not measured |
| Total time per intent (p50, p95) | Not measured | Not measured | Not measured | Not measured | Not measured |
| Valid proposals / attempts | Not measured | Not measured | Not measured | Not measured | Not measured |
| Cost per case from reported usage | Not measured | Not measured | Not measured | Not measured | Not measured |
| Teacher rubric, injection and over-refusal (`provider-recommendation.md` §7.3) | Not measured | Not measured | Not measured | Not measured | Not measured |

**Proposed run, for approval (not started).** Use the 150-case evaluation set from `provider-recommendation.md` §7.2, three runs per model so latency percentiles are stable: 450 requests per model. An upper bound at the "at the caps" figures in §3.1:

| Model | 450 × per-request cost at the caps |
|---|---|
| C1 Haiku 5.5, C2 `gpt-6-luna` | 450 × $0.00375 ≈ $1.70 each |
| C3 Small 4 | 450 × $0.00503 ≈ $2.30 |
| C5 3.5 Flash-Lite | 450 × $0.01525 ≈ $6.90 |
| C3 Large 4 | 450 × $0.02065 ≈ $9.30 |
| C5 3.8 Flash (2027) | 450 × $0.05625 ≈ $25 |
| C1 Sonnet 5.5, C2 `gpt-6.2-sol` | 450 × $0.075 ≈ $34 each |

All eight hosted models: about **$115**, before regional uplift and thinking tokens. The low-cost tier of each hosted candidate only: about **$13**. C4 needs a GPU host for the run, priced separately.

The sub-routes C1b and C2b are not measured either, and their run cost cannot be estimated until their prices are read (§2.5). A measured run on C1 or C2 does not stand in for C1b or C2b: the serving stack and its limits differ.

Blockers before any run: the evaluation set must be written (`docs/modules/ai-assistant/eval/`, Agent 6; not yet started), and the runner must exist behind the `AiProvider` port (backend test sources, Agent 3, after A3-T7).

## 5. Trade-offs and the criteria that decide (no recommendation)

### 5.1 Decision questions for the product owner

The published facts make some candidates ineligible depending on answers that only the product owner (with the deploying schools and their legal advisers) can give. In order:

| # | Question | Why it matters |
|---|---|---|
| Q1 | Must inference run in the EU, in the UK, or is any region acceptable? | Removes candidates outright (§3.4) |
| Q2 | Is Chalk-and-Talk "directed towards or likely to be accessed by individuals under the age of 18" in the sense of Google's terms, given that pupils see boards in class and through view links? | If yes, C5 is excluded (§3.9) |
| Q3 | Is up to 30 days of provider-side abuse-monitoring retention acceptable, or must retention be zero? | If zero, ZDR must be negotiated (C1, C2, C3 all need provider approval), or C4 is used (§3.6), or C1b-AWS is used with the `none` mode if the chosen models allow it (§3.10) |
| Q4 | Is a training opt-out that must be set by the customer acceptable, or must training be off by default? | Affects C3 (§3.7) |
| Q5 | What is the budget per active teacher-month? | Decides the tier, not usually the provider (§3.1) |
| Q6 | Is the operator willing to run GPU infrastructure? | Required for C4 |

### 5.2 Eligibility by answer (published facts only)

| Answer | C1 | C2 | C3 | C4 | C5 |
|---|---|---|---|---|---|
| Q1: any region | Eligible | Eligible | Eligible | Eligible | Eligible |
| Q1: EU only | **Not eligible** on the first-party API (see C1b, §3.10) | Eligible (EU project, via sales) | Eligible (EU endpoint; EU and EFTA data centres) | Eligible | Eligible (`eu` multi-region) |
| Q1: UK only | Not eligible | Not eligible (UK is storage only) | Not eligible (no UK endpoint published) | Eligible | Only models offered on `europe-west2` |
| Q2: yes | Eligible (safeguard terms to read, §3.9) | Eligible | Eligible | Eligible | **Not eligible** without a different agreement with Google |
| Q3: zero retention required | Needs Legacy ZDR (sales) | Needs ZDR (OpenAI approval) | Needs ZDR (Mistral may approve or deny) | Eligible | Needs logging and caching off; prompt logging for abuse detection has no documented opt-out |
| Q4: training must be off by default | Eligible | Eligible | Not confirmed (API default not stated) | Eligible | Eligible (paid tier) |

Sub-routes (§3.10):

| Answer | C1b-AWS | C1b-GCP | C2b |
|---|---|---|---|
| Q1: any region | Eligible | Eligible | Eligible |
| Q1: EU only | Eligible: single region in Stockholm or Ireland (+10 %). The EU inference profile also routes to London and Zurich | Eligible (`eu` multi-region, +10 %) | Eligible (EU Data Zone) |
| Q1: UK only | Not eligible (London is not "In-region only") | Not eligible | Not eligible (no single-region deployment for these models) |
| Q2: yes | Eligible on the terms read; the Anthropic Usage Policy and AWS Service Terms are unread | **Not confirmed**: depends on whether §20(d) covers Claude on Vertex | Eligible on the Code of Conduct read; the Product Terms are unread |
| Q3: zero retention required | Eligible if `none` is allowed for the chosen models (customer setting, no approval named) | Not confirmed (n/f) | Needs Modified Abuse Monitoring (Limited Access approval); announced to end for models made available on or after 2026-11-01, which includes `gpt-6.2-sol` |
| Q4: training must be off by default | Eligible | Not confirmed (n/f) | Eligible |

### 5.3 Trade-offs per candidate

Each line is a published fact from §3; none is a measured result.

- **C1 Anthropic.** For: no prompt or output retention by default (flagged content up to 2 years); training off; constrained-decoding guarantee for JSON output and strict tools, stated to work with streaming; lowest listed low-tier price, tied with C2. Against: no EU or UK inference on the first-party API; workspace data at rest in the US only; a minors-safeguards policy with audits whose reach over this product needs a legal reading; spend cap of $500 a month on the Start tier; tokenizer counts about 30 % more tokens than Anthropic's earlier one (cost sensitivity, §3.1).
- **C2 OpenAI.** For: EU regional processing; training off; strict structured outputs and strict function calling; lowest listed low-tier price, tied with C1; the highest published RPM on the lowest paid tier for the low-cost model. Against: 30-day abuse-monitoring retention unless ZDR is approved; EU residency needs a sales contact and a new project; UK is storage only; Sol-family TPM on the Build tier is half the Luna figure; under-13 data needs ZDR first.
- **C3 Mistral.** For: EU-headquartered; EU endpoint; low mid-tier price (Large 4 at $3.08 per teacher-month, typical). Against: the training default for the API is not stated, so an explicit opt-out is needed; retention for the duration of the agreement under the DPA; ZDR at Mistral's discretion; strict enforcement of structured output and tool calling not documented; no public rate-limit figures; no published SLA figure.
- **C4 Self-hosted.** For: data never leaves the operator's infrastructure; no provider retention, training or minors terms; any region. Against: GPU hosting and operations cost that cannot be computed from a price list; uptime, scaling, security and model updates are the operator's; structured-output reliability depends on the serving stack; Mistral Large 4's licence needs review.
- **C1b-AWS Claude in Amazon Bedrock.** For: zero retention is a customer setting (`none`) that can be enforced across an organisation, for models that allow it; content is not shared with Anthropic, and Anthropic has no operator access; single-region inference in Stockholm or Ireland; a default 2,000,000 input TPM. Against: prices, RPM and SLA not available; access to Haiku 5.5 and Sonnet 5.5 is set per model by AWS; the EU inference profile includes London and Zurich; no Batches or Files API; minors terms not fully read.
- **C1b-GCP Claude on Google Cloud.** For: `eu` multi-region processing. Against: prices, quotas, retention and training terms for partner models not available; the Google under-18 restriction may apply (not confirmed); no single-region endpoint for these tiers.
- **C2b Azure OpenAI.** For: EU Data Zone processing with data at rest in the customer's geography; not used for training and not available to OpenAI; EEA-based human reviewers for EEA deployments; no under-18 restriction found in the Code of Conduct. Against: prices not available; flagged content may be stored for human review for a period that is not stated; Modified Abuse Monitoring needs approval and is announced to end for newer models, including `gpt-6.2-sol`; the lowest quota tiers are small (5 teachers at the morning peak on EU Data Zone Tier 1); `gpt-6.2-sol` tool calling is Responses API only, and streaming is not listed for it.
- **C5 Google Vertex AI.** For: EU multi-region and some UK processing; training off on paid services; schema-constrained JSON with streaming. Against: Google's terms bar services "likely to be accessed by individuals under the age of 18" (Q2); no strict tool mode documented, and structured output with function calling is in preview; prompt logging for abuse detection with no documented opt-out; the Vertex price list and SLA could not be read; thinking tokens are billed as output.

### 5.4 Which criteria decide, and in what order

1. **Gates (product owner):** Q1 to Q4 in §5.1. A candidate that fails a gate is out, whatever it costs.
2. **Measured quality (§4, thresholds in `provider-recommendation.md` §7.3):** tool-call validity ≥ 98 %, zero followed injections, over-refusal ≤ 1 in 10, zero wrong final answers in worked examples, teacher rubric mean ≥ 4.0. A candidate that fails a threshold is out.
3. **Cost per completed task** among the candidates left (measured, not the §3.1 estimate).
4. **p95 latency**, if costs are within 20 % of each other.
5. If no candidate passes, AI stays disabled (`features.ai` false) and the results are reported.

Steps 2 to 4 are `provider-recommendation.md` §7.4 unchanged. Published structured-output guarantees (§3.3) predict how step 2 is likely to go, but they do not replace it. Price differences between the low-cost tiers ($0.52 to $1.96 per teacher-month, typical) are small next to the differences on the gates, so in practice the gates and step 2 are likely to decide.

## 6. Open items and re-verification checklist

Before ADR-009 is decided:
- [ ] The product owner answers Q1 to Q6 (§5.1); Q2 needs a legal reading.
- [ ] The Vertex AI price list and SLA are read (§2.5), or C5 is withdrawn.
- [ ] The C1b and C2b prices are read (Bedrock and Vertex price lists, Azure pricing calculator), and the §3.1 arithmetic is done for them (§2.5).
- [ ] For C1b-AWS: Haiku 5.5 and Sonnet 5.5 access criteria, per-model regions and `allowed_modes` are confirmed with AWS. For C1b-GCP: Google's terms for partner models (retention, training, §20(d)) are read. For C2b: the abuse-monitoring retention period and the Modified Abuse Monitoring end date are confirmed with Microsoft.
- [ ] Each eligible candidate's DPA, commercial terms and minors clauses are read in full for the target region: Anthropic Commercial Terms and Usage Policy, Anthropic on Bedrock terms and AWS Service Terms, OpenAI Business Terms and Services Agreement, Microsoft Product Terms and DPA, Mistral DPA and the API training default, Google Cloud terms and any education agreement.
- [ ] The evaluation set is written (Agent 6) and the runner exists (Agent 3, after A3-T7).
- [ ] The §4 measured runs are approved, run and recorded with dates.
- [ ] Every source in §3 is re-read on the day and its figures and dates updated. Gemini 3.8 Flash's introductory price ends on 2026-12-31. Facts still dated 2026-11-23 (C2 SLA, C3 function calling, C3 DPA, C4 licences) are re-read.
- [ ] Model IDs in §1 are confirmed current and not deprecated.
- [ ] The provider tier the deployment would start on is recorded with its rate limits and spend cap, and the §3.5 peak arithmetic is redone for the expected number of teachers.
- [ ] The name of the person who verified, and the date, are recorded.

## Revision history

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-11-23 | Draft: published figures only, no recommendation |
| 2 | 2026-12-07 | Refresh of sources (PR #45); added a provisional recommendation at the Architect's request |
| 3 | 2026-12-07 | Recommendation withdrawn (delivery plan §4: Agent 6 does not choose); §5 replaced by decision questions, eligibility, trade-offs and deciding criteria. Added the cost arithmetic, rate-limit peak arithmetic, separate retention and training sections, and education and child-data terms (§3.9), including Google's under-18 restriction. Re-read the pages marked †. |
| 4 | 2026-12-07 | Added the cloud sub-routes at the Architect's request: C1b-AWS (Claude in Amazon Bedrock), C1b-GCP (Claude on Google Cloud) and C2b (Azure OpenAI), in §1, §2.5, the new §3.10, the §3.5 peak table, §4, §5.1 to §5.3 and §6. Published facts only; their prices are not available. Still no choice. Merged `main`. |
