# Superstition — system map

A walkable map of the Superstition simulation: what the nouns are, how they move, and what else moves if you touch one. The subject tree (`src/`, `test/`) stays the source of truth; this map cites it and never restates it.

Built on ICM: folders carry sequencing, hierarchy carries context, files carry state. If something needs explaining, it goes in that folder's `CONTEXT.md` — not in your head, and not in this file.

## Where things live

| Folder | What it holds |
|---|---|
| `objects/` | one card per noun, in six clusters; `_index.md` lists every noun with its status |
| `processes/` | one card per movement that actually repeats |
| `effects/` | the change-impact index: "I am changing X, open these cards" |
| `_meta/` | `schema.md` — the closed set of card types and labels |
| `_templates/` | blank starters; a new card is a copy, not a blank page |

## Route by what you are doing

| If you are | Go to | Then |
|---|---|---|
| about to change anything | `effects/CONTEXT.md` | open only the cards it names |
| asking "what is X" | `objects/_index.md` | one card, then its `See` link to source |
| asking "how does X happen" | `processes/` | the verb card, then its `consumes`/`produces` |
| adding a noun or a verb | `_templates/` | copy, fill, add a line to `objects/_index.md` |
| checking whether a card is trustworthy | the card's frontmatter | `status:` and `verified:` |

## Names that collide

Product language and code disagree in eleven places. This table is the whole answer — you do not need to open a card for it.

| Said in the README / UI | Is in code |
|---|---|
| a Vesk, a villager | `Agent` |
| a commandment | `Covenant` |
| a sect, a faith | `Religion` |
| closed ground | `Structure` with `kind: 'forbidden'` |
| a rite (the scheduled gathering) | `Religion.nextRite` / `riteState` |
| a ritual (the idea being kept) | `Term` — a belief's subject, not a `Rite` |
| what a Vesk is *doing* this turn | `ActionKind` / `ActionDef` (`actions.ts`) |
| an *act* that can be believed about | `ActivityId` / `ActivityDef` (`activities.ts`) |
| an argument, gossip, a conversion, a mob | all one `Exchange` (`interaction.ts`) — regions of one function, named afterwards by `reading.ts` |
| a suspicion, a half-formed idea | `Hunch` (`beliefs.ts`) — not a weak `Belief` |
| the village moving | no such thing in code. `sim.village` is a derived mean; see `economy.ts:155` |

## The one rule

The code wins. Where a comment, the README, or a card here disagrees with source, source is right and the card is `stale`. Fix the card the same day.
