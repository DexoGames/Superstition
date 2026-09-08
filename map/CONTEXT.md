# How to walk this map

One job: let an agent change something in `src/` without reading `src/`.

## Inputs
- Working: whatever you are about to change.
- Reference (every time): `effects/CONTEXT.md`, then the cards it names.
- Reference (writing a card): `_meta/schema.md`, `_templates/`.

Do NOT load: the whole `objects/` folder. The catalog exists so that you do not. Two to four cards is a normal read; ten is a sign you are answering the wrong question.

## The three universes

Every card carries `universe:`. It is the first thing to check, because implementing against the wrong one is the expensive mistake.

| `universe:` | Meaning | What you may do |
|---|---|---|
| `live` | In force. | Implement and cite against it. |
| `leftover` | Present, no longer the main path. | Touch only if that path is in scope. |
| `ghost` | Named or filed, not wired. | Do **not** implement against it. |

The tree is almost entirely `live`. The exceptions, in full:

- **`ghost` — two dead exports.** `lastSatisfying` (`src/sim/terms.ts:151`) and `regionCentre` (`src/sim/context.ts:21`) are exported, defined, and called by nothing — not by `src/`, not by `test/mechanisms.ts`. They were left in place deliberately (audit of 2026-09-08); they are not a hook you are meant to use.
- **`live`, but dormant by default — the Claude layer.** `src/sim/llm.ts` is fully wired (`Simulation.attachLlm()` at `src/sim/sim.ts:192` → `src/App.tsx:24` → `SignsPanel`), but `LlmLayer.enabled` stays `false` unless `ANTHROPIC_API_KEY` is present. Only `.env.example` is committed, so in a clean checkout every Claude-authored string falls back to the procedural generators in `src/sim/names.ts`. This is not dead code and deleting it breaks the Signs panel. See `objects/runtime/llm-layer.md`.
- **Two needless exports.** `noveltyOf` and `socialSupport` (`src/sim/beliefs.ts:116`, `:138`) are used only inside `beliefs.ts`. Live, but not API.
- **`quarrels` (`src/sim/conflict.ts:28`) is called only from `test/mechanisms.ts` and `src/ui/AgentInspector.tsx`.** The encounter field finds contradictions itself (`interaction.ts:106`) rather than going through it. Live, and worth keeping as the readable predicate, but it is not on the hot path.

## Where the source of truth sits

Code wins over comments, and comments win over the README. Cards cite `path:line`. A card marked `verified` names a date and a revision; `stale` is an allowed and honest status, a confident wrong date is not.

The working tree is dirty against `c838852` on `main`, so cards say `working tree` rather than pretending to a clean revision.

## Regenerating the twins

`AGENTS.md` and `routing.md` are byte-identical copies of `CLAUDE.md`, so tools that ignore `CLAUDE.md` still find the catalog. Never hand-edit them. After editing `CLAUDE.md`:

```
cp map/CLAUDE.md map/AGENTS.md && cp map/CLAUDE.md map/routing.md
```

## Human check

Open `map/CLAUDE.md` cold. If you cannot say where to go for the change in front of you within that file plus two more reads, the map is wrong — move or split files rather than adding prose.
