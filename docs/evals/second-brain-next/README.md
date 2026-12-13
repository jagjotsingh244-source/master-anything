# Eval: Second Brain's proposed Next prompt (v0.8)

Checks whether the AI step behind v0.8 gives useful **Next** concepts before any UI is built. Run on 2026-12-12 with the Claude Code CLI (2.1.346), called the way the app calls it: no tools, no MCP servers, no session saved.

## Setup
- `data.mjs`: a four-goal brain (Neural networks, How LLMs work, Calculus basics, Car engines), with 23 learned ideas and plans where some concepts are still "not taught yet". It's **made up but realistic**: the real scripted four-goal run behind the v0.7 screenshots isn't saved in the repo. The context is built in the same shape as `think()` in `src/main/knowledge/index.ts`.
- `next-v1.md`: first draft. `next.md`: the second draft (adds "Look across goals" and "One concept, one name").
- `run.mjs` sends the context and the prompt to `claude -p`; `show.mjs` prints each reply and flags breaks of the rules.

## Runs
| Reply | Prompt | Model | Notes |
|---|---|---|---|
| v1-a, v1-b | v1 | Sonnet | two fresh runs, to see the variance |
| v1-c | v1 | Opus | |
| v2-d, v2-e | v2 | Sonnet | |
| v2-f | v2 | Opus | used as the mockup's Next data |
| v2-steady | v2 | Sonnet | given v1-a as "saved last time" |

## Findings
1. **Quality is good.** Every reply was sensible, one sitting's size and correct: SGD, Regularization, Vanishing gradients, Positional encoding, RAG, Partial derivative, Second derivative, Horsepower, Gearbox, Engine knock. Each `why` names what it builds on. One borderline case: "Convolutional neural network" (v1-a) is close to a whole field.
2. **No rule breaks in 7 runs.** No concept repeated a learned idea or anything in any plan, and no subject was invented: every concept used a subject already in use.
3. **Steady when given last time's list.** v2-steady kept all 17 saved concepts and added 1. Without a saved list, about 60% of concepts match between fresh runs, and names drift ("Partial derivative" / "Partial derivatives", "Turbocharger" / "Turbocharging", "Momentum and Adam optimizer" as one entry).
4. **New territory never happened.** It was allowed in every run (one per goal) and never used. Every concept stayed in a subject the goal already had. **Cut from v0.8.**
5. **Connections are thin.** Each run shared one concept between two goals (Partial derivative: Neural networks and Calculus basics; or Cross-entropy loss: Neural networks and How LLMs work). v2's "Look across goals" didn't raise that. Expect about one connection per few goals, not a rich web. Matching by exact name alone will miss some, so the app should match connections by meaning (as Match does for ideas).
6. **The same concept can land in different subjects** (Fine-tuning under Machine learning in one run, Deep learning in another). The saved list keeps it steady after the first run.
7. **Time:** 8 to 21 s a call.

## What this means for v0.8
Keep Next and connections; drop first principles (the probe and plan already cover them) and new territory. Pass last time's list every Update, normalise names, and match connections by meaning.
