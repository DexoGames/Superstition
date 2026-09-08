---
type: object
cluster: runtime
universe: live
status: verified
verified: 2026-09-08 · main @ c838852 + working tree
entity: src/sim/llm.ts
---

# LlmLayer

The Claude layer: an optional, budgeted, fire-and-forget job queue that writes the prose the procedural generators cannot — god names and descriptions, testimony, sermons, scripture, and Saga passages.

## Universe note — read this first

**`universe: live`, but dormant in a clean checkout.** It is fully wired: `Simulation.attachLlm()` (`sim.ts:239`) → `App.tsx:31` → `SignsPanel`. But `enabled` starts `false` and is only set by `probe()` (`llm.ts:70`), which asks the dev-server middleware whether an `ANTHROPIC_API_KEY` exists (`llm.ts:71`). Only `.env.example` is committed, so out of the box every Claude-authored string falls back to `src/sim/names.ts`.

This is neither dead code nor a stub. **Do not delete it** — the Signs panel imports it, and 472 lines of prompt design go with it.

## Why this shape

**Nothing waits on it.** Every call is enqueued and drained asynchronously (`enqueue` / `drain`, `:88`, `:103`), and the simulation never blocks. If the key is missing, a call fails, or the budget runs out, the run continues and the procedural fallback covers the gap. That is why the fallbacks in `names.ts` must stay complete — they are the default path, not the degraded one.

**The key never reaches the browser.** `vite.config.ts` proxies `/api/claude` to `api.anthropic.com` server-side and exposes only `/api/claude/status` as a boolean.

**`budget` is counted in calls, and `inflight` (`llm.ts:67`) dedupes by key**, so a burst of events cannot fire twenty namings of the same god. Two models: `claude-sonnet-5` for rich text, `claude-haiku-4-5-20251001` for fast text (`llm.ts:18`–`:19`).

## Shape

- `enabled`, `calls`, `pending`, `lastError`, `settings: LlmSettings` (`naming`, `testimony`, `sermons`, `scripture`, `budget` — default 120).
- Private: `queue`, `running`, `inflight`, and per-kind cooldown anchors.
- `probe()`, `budgetLeft`, `canSpend()` (enabled ∧ budget ∧ queue < 6), `ask(model, prompt, maxTokens)`.

Citations: `src/sim/llm.ts:18`, `:55`, `:67`, `:71`, `:90`, `:124`; wired at `src/sim/sim.ts:239`, `src/App.tsx:31`; proxy at `vite.config.ts:11`, `:39`

## Connected to

- **owns:** its queue.
- **owned-by:** `Simulation` (created by `attachLlm`), held by `App.tsx` in a ref.
- **joins:** [Deity](../religion/deity.md) (`name`, `description`), [Religion](../religion/religion.md) (`creed`, `sermons`), [Agent](../agent/agent.md) (`testimony`), [Arc](../story/arc.md) (`passage`) — all fields it writes into, all optional.
- **looks-like-but-is-not:** `src/sim/names.ts`. That is the deterministic, seeded, always-available generator. This one is none of those three.

## If you change this

- **Hits:** `SignsPanel.tsx`, the only UI that reads it; `vite.config.ts` if the endpoint shape changes; every field listed above — each must remain valid when the layer never runs.
- **Does not hit:** determinism, and this is the important guarantee. `LlmLayer` draws no `rng`, and every field it writes is presentational. **A seeded run produces the identical world with the layer on or off.** Anything that would let a Claude response feed back into simulation state breaks that, and would need the replay checks in `test/mechanisms.ts` rethought.

## Surfaces

| Surface | Role |
|---|---|
| `src/ui/SignsPanel.tsx` | reads — status, budget, errors; toggles settings |
| `vite.config.ts` | proxies — key stays server-side |
| `test/mechanisms.ts` | none — never exercised; the layer is off under test |

## See

- Source: `src/sim/llm.ts`; proxy at `vite.config.ts`
