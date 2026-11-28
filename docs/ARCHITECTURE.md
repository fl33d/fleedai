# FleedAI architecture notes

## Main boundary

FleedAI never treats model providers as the application brain. It calls an OpenAI-compatible gateway for inference and owns the workflow above it.

## Worker graph

```text
START
  ↓
Coordinator / planner
  ├── quick ───────────────────────────┐
  └── normal / deep                    │
        ↓                              │
   independent worker calls (parallel) │
        ├── researcher (when assigned) │
        ├── analyst (when assigned)    │
        └── builder (when assigned)    │
        ↓                              │
   deep only: critic (one pass)        │
        ↓                              │
        └──────────────────────────────┤
                                       ↓
                                  Synthesiser
                                       ↓
                                      END
```

The graph is finite. A critic can identify gaps and recommend corrections; it cannot recursively create more agents or start an unbounded revision cycle. Each worker receives the original task, its own assignment and only selected approved context. The raw ChatGPT export is not a graph input.

## Model routing

The first adapter uses the OpenAI Python SDK against `FLEEDAI_GATEWAY_BASE_URL`. The role model strings use gateway strategies such as `auto:fast`, `auto:balanced`, and `auto:smart`; they can be changed without coupling LangGraph to one provider SDK.

- Coordinator: `auto:smart` (small structured plan)
- Researcher: `auto:fast`
- Analyst: `auto:balanced`
- Builder: `auto:fast`
- Critic: `auto:reliable`
- Final synthesiser: selected run strategy (normally `auto:smart`)

Set `FLEEDAI_PLANNER_MODEL`, `FLEEDAI_RESEARCHER_MODEL`, `FLEEDAI_ANALYST_MODEL`, `FLEEDAI_BUILDER_MODEL`, `FLEEDAI_CRITIC_MODEL` and `FLEEDAI_SYNTHESIS_MODEL` in `.env` to pin roles to exact model IDs. Without exact IDs, two role strategies can still select the same provider model; distinct task roles do not automatically guarantee distinct model families.

FreeLLMAPI's `auto:*` strings are gateway-specific. If another gateway is configured, use its model IDs or update the adapter mapping.

## Data separation

- Conversation source data: retained in the original ZIP and local database.
- Memory candidates: pending and local-only.
- Model-approved memories: require explicit approval and per-run inclusion.
- Provider inference: only receives the task and the selected approved memory; never receives the raw archive.

The importer uses deterministic rules only. Candidate generation is intentionally conservative and is not a claim that it has understood every conversation.

## Persistence

PostgreSQL is used for imports, conversations, messages, memories and run records. `pgvector` is enabled but embeddings are not generated yet; embedding model choice and vector dimensionality must be explicit before enabling vector search.

The initial graph execution is synchronous from the API request and is stored on completion. Long-running background jobs, live event streaming and LangGraph checkpoint persistence are future work.
