# Second Brain v0.8: galaxies and planets (proposed)

> Status: **proposed, not built.** Talked through with the owner on 2026-12-12; clickable mockup in `docs/mockups/second-brain-v3.html` (made-up data, no model calls). Nothing below changes the app until the owner approves the mockup. The v0.7 design that is built today follows after this section.

## In plain words

- **Every goal chat is a galaxy,** turning slowly. Its stars are the concepts you learned in that chat. Galaxies of related goals sit near each other, joined by faint bridges; an unrelated goal (car engines next to machine learning) floats on its own.
- **Click a galaxy** and the others fade. Around it, **subjects orbit as planets** (Math, Machine learning, Deep learning…). Nothing about subjects is built in: the AI names them from your own goals, as in v0.7.
- **A bigger planet means you know more of that subject.** Size counts every concept you know in it, from this goal's chat *and* from your other goals. It's a count, never a score or a grade.
- **Click a planet** and it opens: the orbits stop, and the planet fills the map with its concepts on it.
  - **Known** (solid dots): what you know in this subject, each marked with the goal it came from.
  - **First principles** (dashed dots): what this goal rests on in this subject that you haven't learned, down to what you know, basics first.
  - **Next** (glowing moons just outside the planet): a few medium steps that build on what you know and widen the goal a little. Not a whole new field: one step out, usually 1 to 3 per planet.
- **The chat teaches the plan; Second Brain looks wider.** The probe and plan already find a goal's first principles and teach the gaps, so Second Brain doesn't repeat them:
  - **In your plan:** concepts the goal's plan will still teach show on the planet in the goal's colour, with **Go to chat** and no Test or Learn.
  - **First principles go beneath the plan:** the basics the plan assumed when the probe placed you, and gaps another goal exposes.
  - **New territory:** Next can bring in a planet the goal doesn't need but that sits right beside it (Optimization next to Neural networks). It's drawn faint and dashed until you know something in it.
  - **Learn once, helps more than one goal:** a concept two or more goals still need is ringed on its planet, tagged "helps 2 goals", and listed in a small panel on the map of all goals. Clicking it opens that planet.
- **First principles vs Next.** First principles are *below* the goal: what it rests on, so you need them to reach it. Next concepts are *one step past* it: not required, but they build on what you know and widen the goal a little.
- **The card beside it** lists the three groups. Every concept has **Remove from this goal**, and the ones to learn also have **I know this**. First principles and Next each have their own **Test** and **Learn** buttons: **Test first principles** / **Learn first principles**, and **Test next** / **Learn next**. A test asks one question on each concept in its group; each one you pass becomes known and the planet grows. Learn fills in New goal with that group, as Learn all did in v0.7. Removed concepts sit at the bottom with **Put back**.

**A running example.** You learned calculus basics in one chat and how neural networks learn in another. Open *Neural networks*: Math is the biggest planet, because you know six Math concepts (Gradient from this chat, five from *Calculus basics*). Open Math: Partial derivative, Minimum of a function and Vectors and matrices are its first principles; Curvature (second derivative) glows as next. Test first principles, pass all three, and Math grows to nine. Fail one and it stays where it was, ready for Learn first principles.

## Decisions (owner, 2026-12-12)

1. Goal = a slowly moving galaxy; subjects = planets in circular orbit around the goal you open.
2. A planet's size shows how much of that subject you know. Plain counts, no percentage or strength score (keeps v0.7's removal of v0.6 strength).
3. Next concepts move toward the goal and widen it a little, tied to its first principles. Keep it medium: a few per planet, never a new field.
4. Motion is slow; hovering a planet pauses the orbits, opening one stops them, and the system's reduce-motion setting stops all motion.
5. The side card has **Remove from this goal** for any concept. It hides the concept for this goal only; it stays known, and stays in your other goals.
6. **One planet per subject**, shared by every galaxy that needs it: known concepts are the same everywhere and a concept is never counted twice. First principles and Next are worked out per goal, so the same planet shows different ones in different galaxies.
7. Related galaxies sit close, joined by faint bridges where one goal's idea rests on another's (v0.7 decision 7, kept).
8. **Second Brain is dark space:** a black, starry background with glowing galaxies and planets. This replaces v0.7 decision 9 (blend with the app's light page); the whole app's UI is being redesigned next, so the rest of the app is left as it is for now.
9. **Test and Learn are separate for each group** (owner, 2026-12-12, replacing one Test all / Learn all). A test covers every concept in its group. A pass makes it known and the planet grows; a miss stays where it was, and that group's **Learn** fills in a new goal with what's left.
10. **Second Brain is wider than the chat** (owner, 2026-12-12). Concepts in a goal's plan stay the chat's job and show as In your plan; Second Brain's first principles go beneath the plan and across goals; Next can open new-territory planets; and concepts that help more than one goal are shown as connections.

## What changes from v0.7

| v0.7 | v0.8 |
|---|---|
| Goal cloud | Galaxy, slowly turning; concepts are its stars (names on hover) |
| Dashed subject clouds of needs | Planets in orbit, sized by what you know |
| Subject card: needs only | Planet card: Known (all goals), First principles, Next |
| Needs look only down, at foundations | Adds **Next**: a few concepts one step out |
| Not for me (removes from every goal) | **Remove from this goal** (per goal), with Put back |
| Needs can repeat what the plan will teach | Plan concepts show as **In your plan**; first principles go beneath the plan and across goals |
| Needs stay inside subjects the goal uses | **New territory** planets for next steps beside the goal |
| — | **Learn once, helps more than one goal**: concepts several goals need |
| Test me, Learn all | Test and Learn for each group (first principles, next), the same quiz; passing grows the planet |

Unchanged: Extract, Match and Merge; Update and Not now; notes, In your words, Go to chat, .md export; search; probe, plan and teaching never read Second Brain.

## How it works (proposed)

- **Needs** gains one field per need: `kind`, either `first-principle` or `next`. The prompt asks for next concepts that build on what the learner knows, serve the goal, and stay one step out, at most three per subject per goal. It keeps last time's needs steady, as today.
- **In your plan** comes from the goal's `plan.md`, which Needs already gets: concepts marked not taught yet are shown as In your plan, and the app takes them out of that goal's first principles and next.
- **Beneath the plan:** the Needs prompt asks for first principles below where the plan starts (what it assumed you know), and for gaps that another of your goals exposes, never for concepts the plan already lists.
- **New territory:** a next concept may name a subject the goal has no planet for. The app adds that planet to the goal's orbits, faint and dashed, until the learner knows a concept in it.
- **Connections** are counted by the app: a first principle or next concept that two or more goals still need (by name, or matched as the same idea) gets a ring and a "helps N goals" tag, and is listed on the map of all goals. Learning it once counts for every goal.
- **Removed from this goal** is saved per goal and subject (`goal|subject|concept`), and the app filters it out of that goal's view only. v0.7's Not for me entries load as removed from every goal, so nothing comes back after upgrading.
- **Planet size** is counted by the app: the number of ideas whose subject is that planet, across all goals. Removing a concept from a goal hides it there but doesn't shrink the planet, because you still know it.
- **Drawing:** the same SVG and animation loop as v0.7, with no new dependency. Galaxies are seeded spirals of dots in the goal's colour, on a dark starfield used only inside Second Brain (decision 8).

---

# Second Brain (v0.7)

> Status: built in v0.7 on the owner's go-ahead (2026-12-11, "build it and push it and release"), after a clickable mockup (`docs/mockups/second-brain-v2.html`) the owner reviewed. It replaces v0.6's directions, blob strength and Do I know…? (DECISION-a3211892). Extract and Match are unchanged from v0.6; the Needs and Test prompts are new and were reviewed with the build.

## In plain words

Second Brain is a map of what you've learned, in your own words, and of what each goal still needs.

- **Each goal is a cloud** of the concepts you learned in that chat. Goals that share concepts, or whose reasoning runs into each other, sit closer and are joined by lines where they meet.
- **Click a goal** and the other clouds fade. Around it, dashed **subject clouds** (Math, Vector databases, Physics…) hold the concepts that goal rests on that you haven't learned yet, down to what you already know. No subject list is built in: the AI names subjects from your own goals.
- **Click a subject cloud** for its concepts, basics first, each with why the goal needs it and whether it's ready to learn. Then:
  - **Test me** asks one question on each, answered in your own words. Each one you pass moves into the goal's cloud, with your answer as its note.
  - **Learn all** fills in New goal with all of them ("Learn Partial derivative and Minimum of a function, for Understand how neural networks learn"), for you to edit and send. The probe then checks what they rest on, as for any goal.
  - **I know this** moves one straight into the goal; **Not for me** takes it out of every goal's needs, with **Put back**.
- **Search** finds a concept you learned, or one still needed, and takes you to it; a learned one has **Go to chat**, back to the lesson where you learned it.
- **Second Brain updates only when you say so,** because updating uses your coding agent's usage.

**A running example.** You learned how neural networks learn: loss, gradient, gradient descent, learning rate. Clicking that cloud shows **Math · 3 to learn** (Derivative, then Partial derivative and Minimum of a function, which rest on it) and **Machine learning · 3 to learn** (Artificial neuron, Weights, Training data). You press Test me on Math and explain the derivative as the slope at a point; it passes and joins the goal's cloud, and Partial derivative is now ready to learn.

## What you'll see

### The map
- The app's own light page, with a faint dot grid, the app's fonts and colours, and the controls floating over it in small cards. Each goal's cloud is tinted with its colour.
- **Concepts** are dots named under them; a concept two goals taught has a ring. **Arrows** run from an idea to what follows from it; lines between two goals' clouds are where they meet.
- **Needs** are hollow dashed dots in dashed subject clouds, linked by dashed arrows to what they lead to: to each other, basics first, and to the goal's concepts that rest on them.
- **Motion,** after Obsidian's graph view: the map settles when it opens and drifts gently; clicking a goal fades the rest and the subject clouds slide out; a concept you pass glides from its subject cloud into the goal. Hover a concept to light up its links; drag one and the rest follow. With the system's reduce-motion setting on, nothing drifts.
- **Crumbs** at the top: "All goals · 4 goals, 27 concepts · Download all", or "All goals › the goal" when one is in focus. Escape or a click on empty space steps back.

### Clicking an idea: its note
The card on the right is the note:
- **At the top:** the goals that taught the idea, how it got there when it was not taught ("passed a test", "you said you knew it"), and its name.
- **The idea:** its statement, taken from the tutor's teaching as today.
- **In your words:** how you explained it in the lesson, kept close to your own wording. If you never explained it, for example because you answered "I don't know", it says "You haven't explained this one in your own words yet."
- **At first you thought:** a mistake you made and then corrected, with the correction. Left out when there was none.
- **Rests on** and **Leads to:** linked names.
- **Go to chat** opens the goal's chat at the lesson that taught it; "Also learned in" links the other lessons.
- **View .md** opens the note's Markdown in a sheet with **Copy**. **Download .md** saves it where you choose.

An example note as Markdown. The learner's words here are made up for the example:

```markdown
---
idea: Training cutoff
blob: Machine learning
learned in: RAG, concept 1
---
# Training cutoff

A language model's training data ends at a fixed date, called its training cutoff; after that date the model learns nothing new on its own, and conversations with users do not update its knowledge.

## In your words
Uncle Dev couldn't know who won, because everything he knows stops the day he left.

## At first you thought
That he'd have heard the result somehow. Nothing reaches him after he leaves, just as nothing reaches a model after its cutoff.

## Follows from
- [[Language model]]

## Leads to
- [[Knowledge gap: recent facts]]
```

### Clicking a subject cloud
- **At the top:** the subject and the goal ("Math · for Understand how neural networks learn").
- **Its concepts,** basics first, each with why the goal needs it, and "ready to learn" or what it rests on. Each has **I know this** and **Not for me**.
- **Test me** and **Learn all**, and under them "Checking uses a little of your Claude Code usage."
- **Not for you:** what you set aside, each with **Put back**.

### Test me
- One question per concept, in the card, one at a time: "Explain Partial derivative as if to a friend, and say how it connects to what you learned in “Understand how neural networks learn”." The app writes the question, so asking costs nothing.
- **Check my answers** makes one call. The results say Passed or Not yet for each, with one line on what the answer showed or missed. An empty answer never passes.
- A passed concept joins the goal with a full statement written by the checker and your answer, kept close to your words, as In your words. It leaves every goal's needs.
- **Learn the rest** fills in New goal with the ones not passed.

### The update card
- **New lessons.** When lessons were taught since the last update, opening Second Brain shows: "3 new lessons since your last update. Updating uses some of your Claude Code usage." with **Update** (primary) and **Not now**. The CLI's name follows Settings.
- **Deleting a goal needs no update.** Its cloud and its needs leave the map at once.
- **Not now** keeps the last picture, with a quiet line at the top: "3 lessons not added · Update".
- **While updating:** "Adding “Embeddings”… 2 of 3", then "Working out what your goals need…". The map stays usable.
- **If a step fails,** its lesson waits and the card offers Update again, as the old Add them did.

## How it works

**The one rule: the AI makes every judgement, and the app only counts, draws and links.**

| Step | Runs | What it does | Done by |
|---|---|---|---|
| 1. Extract | At Update, for each new lesson | Lists the lesson's core ideas and the reasoning between them, each idea's subject, and the learner's notes from their replies | AI |
| 2. Match | At Update, only when other goals hold similar ideas | Says which new ideas Second Brain already holds | AI |
| 3. Merge | After each lesson | Adds the ideas, notes and links | App |
| 4. Needs | Once per Update | For each goal, the concepts it rests on that the learner hasn't learned, down to what they know, each with a subject, why, what it rests on and which ideas rest on it. Keeps last time's needs steady | AI |
| 5. Test | Only on Check my answers | Marks each answer pass or not, and for a pass writes the statement and In your words | AI judges, app moves |

The app takes out of the needs anything that is an idea (by name or another name), a concept a plan marked already known, or one the learner set aside, and works out "basics first" and "ready to learn" from what each need rests on.

### What each call gets and gives back
These calls use no tools and get none of your files.
- **Extract** and **Match:** as in v0.6.
- **Needs.**
  - Gets: each goal's title, its plan's concepts and whether each was taught, already known, skipped or not taught yet, and the ideas it taught; every idea's name and statement; concepts already known, lessons not added yet, and topics set aside; the subjects in use; and the needs saved last time.
  - Gives back: for each goal, its needs, each with a subject, one line on why, the needs it rests on, and the ideas that rest on it.
- **Test.**
  - Gets: the goal, the ideas it taught, and for each concept, why the goal needs it, the question and the answer.
  - Gives back: for each, pass or not, one line to the learner, and when it passes, a statement and In your words.

## Decisions

### v0.7, decided by the owner (2026-12-11)
1. A goal is a cloud of the concepts learned in its chat. Clicking it hides the other clouds and shows subject clouds holding what that goal still needs.
2. Needs come from the goal itself, down to first principles; no subject list or rule is written into a prompt. The system has to generalise to any goal.
3. Every suggested concept has I know this and Not for me.
4. Test me is a quiz inside Second Brain; passing moves the concept into the goal.
5. Learn all starts one goal with all the subject's concepts, and the probe checks what they rest on.
6. Search finds any concept and goes to the chat where it was learned.
7. Goal clouds that share concepts are joined by lines.
8. Clicking a goal opens no side card: the map is enough.
9. The look blends with the rest of the app, with motion after Obsidian's graph view.

These replace v0.6's directions, blob strength, ghost dots, Learn next, Coming up and Do I know…? (v0.6 decisions 4, 5, 8, 11 and 12, and P3, P4, P7, P8, P9 and P11). The rest stand.

### v0.6, decided by the owner (2026-12-10)
1. Rename Knowledge graph to Second Brain. Each note holds the learner's own reasoning for its idea.
2. Use our own animated map in the app, built on an open-source graph library. There's no Obsidian integration and no "Open in Obsidian" button. d3-force already lays out the graph, so this adds no new dependency.
3. Any note can be viewed or downloaded as a Markdown file, for use in other AI tools.
4. Ideas gather into subject blobs, and Second Brain links related blobs itself.
5. The learner never sets Second Brain a goal. It works out by itself what the learner is trying to learn and which directions they're heading in. Each blob is measured by what its direction needs from it, down to first principles, never against the whole field. What's missing becomes "learn this next, because…".
6. Being taught means learned: strength counts ideas and never grades understanding.
7. The AI makes every judgement: which blob, which direction, what's needed, what's covered and what comes next.
8. Weak blobs look different from strong ones, and connected blobs sit closer.
9. No update after every lesson. Opening Second Brain offers Update or keeping the old picture, and says updating uses the learner's usage.
10. Second Brain may read every chat, every completed lesson and every concept, including concepts the plan marks "already known". The probe, plan and teaching never read Second Brain: the opening questions alone decide what's known and what gets taught again.
11. A search answers "do I know this?", and every idea links back to the lesson where it was learned.
12. One app can serve unrelated directions, such as AI and car engines. Each has its own group of connected blobs and its own weaknesses.

### v0.6, proposed and approved (2026-12-10)
- **P1. Notes have three parts:** the idea, In your words, and At first you thought. *Instead of:* In your words only. *Why:* a mistake you've corrected is often the most useful thing to keep, and the tutor's statement keeps every note correct even when your words weren't.
- **P2. The app counts, the AI judges.** *Instead of:* the AI also gives the score. *Why:* code counts exactly; AI sometimes miscounts.
- **P3. Directions grow with you, blob by blob.** Each direction lists what it needs from each blob, basics first, only as deep as your goals reach. There is no fixed list or number: the AI works the depth out from your own chats, so learning how models are trained can make Math need much more than using a model does (an illustration, not a rule; the prompt names no subject). Saved directions are kept, and gain needs only when your goals go deeper or wider; a new direction appears as soon as your lessons start one. *Instead of:* about 20 topics for a whole direction (the first build), which left Math with 3 needs however deep the learner went (owner, 2026-12-10). *Why:* a yardstick that moves on its own makes strength jump for no reason, but one that never deepens can't show the weaknesses that matter.
- **P4. Brightness and a label show strength; ghost dots and solid or dashed lines show the gaps.** *Instead of:* size, or a plain list. *Why:* size already shows how many ideas a blob holds, the label keeps strength readable for everyone, and you see the gaps at a glance.
- **P5. Notes are made from `graph.json` when you view or download them.** *Instead of:* a folder of .md files kept on disk. *Why:* there's one source of truth and nothing to keep in sync.
- **P6. Download all saves every note as one Markdown file.** *Instead of:* one note at a time only. *Why:* most AI tools take one file far more easily than fifty.
- **P7. Start learning this fills in New goal, which you edit and send.** *Instead of:* starting the goal at once. *Why:* the goal stays in your own words, and the opening questions still decide what you know (decision 10).
- **P8. Search calls the AI only when you press Enter.** *Instead of:* on every search. *Why:* typing stays instant and free.
- **P9. Keep the dark canvas and floating cards; only the goal clouds become subject blobs.** *Instead of:* a whole new look. *Why:* it's built and credited, so the change stays small. NFR-6's wording changes (below).
- **P10. The first update after upgrading redoes the lessons already in the graph,** so they get blobs and notes. The card says how many. Ideas kept from deleted goals get their blob from Check but no In your words, because their lessons are gone. *Instead of:* leaving old ideas unsorted. *Why:* the whole brain works the same way.
- **P11. A blob two directions need appears once, with a strength for each.** On the map it glows by the weaker one, and clicking a direction's name shows only that direction. *Instead of:* a separate copy of the blob in each direction. *Why:* what you learn in Math counts for both, and glowing by the weaker strength never hides a gap.

### Settled from the open question
- **Concepts you already knew** count as known (decision 10). Their names go to Needs, and the app takes them out of what any goal needs, so Second Brain never tells you to learn them. They get no note, because they were never taught.

## Not in this version
- **Ask your Second Brain:** a chat that answers from your notes.
- **Fading concepts and review quizzes:** spaced repetition is a release-1 non-goal in SPEC.md.
- **A replay** of your Second Brain growing.
- **Editing notes** in the app.
