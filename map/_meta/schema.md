# Schema — the rules of this map

The closed set of card types, the labels they carry, and the naming they follow. When practice and this file disagree, reconcile the same day.

## Card types

| `type:` | Lives at | Carries |
|---|---|---|
| `object` | `objects/<cluster>/<slug>.md` | a noun: shape, why, connections, first-order waterfall |
| `process` | `processes/<slug>.md` | a verb: Input → Movement → Output, numbered steps with citations |

There is no third type. Contracts are `CONTEXT.md` files and are not cards.

## Frontmatter

| Key | On | Values |
|---|---|---|
| `type` | both | `object` \| `process` |
| `cluster` | object | `belief` \| `agent` \| `world` \| `religion` \| `story` \| `runtime` |
| `universe` | both | `live` \| `leftover` \| `ghost` |
| `status` | both | `stub` \| `verified` \| `stale` |
| `verified` | both | date · revision, e.g. `2026-09-08 · main @ 2013f9b + working tree` |
| `entity` | object | path to the file that owns the type |
| `consumes` / `produces` | process | relative links to object cards — the links draw the graph |

`status: verified` requires a `verified:` line **and** at least one `path:line` citation in the body. A card without citations is `stub`, whatever it says.

## Naming

- Slugs are kebab-case and name the noun, not the file it lives in: `action-record.md`, not `types-133.md`.
- Clusters group by **how an editor asks**, not by folder layout. `src/sim/types.ts` supplies nouns to all six clusters and has no card of its own.
- `_index.md` is a generated-shape file: one line per noun. It is hand-maintained but must stay one line per noun — if a line wants a paragraph, that is a card.

## What does not go in a card

As-built behaviour. Cards point at the file that owns it. An audit report pasted into a card is the failure mode this schema exists to prevent.
