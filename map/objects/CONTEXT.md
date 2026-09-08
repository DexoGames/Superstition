# objects — the nouns

One job: answer "what is X" in one card, and "what breaks first if I change X" in that card's waterfall.

## Inputs
- `_index.md` — every noun, one line, with its status. Start here.
- The card itself, then its `See` link to source.

Do NOT load: the whole folder. Six clusters exist so a question about belief formation never opens a weather card.

## The clusters

| Cluster | The question it answers |
|---|---|
| `belief/` | what an idea *is*, and what makes one form, hold, or die |
| `agent/` | what a Vesk is, what it wants, and who it knows |
| `world/` | the ground, the sky, the events, and the things built on it |
| `religion/` | how private ideas become a named god with a congregation |
| `story/` | what gets written down, and how episodes are found in it |
| `runtime/` | the objects that are machinery rather than fiction |

Clusters group by how an editor asks, not by folder. `src/sim/types.ts` owns most of these interfaces and has no card of its own — it is a declaration file, not a noun.

## Process
1. Read `_index.md`, find the noun.
2. Open one card. Check `universe:` before anything else.
3. Follow `See → Source` if you need behaviour. The card will not have it.

## Human check
A card is wrong if you had to open a second card to understand the first, or if its **If you change this** waterfall names something the code does not connect. Fix the card, not the prose around it.
