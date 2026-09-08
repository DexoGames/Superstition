# processes — the verbs

One job: answer "how does X happen", with citations, without restating what the nouns are.

## Inputs
- The verb card you need. Then its `consumes` / `produces` links, only if you need the shapes.

Do NOT load: all six. They are ordered below by how often an edit touches them, not by execution order.

## The six

| Card | The movement |
|---|---|
| [the-tick](the-tick.md) | one step of the world; everything else happens inside it |
| [attribution](attribution.md) | something happened — what caused it? the core of the project |
| [agent-turn](agent-turn.md) | what one Vesk does, and how doing it becomes evidence |
| [transmission](transmission.md) | how an idea moves between Vesk, and what it mutates into |
| [rites-and-gods](rites-and-gods.md) | private belief → named god, congregation, doctrine, calendar |
| [encounter](encounter.md) | one function over a continuous field: gossip, argument, conversion, a rite joined, a crowd closing in |

There is no seventh. The economy, story sifting, the game loop and rendering are all real movements but each lives inside one function with no distributed logic to map — go straight to `economy.ts:132`, `story.ts:263`, `game.ts:180`, `WorldCanvas.tsx:29` respectively. Adding cards for them would be shelves without contents.

## Process
1. Read the card.
2. Check its **If you change this** before editing anything it names.
3. Cite `path:line` from source, never from the card, when you write code.

## Human check
A verb card is wrong if its numbered steps do not match the order in source, or if its waterfall names a module that does not import the one it describes. Both are checkable in a minute; do that rather than trusting the card.
