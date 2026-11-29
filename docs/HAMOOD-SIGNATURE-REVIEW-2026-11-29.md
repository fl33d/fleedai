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

## Iteration cycle 2 — research-informed direction

**New draft: Draft D — Operator's console.**

The first signature layer changes the common shell, but does not yet prove that run history, memory, settings, empty/error states or the connected/disconnected gateway all belong to one coherent product.

- Use a dark graphite canvas with a slim, collapsible rail for New chat, Run history, Memory & imports and Settings. The current task receives the most space.
- The topbar displays only real state: gateway reachability, selected model/routing strategy, search and contextual navigation. Unknown is not healthy.
- A run is a job record: stage chronology, worker outputs, optional critique/synthesis, source references, and an expandable error/detail view.
- Use a single morphing star-state marker for the current active orchestration stage; completed/failed states also have textual labels and accessible status cues.
- Keep the composer prominent but not enormous. Search and settings are keyboard accessible; worker details are inspectable without leaving the run.
- Add operational charts only when the backend actually supplies those metrics. Do not create imitation request counters or CPU graphs.

### Critique and required review

Do not make the app look like Cloudflare's dashboard pixel-for-pixel. Borrow version chronology, logs, traces, event details, query controls and navigation clarity—not brand colours or made-up metrics. Verify gateway connected/offline/unconfigured states, zero/multiple models, successful/failed runs, pending/approved memory, import failure, and narrow/collapsed rail layouts.

Reference synthesis: [Workers overview](https://developers.cloudflare.com/changelog/post/2025-10-06-new-worker-overview-page/), [versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/), [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Observability UI updates](https://developers.cloudflare.com/changelog/post/2026-02-06-observability-ui-refresh/), [Query Builder](https://developers.cloudflare.com/workers/observability/query-builder/), [Raycast Settings](https://manual.raycast.com/settings), and [Apple HIG design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles).


## Shared aesthetic, product-specific interactive UX

The Fleed ecosystem shares **Hamood's visual identity**, not a single interaction template. The common signature is the ink/paper palette, editorial typography, deliberate grid, restrained Apple-inspired glass on functional layers, ambient detail, precise icon language and the small star-to-shape state motif. That is the part to recognise across the ecosystem.

The user experience must remain native to each product's actual job. Fleedfolio is a canvas/editor with an immersive dock and contextual shelves; Studeed is a guided learning environment with unit paths, retries, worked support and focused sessions; FleedAI is an operational workbench with real run inspection, routing and memory controls; Fleed is an editorial project index. Never add a shared sidebar, dock, dashboard, command palette or workflow simply for visual consistency. Each visible interaction must help the product's real user task, respond clearly to input, and work with keyboard, pointer and touch where appropriate.

**Interactive does not mean noisy.** A useful interaction has an understandable state, a clear response, a way to reverse or recover, and a reduced-motion fallback. The star is a restrained active-state instrument that can morph into a related shape; it is not a universal logo, a sparkle trail or a substitute for a text label. Use richer interactions where they improve the workflow, not decorative animation on every surface.
