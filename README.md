# FleedAI

**A private, local-first multi-model AI platform.** One interface; multiple independent workers; one controlled orchestration layer.

fleedai is designed to plan a task, assign separate pieces of work to suitable models, compare their contributions, optionally critique the result, and synthesise a final answer. It does not send your whole conversation archive to every model.

## Languages and technologies

- **Python** — FastAPI backend, orchestration, import pipeline and data access.
- **TypeScript** — React frontend components and application logic.
- **CSS** — frontend styling.
- **HTML** — frontend document shell.
- **YAML** — Docker Compose configuration.

## Current build status

This starter is the first implementation scaffold, not a finished production platform. The four ZIP-importer tests pass, and the Compose/Python/frontend manifests parse. Locally verified on CachyOS with Docker Compose: the API and PostgreSQL are healthy, FreeLLMAPI is reachable, model discovery works, and an end-to-end chat response has been returned through the Kilo route. The API currently returns a run after the bounded workflow finishes; live token-by-token progress and resumable checkpoints are later work.

- FastAPI backend with LangGraph task flow (`quick`, `normal`, `deep`).
- React + Vite frontend with task submission, run history, gateway status and memory review.
- FreeLLMAPI-compatible OpenAI gateway adapter.
- Optional SearXNG search connector for researcher workers.
- PostgreSQL with pgvector extension enabled for the later semantic-memory stage.
- Local ChatGPT ZIP import: retains the original ZIP under `private/`, indexes text conversations, and creates **pending** memory candidates.
- Memory candidates stay local and are never passed to an external model unless explicitly approved for external use and selected for a task.
- Docker Compose binds the app to loopback (`127.0.0.1`) only.

Not included yet: application-level user authentication, Tailscale access, durable graph checkpoints, a model-specific quotas dashboard, automatic memory embeddings, or a public production deployment. The current remote entry point is protected at the edge by Cloudflare Access; that does not replace application-level authentication. Do not create a public bypass or expose the local service ports directly.

## Architecture

```text
Browser (127.0.0.1:3000)
        │
        ▼
React UI ── /api ──► FastAPI (127.0.0.1:8000)
                         │
                ┌────────┼─────────┐
                ▼        ▼         ▼
             LangGraph  Postgres  SearXNG (optional)
             planner    + pgvector       │
             workers    task/memory      ▼
             critic     records     search results
             synthesiser
                │
                ▼
       OpenAI-compatible gateway
       (FreeLLMAPI at host:3001)
                │
       ┌────────┼─────────┐
       ▼        ▼         ▼
    enabled providers / local model endpoints
```

**Responsibilities are separate:**

- **FreeLLMAPI** is an optional model gateway. It manages provider adapters, model routing, key storage, quota-aware fallback and its own Fusion mode.
- **fleedai** is the orchestration and memory application. It owns task planning, independent worker assignments, bounded critique, synthesis, project context and approval rules.

fleedai talks to any OpenAI-compatible gateway. FreeLLMAPI is the initial adapter target, not a hard dependency. It can be replaced later without rewriting the orchestration layer.

## Local prerequisites

- Linux (the first setup targets your CachyOS machine)
- Docker Engine and Docker Compose plugin
- Git
- A browser

No need to change system Python or install a model locally for the first run. The API runs in a Python 3.13 container. LangGraph supports Python 3.10+, and its current published package classifiers list through Python 3.13; using 3.13 in the container avoids coupling the service to the host's Python 3.14 installation.

## First setup

Run commands from your existing local repository folder. The current workspace from the earlier scaffold is `~/Roadmap/AI-Platform`; it can stay named that locally while the GitHub repository is `fleedai`.

1. Copy this starter's files into the existing repository. Back up the short scaffold README before replacing it:

```fish
cd ~/Roadmap/AI-Platform
cp README.md README.initial-scaffold.md
```

2. Extract the starter archive into that directory (adjust the download filename if your browser names it differently):

```fish
unzip -o ~/Downloads/fleedai-starter.zip -d /tmp/fleedai-starter
cp -a /tmp/fleedai-starter/fleedai/. ~/Roadmap/AI-Platform/
```

3. Create the private folders and environment file:

```fish
mkdir -p private/import/exports private/memory private/backups
chmod 700 private private/import private/import/exports private/memory private/backups
cp .env.example .env
chmod 600 .env
```

4. Generate a random database password and write it into `.env`. This uses OpenSSL and does not require a paid service:

```fish
set dbpass (openssl rand -hex 32)
sed -i "s/replace-with-a-long-random-hex-value/$dbpass/" .env
```

5. Match the container's private-folder ownership to your Linux user:

```fish
id -u
id -g
```

Put those two numbers into `FLEEDAI_UID` and `FLEEDAI_GID` in `.env` if they are not `1000`.

6. Start the local foundation:

```fish
docker compose up -d --build
```

Open **http://localhost:3000**. API health is available at **http://localhost:8000/health**.

## Connect FreeLLMAPI

FreeLLMAPI is not installed or started by this Compose file. Keep it as its own independently maintained local service, bound to `127.0.0.1:3001` as its own Compose configuration recommends.

After FreeLLMAPI is installed locally, create its unified API key in its own dashboard. Put that key in `.env` as `FLEEDAI_GATEWAY_API_KEY`.

**Docker networking detail:** `host.docker.internal` points to the Docker host gateway, not the host's loopback interface. FreeLLMAPI's default `127.0.0.1` port binding therefore will not normally be reachable from the fleedai API container. On a standard Linux Docker bridge, inspect the bridge address with `ip -brief address show docker0`. If you later connect the gateway, bind its port only to that Docker bridge IP by setting `HOST_BIND` in FreeLLMAPI's own `.env` to the address shown (often `172.17.0.1`), then keep fleedai's `FLEEDAI_GATEWAY_BASE_URL` at `http://host.docker.internal:3001/v1`. Do not use `0.0.0.0` just to make this work; that can expose the gateway on every network interface. Re-check your firewall and actual bridge address before enabling the connection.

Do not create or use third-party model-provider accounts unless you meet that provider's age and eligibility requirements and its current terms permit your intended use. Never evade free-tier limits or account restrictions. The gateway is deliberately optional; this first build can be started and inspected before any model provider is connected.

Restart only the fleedai API after changing the key:

```fish
docker compose up -d --force-recreate api
```

Never paste provider keys into chat or source files. Keep FreeLLMAPI's own provider credentials in its encrypted local database; fleedai only needs its local unified gateway key.

## Search

If you already have SearXNG running on the host, set `FLEEDAI_SEARXNG_URL` in `.env` to its host-reachable base URL (for example `http://host.docker.internal:8080`) and recreate the API container. fleedai checks the SearXNG JSON search endpoint. If search is not configured, research workers will work only from the assigned task and model knowledge; the UI will show search as disconnected.

## Import your ChatGPT export

When the export email arrives:

1. Open fleedai at `http://localhost:3000`.
2. Go to **Memory** and choose the ChatGPT ZIP export.
3. fleedai saves the unchanged ZIP under `private/import/exports/`, indexes text conversations into PostgreSQL, and creates candidate memories for review.
4. Review each candidate. **Approve locally** keeps it on this machine. **Approve for model use** permits it to be sent to external models only when you also switch on “Include approved memory” for a task.

The importer does not call an AI provider. It does not send the archive, conversations, or pending memory candidates out of the machine. It omits assistant messages marked as internal analysis and tool-directed messages when those markers are present in the export. A ZIP already imported is detected by SHA-256 and won't be duplicated.

**At-rest limitation:** this first build does not application-encrypt the original ZIP or PostgreSQL volume. Local file permissions and loopback-only ports are not encryption. Before importing the real archive, make sure the host storage is encrypted and set up an encrypted backup with a tested restore. Do not put the real export on an unencrypted or shared machine.

## Privacy model

| Data | Default handling |
|---|---|
| Original ChatGPT ZIP | Local `private/import/exports/`; never sent to a model |
| Imported conversation text | Local PostgreSQL volume |
| Extracted memory candidates | Pending, local-only; requires review |
| Approved local memories | Local-only; excluded from model prompts |
| External-approved memories | Still excluded unless “Include approved memory” is selected for a task |
| Provider keys | Stored in the separate FreeLLMAPI service; never committed to Git |
| Task prompt | Sent to the configured gateway only when you submit a task |

A remote model provider receives the prompt and any explicitly included memory that passes the approval filter. Local-first does not mean that remote inference is private: check the provider's data-use policy before enabling it, and only use a provider if you are eligible under its age and account rules. Don't import passwords, access tokens, or private keys into an AI memory store.

## Modes

- **Quick:** one model call, minimal overhead.
- **Normal:** a coordinator plans distinct subtasks, up to two workers run in parallel, and a synthesiser combines their outputs.
- **Deep:** up to three workers, one bounded critic pass, then a final synthesis. It does not loop indefinitely.

Worker roles are separate model calls with task-specific context. fleedai does not intentionally forward the entire chat history or raw export to each worker. By default it uses different gateway routing strategies per role, but those strategies may still select the same underlying provider model. Pin exact, distinct model IDs in `.env` when you need guaranteed model diversity. The current first build does not yet have live run streaming, persistent chat transcripts, project isolation, or resumable graph checkpoints; these are later milestones.

## Development

API tests:

```fish
docker compose run --rm api pytest
```

Frontend development (from `apps/web`) can be run outside Compose with Node.js 22+:

```fish
npm install
npm run dev
```

Set `VITE_API_BASE_URL=http://localhost:8000` in `apps/web/.env.local` when using the Vite development server.

## GitHub and private access

This project is maintained in the **`fl33d/fleedai`** repository. Keep `.env`, `private/`, exports, provider keys and database dumps out of Git.

**Intended private address:** `https://code.fleed.app`. The hostname change is not active from this repository update alone: Cloudflare DNS, the Tunnel route and the Access application must be switched separately. Keep the Access policy enabled; do not add a public bypass. The application itself still binds to loopback on the host, and the machine and its services must be running for the address to work.

Cloudflare Access is the external access gate, not application-level user authentication. Keep its policy enabled, do not add a public bypass, and do not expose ports 3000, 8000, 3001 or the database directly to the internet. The private hostname is not a public demo or a promise of production readiness.

## Current limitations / next milestones

1. Finish the local import and memory review loop with your real export.
2. Connect and verify the model gateway; test one provider at a time under its current terms and quotas.
3. Add durable run/checkpoint storage and live progress events.
4. Add projects, scoped memory retrieval and a proper source browser.
5. Add application-level authentication and strengthen the private remote-access model.
6. Add user-approved backups, restore testing and then any domain/tunnel setup.

No public unauthenticated deployment, paid services, automatic account creation, or quota workarounds are part of this first build. The existing Access-protected hostname is only a private entry point.

## Interface design

The current interface direction is the private **Operator** workbench. Its three design drafts and Cloudflare-inspired interaction principles are documented in [docs/HAMOOD-SIGNATURE-REVIEW-2026-11-29.md](docs/HAMOOD-SIGNATURE-REVIEW-2026-11-29.md). FleedAI remains local-first and Cloudflare Access protected; this visual branch does not expose it publicly.
