# Code

**An AI-first software-development workflow.**

Code is being built around a complete development loop: understand a project, plan work, coordinate models and agents, propose real changes, inspect the diff, verify the result, and deliver through a branch or pull request.

It is not intended to be a generic chatbot, a model marketplace, or simply an in-browser editor. The editor/IDE is one part of the workflow and remains in progress.

> **Current status:** the repository contains an early multi-model orchestration application and a workbench UI. It does not yet implement the complete repository-aware coding workflow described above. This README separates available functionality from planned work.

## Current implementation

- React, Vite and TypeScript frontend.
- FastAPI backend.
- PostgreSQL with pgvector extension enabled.
- LangGraph orchestration with bounded `quick`, `normal` and `deep` modes.
- Provider-neutral configuration for multiple OpenAI-compatible model gateways.
- Gateway model catalogue, reported capabilities, model metadata and bounded route fallback.
- Recorded task runs, worker contributions, source links and critic output.
- Optional SearXNG-backed web research.
- ChatGPT ZIP import with pending memory candidates and explicit approval before selected memories can be included in a model request.

The current run endpoint waits for the bounded graph to finish before returning. Runs are persisted, but normal product conversations are not yet durable multi-turn threads. Worker contributions are completed outputs, not live agent-to-agent group chat.

## Product direction

The target experience is a quiet, focused workspace:

- A compact universal dock that expands when needed.
- A central conversation and coding surface.
- A contextual right inspector that opens on demand.
- A real model/gateway pool that supports the work, without turning the product into a model directory.
- Project-aware agent sessions, inspectable patches, explicit approvals and real verification results.

The following are **not shipped yet** and must not be presented as available until implemented:

- Application identity, accounts and workspace-level authorization.
- User-owned projects and selected GitHub repository connections.
- Durable multi-turn threads, persistent agent sessions and replayable live events.
- Repository-reading tools and safe, bounded code changes.
- Diff approval and branch/commit/pull-request delivery.
- Isolated execution, interactive terminal or preview environments.
- A genuine code editor/IDE integrated with the same project and patch history.

See [the implementation issue](https://github.com/fl33d/fleedai/issues/7) and [the technical foundation proposal](https://github.com/fl33d/fleedai/blob/docs/code-technical-foundation-2026-12/docs/CODE-TECHNICAL-FOUNDATION-2026-12.md).

**Intended application hostname:** `https://code.fleed.app`. It is not live as part of this change. Move the hostname only after the verified identity, workspace authorization, GitHub repository permissions, Access policy and rollback gates in the technical foundation are complete. Keep the existing protected entry point in place until then.

## Hosting and model access

Code is being built **hosted-first**. The normal path is a browser app operated by Fleed: users should not need to run a local model server, install FreeLLMAPI, self-host the gateway or supply provider API keys just to start using Code. Local and self-hosted connections are optional capabilities for a later phase, not the default setup.

The hosted service is intended to offer a curated set of genuinely no-cost model routes through Fleed-managed gateways where provider terms and quotas allow. A model appearing in a catalogue does not prove that it is free, unlimited or currently usable. Code must show the actual route and any known limits, and apply account/workspace rate limits and usage controls before opening the hosted gateway to the public.

This is product direction, not a claim that public accounts or a public free-model service have shipped. The current deployment is still a protected single-instance application; it is not ready for public multi-user access until identity, workspace isolation and usage-abuse controls are implemented.

## Architecture today

```text
React + TypeScript
       │ same-origin API
       ▼
FastAPI
  ├── task lifecycle (synchronous request/response today)
  ├── LangGraph planner / workers / critic / synthesis
  ├── gateway registry and routing
  ├── import and memory review
  └── optional SearXNG search
       │
       ├── PostgreSQL + pgvector
       └── OpenAI-compatible model gateways
```

The intended next architecture adds verified application identity, workspace-owned projects and threads, a durable worker/checkpoint/event lifecycle, selected-repository GitHub App permissions, typed repository tools, exact-diff approval and real check results. The first vertical slice should be proven on a small set of non-sensitive repositories before broader access or interactive execution is introduced.

## Local development

Requirements: Docker Engine with the Compose plugin, Git and a browser.

1. Clone the repository and copy the example environment file:

```sh
cp .env.example .env
chmod 600 .env
```

2. Set a strong database password in `.env`. For example:

```sh
openssl rand -hex 32
```

Copy the generated value into `POSTGRES_PASSWORD`. Set `FLEEDAI_UID` and `FLEEDAI_GID` to the host account that owns the private data directory, where needed.

3. Start the services:

```sh
docker compose up -d --build
```

The current Compose configuration binds the web and API ports to loopback. Open `http://localhost:3000`; the health endpoint is `http://localhost:8000/health`.

The repository's API and web build checks run in GitHub Actions. Do not regard a successful build as proof that browser behavior, visual QA, production security, or multi-tenant isolation has been verified.

## Model gateways

The backend supports the legacy single-gateway configuration and the newer provider-neutral list. Gateway credentials are referenced by environment-variable name; never put credentials directly into `FLEEDAI_GATEWAYS_JSON`, code, browser state or source control.

Example `.env` configuration:

```dotenv
FLEEDAI_GATEWAYS_JSON='[
  {"id":"openrouter","base_url":"https://openrouter.ai/api/v1","api_key_env":"FLEEDAI_OPENROUTER_API_KEY","priority":10},
  {"id":"freellmapi","base_url":"http://host.docker.internal:3001/v1","api_key_env":"FLEEDAI_FREELLMAPI_API_KEY","priority":20}
]'
FLEEDAI_OPENROUTER_API_KEY=
FLEEDAI_FREELLMAPI_API_KEY=
```

Use endpoints that are reachable from the API container. The example is illustrative: configure only gateways you have actually installed and have credentials to use. Keep `.env` out of Git and restrict its filesystem permissions.

An upstream model appearing in a catalogue does **not** prove that inference is healthy. Code distinguishes provider-reported readiness from unknown readiness. Missing readiness metadata must not be rendered as a green/healthy state.

The current model registry is configured server-side; there is not yet a UI for adding arbitrary user-managed gateway URLs. Do not solve that by accepting arbitrary base URLs in the browser: future gateway connections need credential storage, per-user ownership and SSRF protections.

## Privacy and security boundaries

- Imported archives are not automatically sent to a model.
- Memory candidates require review. External use requires explicit approval and selection for a task.
- Gateway credentials remain server-side and are referenced through environment variables.
- Repository content, issue text, model output and external search results must be treated as untrusted data.
- The current app does not yet provide app-level user authentication or workspace tenancy.

Cloudflare Access can remain an additional gate for an invited pilot, but an edge-access policy is not a substitute for application identity and resource-level authorization. Do not expose the service publicly or remove the existing access policy until identity, tenancy, repository permissions, secret handling and deletion/recovery tests are in place.

At-rest encryption and backup/restore must be addressed before storing sensitive exports or repository data. The current starter does not claim application-level encryption of the database volume.

## Cost and execution policy

The first coding-workflow pilot should use repository checks on non-sensitive public repositories. Standard GitHub-hosted runners are available at no charge for public repositories; private-repository minutes follow the account's included plan allowance and billing policy. See [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage).

Do not run model-generated commands or untrusted repository code inside the FastAPI process, on the host, or in a shared application container. A dedicated per-job execution sandbox is a later phase and must have tested filesystem, process, network, resource and cleanup isolation. Cloudflare Containers are not treated as a free service; see [Cloudflare Containers pricing](https://developers.cloudflare.com/containers/platform/pricing/).

## Contributing and review

- Work from a feature branch.
- Keep credentials and private data out of commits, issues and pull requests.
- Add deterministic tests for gateway behavior; tests must not call real paid providers.
- Make status and capability claims only when supported by actual backend state.
- Do not merge UI or API branches solely because their isolated checks pass; test the integrated branch and its real states.
