# FleedAI — Hamood signature and Cloudflare-inspired design review

**Date:** 29 November 2026  
**Target:** `https://ai.fleed.app` (private; Cloudflare Access protected)  
**Base checkpoint:** `ecd7ed1105910d9dc8280a05eab8c805d5988af5`  
**Branch:** `design/hamood-signature-2026`

## Product boundary

FleedAI is a local-first task orchestration workbench. It plans work, assigns bounded subtasks to model workers, gathers their outputs, optionally critiques and synthesises the result, and keeps imported context behind explicit memory approvals. It is not a public chatbot and must remain private.

## Three drafts reviewed

### Draft A — Operator (selected)
A dark, calm operations workspace. A stable left rail organises chats, runs, models, memory and settings. The main stage gives the task a clear working area. A narrow topbar shows the actual gateway state, available-model count and selected routing strategy. Run results read like a deployment/job record: clear stage events, expandable worker outputs, source links and errors. Fine grid lines, neutral glass and raised graphite surfaces connect it to Hamood while the information density and controls borrow general operational-dashboard principles.

### Draft B — Observatory
A telemetry-first overview with charts for request volume, errors, CPU time, latency and traces. This is attractive as a future diagnostics product but those measurements are not currently provided by FleedAI's API. Showing made-up charts would create a false sense of observability, so this draft is rejected until real measurements exist.

### Draft C — Model studio
A grid of provider/model cards with health, latency, pricing, token rates and quota. Some routing metadata exists, but these provider-level measures are not reliably available in the current product. A card grid would overstate capability and distract from the task orchestration workflow.

**Decision:** Draft A. Let the current real application state determine every status indicator. Add no speculative Worker metrics.

## Cloudflare-inspired product patterns

Adapt patterns, not Cloudflare's exact visual design or branding:

- A clear overview of service state and real bindings/dependencies.
- Job/run history with version-like chronology, timestamps and stage status.
- Expandable structured event details and readable error context.
- Query/filter surfaces that make logs and past work inspectable.
- Strong separation between configuration, runtime activity and stored context.
- Explicit private/local labels and honest connection states.

Cloudflare's current Workers product exposes version/deployment history, request/error metrics, observability logs, traces and query tooling. FleedAI should adopt the underlying clarity and inspectability only as its own data model supports them. References: [Workers versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/), [Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/), [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [traces](https://developers.cloudflare.com/workers/observability/traces/).

## Design tokens

- Base: `#09090b`; secondary: `#111114`; raised: `#19191d`.
- Main text: `#f7f7f8`; secondary: `#dedee2`; muted: `#a6a6af`; quiet: `#73737d`.
- Accent: cool slate `#a7abc2`, used sparingly for focus, selected state and progress.
- Thin white borders at roughly 8–14% opacity; glass only for navigation, dialogs and composer dock.
- Display text uses a confident editorial face; controls use readable sans-serif; code/data use a mono face only where it adds meaning.

## Safety, privacy and engineering guardrails

- Keep the host service bound to loopback and the `ai.fleed.app` Cloudflare Access policy enabled. No public bypass or direct port exposure.
- Keep original conversation exports, pending memories, database files and provider credentials out of Git and model prompts.
- A memory may go to an external model only after the existing external approval and per-task opt-in both pass.
- Do not invent metrics, model counts, pricing, quota, CPU, latency or health states.
- Distinguish “gateway offline”, “not configured” and “unknown”; never present unknown as healthy.
- Keep every new control wired to a real operation. Existing disconnected controls must remain visibly unavailable rather than being styled as functional.
- Preserve existing API calls, local database, import flow, task modes and keyboard shortcuts.
- Do not change Cloudflare Access, Docker bindings, tunnels, authentication or secrets in this visual branch.

## QA

Check gateway connected and disconnected states, zero/multiple models, empty and populated run histories, a completed and failed task, workers with long outputs, source links, pending and approved memory, failed import, keyboard search, collapsed/mobile sidebar, reduced motion and narrow width. Use only live API values; do not fill absent values with sample numbers.

## Change boundary

This branch changes the visual layer and loads it after the existing stylesheet. It does not expose FleedAI publicly, change the task pipeline or create pretend observability endpoints. No production deployment is included.
