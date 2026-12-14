---
type: object
cluster: agent
universe: live
status: verified
verified: 2026-12-14 · main @ 2417f5e + working tree
entity: src/sim/trust.ts
---

# trust (and uncertainty)

Who believes whom, and how shaken someone is. `Agent.trust` / `Agent.familiar` are directed per-person maps; `Agent.uncertainty` is one number.

## Why this shape

**Trust is earned by track record, not warmth.** A rule somebody passed on that is then borne out in the listener's own life raises the listener's trust in that teller (`credit` from `confirmBelief`, and from `crystallise` when hearsay is borne out). A rule that fails them lowers it (`credit` from `disconfirmBelief`). Warm or hostile meetings move it only a little (`met`). Nothing checks whether a teller was right *for a reason*: a lucky coincidence earns as much credit as an actual insight, which is how superstition rides on credibility.

**Defaults, not storage, for most pairs.** An absent entry means `baseTrust`: 0.72 kin, otherwise `0.32 + familiar·0.3`, +0.08 under one roof (only a little, because the founding village all sleeps in one hall). Grudges subtract. Maps hold only pairs something has happened between, and `forgetPeople` drops the dead daily.

**Uncertainty is what a hard failure leaves behind, unless the holder digs in.** `disconfirmBelief(ctx, agent, belief, error)` splits on one quantity, `commitment` (confidence, devotion, co-believers, entrenchment). If `error >= 0.5` and commitment > 0.62, the belief *hardens* and `ctx.onDoubleDown` sends the holder out to tell people (Festinger). Otherwise the ordinary confidence loss applies and the rest of the surprise becomes uncertainty. Mild, unanswered rites always take the ordinary path. Uncertainty halves in about two days.

## Shape

- `Agent.trust?: Record<id, 0..1>`, `Agent.familiar?: Record<id, 0..1>`, `Agent.uncertainty?: 0..1`.
- `trustIn(listener, speaker)`, `baseTrust`, `nudgeTrust`, `met`, `credit`, `forgetPeople`, `kin`, `housemates` in `src/sim/trust.ts`.

## Connected to

- **owned-by:** [agent](agent.md)
- **joins:** [transmission](../../processes/transmission.md) (scales `hear`, the vicarious gain via `prestige`, and scold compliance)
- **looks-like-but-is-not:** `Agent.grudges` (hostility, an input to trust) and `relationship` (the inspector's reading).

## If you change this

- **Hits:** how fast and how far ideas spread; the share of `told` acquisitions; schism and faith formation.
- **Uncertainty hits:** susceptibility in `perceiveEvent` (×1+0.8u), hearsay deposit and uptake, gesture rate (×1+2u).

## Surfaces

| Surface | Role |
|---|---|
| `src/sim/observe.ts` | reads `trustIn` |
| `src/sim/beliefs.ts` | writes via `credit`; writes `uncertainty` |
| `src/sim/agent.ts` | decays `uncertainty`; reads it for the gesture rate |
| `test/mechanisms.ts` | "Shaken, or dug in" section; track-record and hearsay checks |

## See

- Source: `src/sim/trust.ts`
