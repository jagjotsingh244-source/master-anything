# Second Brain — design proposal (v0.6)

> Status: approved by the owner on 2026-12-10 ("let's build it"), with P1–P11 as written. Nothing is built yet. Next: record the decisions in Genesis, fold them into SPEC.md and DESIGN.md, then build the tasks below one at a time. Each prompt's wording is still agreed with the owner before it's written (NFR-4).

## In plain words

The knowledge graph becomes **Second Brain**: a map of what you've learned, in your own words, that also shows what you still need.

- **Every idea you're taught becomes a note.** A note holds what the idea says, how you explained it, and what you got wrong at first. It links to the ideas it builds on and back to the lesson where you learned it. You can read it in the app or download it as a Markdown file for any other AI tool.
- **Ideas gather into blobs, one per subject,** such as Machine learning or Math. Second Brain links related blobs itself.
- **Second Brain works out where you're heading on its own.** You never set it a goal. From what you learn, it names your **directions**, such as AI or Car engines, and judges each blob only by what its direction needs. Math isn't judged against all of math, only against the math AI needs. Weak blobs look faint and strong ones bright, and topics you still need show as ghost dots.
- **One app, many directions.** Learn about AI and about car engines, and they become two separate groups of blobs, each with its own weaknesses.
- **A search answers "do I know this?"**, even when you use different words from the lesson.
- **Second Brain updates only when you say so,** because updating uses your coding agent's usage.

**A running example.** You've finished the first concept of your RAG goal, and you've started learning how car engines work. Without being told, Second Brain sees two directions: **AI** and **Car engines**.

- **For AI,** it works out that you'll need Embeddings and Similarity search (Machine learning), and that those rest on Vectors and Probability (Math). Your Math blob is all ghost dots, joined to Machine learning by a dashed line. Its card says: *Learn Vectors next: your Embeddings and Similarity search rest on them.*
- **For Car engines,** it works out that you'll need the four-stroke cycle (Engines), which rests on heat and pressure (Physics).
- **The two groups sit apart** and are judged separately. A strong Physics blob for car engines can't hide a weak Math blob for AI.

## What you'll see

```
+-------------+--------------------------------------------------------------+
| Master      |  Second Brain        [ Do I know…?         ]  [12 ideas]     |
|   Anything  |   +-----------------------------------------------+          |
|             |   | 3 new lessons since your last update.         |          |
| + New goal  |   | Updating uses some of your Claude Code usage. |          |
| ∴ Second    |   | [Update]   Not now                            |          |
|   Brain     |   +-----------------------------------------------+          |
| GOALS       |   AI                              CAR ENGINES                |
| ● RAG       |   (Machine learning) - - (Math)   (Engines) --- (Physics)    |
| ● Engines   |     ●  ●  ●  ○  ○         ○  ○     ●  ●  ○        ●  ○       |
|             |                                                              |
| ⚙ Settings  |                                        [+] [−] [Fit]         |
+-------------+--------------------------------------------------------------+
   ● an idea you learned    ○ a ghost dot: needed, not learned yet
   - - related, not linked by what you've learned yet    --- linked
```

### The map
- The dark canvas and floating cards stay as they are today.
- **Blobs.** Each blob is a soft cloud for one subject, named at its centre. Blobs replace today's one cloud per goal; which goal taught an idea moves into its note.
- **Directions.** Each direction's name sits above its group of blobs. Unrelated directions share no links, so they drift apart into separate groups.
- **Strength.** A blob glows brighter the more of what its direction needs from it you know, with a label such as `6 of 9 needed`, because brightness alone is hard to read. A blob that no direction needs shows only its number of ideas.
- **A blob two directions need** (say car engines turn out to need some Math too) appears once, between the two groups. It has a strength for each direction and glows by the weaker one, so a gap is never hidden. Clicking a direction's name shows only that direction, with each blob's strength for it.
- **Dots.** Ideas stay small white dots. **Ghost dots** are hollow dashed rings: topics you need but haven't learned.
- **Lines between ideas** work as today: an arrow means one idea follows from another.
- **Lines between blobs.** Second Brain links blobs that are related, such as Machine learning and Math. A link stays dashed until you learn something that joins them, and turns solid once a chain of reasoning runs between ideas in the two blobs. Blobs with more links between them sit closer, because d3-force, which already lays out the graph, treats each link as a spring.
- **Motion.** The map settles into place when it opens. After an update, new ideas fade in at their blob and settle. Hovering an idea lights up its neighbours and dims the rest. The motion is gentle and stops once the map has settled. With the system's reduce-motion setting on, nothing moves.

### Clicking an idea: its note
The card at the bottom left becomes the note:
- **At the top:** the blob, the goals that taught the idea, and the idea's name.
- **The idea:** its statement, taken from the tutor's teaching as today.
- **In your words:** how you explained it in the lesson, kept close to your own wording. If you never explained it, for example because you answered "I don't know", it says "You haven't explained this one in your own words yet."
- **At first you thought:** a mistake you made and then corrected, with the correction. Left out when there was none.
- **Follows from** and **Leads to:** linked names, as today.
- **Where I learned it:** one link per lesson that taught the idea ("RAG · concept 1"). Each opens that goal's chat at the start of that lesson.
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

### Clicking a blob: its report
- **At the top:** its name, and its strength for each direction that needs it ("For AI: 6 of 9 needed").
- **What's in it:** its ideas, each with Where I learned it.
- **Still needed:** its ghost dots, basics first, each with why ("your Embeddings rest on it").
- **Learn next:** up to 3 topics for each direction, basics first.
  - A topic one of your plans will teach says "Coming up in RAG" and has **Open goal**.
  - Any other topic has **Start learning this**, which opens New goal with the topic filled in ("Learn Vectors, for AI"), ready for you to edit and send.
- **Rests on** and **Needed by:** the blobs it links to.

### Search: "Do I know…?"
- **As you type:** ideas whose name or statement holds your words light up, instantly and for free, as today.
- **Press Enter** and the AI answers in a card:
  - **Yes:** "You learned this as “Parametric knowledge”." with Where I learned it.
  - **Partly:** "Not taught yet, but you know Derivative, one of the 3 ideas it rests on." with Start learning this.
  - **Not yet:** with Start learning this, or Coming up in a goal.
- **Lessons not added yet count too** ("You learned it in “Embeddings”, which isn't in your Second Brain yet"), so the answer isn't wrong just because you haven't updated.
- **The hint under the box** says pressing Enter uses a little of your usage.

### The update card
- **New lessons.** When lessons were taught since the last update, opening Second Brain shows: "3 new lessons since your last update. Updating uses some of your Claude Code usage." with **Update** (primary) and **Not now**. The CLI's name follows Settings.
- **Deleting a goal needs no update.** The app recounts on the spot, and a direction with no ideas left disappears.
- **Not now** keeps the last picture, with a quiet line at the top: "3 lessons not added · Update".
- **While updating:** "Adding “Embeddings”… 2 of 3", then "Checking your directions…". The map stays usable.
- **If a step fails,** its lesson waits and the card offers Update again, as today's Add them does.
- **A new direction** gets a line once the update ends: "New direction: Car engines."

## How it works

Update runs these steps in order. **The one rule: the AI makes every judgement, and the app only counts, draws and links.** Counting is something code does exactly and AI sometimes gets wrong.

| Step | Runs | What it does | Done by |
|---|---|---|---|
| 1. Extract | For each new lesson | Lists the lesson's core ideas and the reasoning between them, as today. New: names each idea's blob, and writes In your words and At first you thought from your messages in that lesson | AI |
| 2. Match | For each new lesson, only when other goals hold similar ideas | Says which new ideas Second Brain already holds, as today | AI |
| 3. Merge | After each lesson | Adds the ideas, notes and links, and records the lesson each idea came from | App |
| 4. Directions | Every update | Works out where you're heading from everything you've learned: each direction, the core topics it needs blob by blob down to the basics, and which blobs are related. Keeps the directions saved last time unless the new lessons point somewhere new | AI |
| 5. Check | Every update | Marks each needed topic known or missing, and picks up to 3 to learn next for each direction, basics first | AI judges, app counts |

Search's answer is one more AI call, made only when you press Enter.

**What counts as known:** every idea you were taught, because being taught means learned. Nothing grades how well you understood it.

### What each call gets and gives back
Like today's graph calls, these use no tools and get none of your files.
- **Extract (changed).** It gets everything it gets today, plus your messages in that lesson and the names of the blobs that already exist. An idea's statement still comes only from the tutor's teaching, so a note's facts are never your mistakes. Your words go only into In your words and At first you thought.
- **Directions (new).**
  - Gets: every idea's name, statement and blob; as clues, what each of your chats set out to learn and its plan's concept names; and the directions saved last time.
  - Gives back: each direction's name and its core topics, about 20, blob by blob and basics first, with what each topic rests on and which plan concept teaches it, if any. Also which blobs are related. The app uses the plan concept to say "Coming up in RAG".
- **Check (new).**
  - Gets: the saved directions, every idea's id, name, statement and blob, and the names of lessons taught but not added yet.
  - Gives back: for each needed topic, the ideas that cover it or "missing", up to 3 next topics for each direction, basics first, with a one-line reason each, and a blob for any idea that has none.
- **Ask (new, for search).**
  - Gets: the question, every idea's id, name, statement and blob, the saved directions, and the names of lessons not added yet.
  - Gives back: Yes, Partly or Not yet, the ideas that answer it, and one line on why.

## Decisions

### Decided by the owner (2026-12-10)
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

### Proposed, approved by the owner (2026-12-10)
- **P1. Notes have three parts:** the idea, In your words, and At first you thought. *Instead of:* In your words only. *Why:* a mistake you've corrected is often the most useful thing to keep, and the tutor's statement keeps every note correct even when your words weren't.
- **P2. The app counts, the AI judges.** *Instead of:* the AI also gives the score. *Why:* code counts exactly; AI sometimes miscounts.
- **P3. Directions stay steady.** Each is saved with about 20 core topics, and changes only when new lessons point somewhere new; a new direction appears as soon as your lessons start one. *Instead of:* working them out from scratch at every update, with no limit on topics. *Why:* a yardstick that moves on its own makes strength jump for no reason, and a direction with no limit never ends, so it would always look weak.
- **P4. Brightness and a label show strength; ghost dots and solid or dashed lines show the gaps.** *Instead of:* size, or a plain list. *Why:* size already shows how many ideas a blob holds, the label keeps strength readable for everyone, and you see the gaps at a glance.
- **P5. Notes are made from `graph.json` when you view or download them.** *Instead of:* a folder of .md files kept on disk. *Why:* there's one source of truth and nothing to keep in sync.
- **P6. Download all saves every note as one Markdown file.** *Instead of:* one note at a time only. *Why:* most AI tools take one file far more easily than fifty.
- **P7. Start learning this fills in New goal, which you edit and send.** *Instead of:* starting the goal at once. *Why:* the goal stays in your own words, and the opening questions still decide what you know (decision 10).
- **P8. Search calls the AI only when you press Enter.** *Instead of:* on every search. *Why:* typing stays instant and free.
- **P9. Keep the dark canvas and floating cards; only the goal clouds become subject blobs.** *Instead of:* a whole new look. *Why:* it's built and credited, so the change stays small. NFR-6's wording changes (below).
- **P10. The first update after upgrading redoes the lessons already in the graph,** so they get blobs and notes. The card says how many. Ideas kept from deleted goals get their blob from Check but no In your words, because their lessons are gone. *Instead of:* leaving old ideas unsorted. *Why:* the whole brain works the same way.
- **P11. A blob two directions need appears once, with a strength for each.** On the map it glows by the weaker one, and clicking a direction's name shows only that direction. *Instead of:* a separate copy of the blob in each direction. *Why:* what you learn in Math counts for both, and glowing by the weaker strength never hides a gap.

### Settled from the open question
- **Concepts you already knew** count as known (decision 10). Their names go to Check and Ask, so Second Brain never tells you to learn them. They get no note, because they were never taught.

## What changes in today's app

Assuming the proposals above are approved:

- **`prompts/graph.md`:**
  - Extract reads the learner's messages for the lesson, so "Nothing the learner wrote" goes.
  - Extract names a blob for each idea, and runs at Update instead of after each lesson.
  - It gains three sections: Directions, Check and Ask. Their wording is agreed with the owner before it's written (NFR-4).
- **`src/main/knowledge`:**
  - `graph.json` gains each idea's blob, its notes per lesson and the lesson it came from (today it records only the goal), plus the saved directions.
  - The automatic graph job after each teach call goes; Update runs it.
  - The pending count behind today's Add them link drives the update card.
- **`SPEC.md`:**
  - New functional requirements and acceptance criteria for Second Brain. Today the graph has none, only NFR-6.
  - NFR-6 is reworded: learnharness's mechanism (Extract, Match, Merge) and its dark-canvas look stay credited; blobs, strength, ghost dots, notes and search are this project's own.
  - FR-14 is unchanged: lessons never read Second Brain.
- **`docs/DESIGN.md`:**
  - Screen 8 becomes Second Brain (v0.6), and the sidebar says Second Brain.
  - The goal menu's "Also remove its 9 ideas from your knowledge graph" becomes "from your Second Brain".
  - New tokens for ghost dots and blob strength.
- **`README.md`:**
  - The knowledge graph sections become Second Brain.
  - The line saying the graph's calls never get "your answers" changes.
- **Tests:** new cases for notes, blobs, the update card, the Directions and Check replies, counting, search and download, all on the fake CLI, so they spend no usage.

## Not in this version
- **Explain it back:** write your own explanation when a note has none, and the tutor checks it.
- **Ask your Second Brain:** a chat that answers from your notes.
- **Fading ideas and review quizzes:** spaced repetition is a release-1 non-goal in SPEC.md.
- **Saving a sentence from a lesson** into its note.
- **A replay** of your Second Brain growing.
- **Editing notes** in the app.

## Build plan

Five small tasks, one at a time, each agreed before it starts. **Rule for every task:** its prompt wording is agreed before it's written (NFR-4), and it's tested on the fake CLI.

| Task | What it delivers |
|---|---|
| 1. Notes | The Second Brain name; Extract writes notes and names blobs; In your words, At first you thought, Where I learned it, View and Download .md, Download all |
| 2. Update on demand | The update card with its usage note; Extract runs at Update instead of after each lesson; upgrading old graphs |
| 3. Blobs and directions | Directions and Check; strength, ghost dots, direction groups, lines between blobs, the blob report and Learn next |
| 4. Search | "Do I know…?" with Yes, Partly and Not yet |
| 5. Motion and finish | Settling and hover motion, reduce-motion support, README and screenshots |
