# UI design — Master Anything

Agreed with the owner in the T1B design session on 2026-12-09. Style name: **Editorial**, which means calm, premium and like a well-made book. Restraint carries the design: lots of space, hairline borders, near-monochrome colour and one accent.

## Layout

Sizes were enlarged by the owner on 2026-12-09 after seeing the first build (about 1.2× the T1B mockups). v0.2 (2026-12-10) put all generated text in boxes, kept answered probe questions in the conversation and gave teaching more editorial type (DECISION-0240f5b5), added visuals and formulas (DECISION-42c0fca4) and the app icon (DECISION-92cf5c46). v0.3 (2026-12-10, the owner's requests) added the goal menu, the plan as a path shown in the chat, and the knowledge graph. v0.4 (2026-12-10) rebuilt the knowledge graph on learnharness's mechanism and look, used with its authors' permission (DECISION-619e3889). v0.5 added Settings: the CLI, its model and thinking level (DECISION-4ec04257). v0.6 turns the knowledge graph into Second Brain (`docs/SECOND-BRAIN.md`, DECISION-SB-01 to SB-12, SB-P01 to SB-P11). v0.7 (2026-12-11) rebuilds Second Brain by goal, on the app's own light page (DECISION-a3211892).

```
+-------------+-------------------------------------------+
| Master      |  Recursion / 3 of 9               [Plan]  |
|   Anything  |  ─────────── (progress hairline)          |
|             |                                           |
| + New goal  |  chat column (max ~760px, centred)        |
| ∴ Second    |                                           |
|   Brain     |                                           |
| GOALS       |                                           |
| ● Goal one  |                                           |
| ● Goal two  |                                           |
|             |  [ composer ........ I don't know  (↑) ]  |
| ⚙ Settings  |                                           |
+-------------+-------------------------------------------+
```

- **Left sidebar** (darker): one-line logo, "New goal", "Second Brain", then one chat per learning goal, each with its own colour dot. Right-click or double-click a goal for its menu (screen 7). **Settings** sits at the bottom (screen 9).
- **Main pane** (lighter): one conversation per goal, which scrolls on its own while the top bar and composer stay put. Probe, plan, teach and final project flow in it, top to bottom.
- **Top bar:** where you are (`Recursion / 3 of 9`) on the left and a **Plan** button on the right. A hairline under it shows plan progress.
- **Silver Hound** (owner, 2026-12-13, after HorizonX's Silver Hound texture and Lumen dashboard, licensed by the owner). One WebGL layer behind everything (`src/renderer/src/field.tsx`) draws the window as the texture is made: soft-focus tones first (silver, lighter in the middle and darker in the corners; the dark side, whose edge is an uneven soft curve; black birds), then film grain over all of it, strongest in the mid-greys and gone in white and black. The birds move like Lumen's moths: they drift and gather, one darts off now and then, they scatter from the pointer, steer round text that sits straight on the silver and fade if they can't. The dark and the silver meet in a wide soft blend with smoky wisps reaching into the silver. Every block of text sits on liquid glass (`--glass` tokens: a light tint, little blur, bright rims), so birds pass behind it as soft shapes. Second Brain turns the window over: a soft black wave sweeps in from the left through the grain, the sidebar becomes silver with dark text, the map is black, and there are no birds. It turns back the same way. Everything holds still with reduced motion.
- One theme only. There is no theme toggle.

## Colour tokens

| Token | Value | Use |
|---|---|---|
| `sidebar` | `#070707` | left sidebar |
| `page` | `#F4F4F2` | main pane |
| `surface` | `#F7F7F5` | composer, cards, options |
| `bubble` | `#E6E6E3` | learner messages |
| `box` | `#F1F1EF` | tutor messages and probe questions: a shade darker than the page |
| `box-line` | `#FFFFFF` | the box's hairline |
| `selected` | `#DADAD6` | active goal in sidebar |
| `ink` | `#101011` | text, primary buttons, done state |
| `ink-2` | `#222224` | tutor body text |
| `muted` | `#5F5F5B` | metadata, labels |
| `placeholder` | `#85857F` | input placeholders |
| `line` | `#CFCFCA` | hairlines, card borders |
| `line-strong` | `#BFBFBA` | control borders |
| `accent` | `#A4502E` | the single accent (terracotta) |
| `ok` | `#5E7D6A` | CLI connected, success |
| `warn` | `#BA7517` | CLI reconnecting |
| `error` | `#A32D2D` | CLI failed |
The night tokens (v0.4–v0.6, after learnharness) went in v0.7: Second Brain now uses the app's own light tokens.

Goal dot colours rotate through muted hues: `#A4502E`, `#5E7D6A`, `#6A6A8E`, `#8A6A3E`, `#7A5C7A`.

Use the accent sparingly: for "Anything" in the logo, small section kickers ("CONCEPT 2 OF 9", "FINDING WHERE YOU ARE", "YOUR TURN"), the story's drop cap, the bar beside a pull-quote, list markers, the current concept in the plan, and the goal marker. Never for buttons. Primary buttons are ink.

Diagrams and charts use the same palette: nodes in `bubble` with a hairline border, and chart series in the goal dot colours.

## Type

Bundle all three as free Google fonts with the app, so they work offline.

| Font | Use |
|---|---|
| **Instrument Serif** | logo (27px), screen and story titles (28–46px), option letters, plan heading |
| **Newsreader** | everything the tutor says: stories, explanations, questions (18.5px, line-height 1.6; probe question 21px) |
| **Inter** | learner messages, the interface, labels, buttons (11.5–16px; learner messages 16px) |

The type shows who is speaking: the tutor writes in serif inside a rounded box a shade darker than the page, and the learner writes in sans inside a soft bubble at the right. Kickers are 10.5px uppercase with `letter-spacing: .1em`, in the accent colour.

Teaching type, like a good magazine page: the story opens with a drop cap (Instrument Serif, accent, about three lines tall); headings and short bold lead lines are in Instrument Serif at 24px; numbered lists use small accent rings; tables are white with hairline rows in Inter; code is in a white box. Formulas (KaTeX) sit in a white box when on their own line.

## Components

- **Logo:** `Master Anything` on one line in Instrument Serif, with *Anything* in italics and the accent colour, after a small mark (below).
- **App icon and mark** (DECISION-moon-logo, owner 2026-12-12, replacing DECISION-92cf5c46's plan-dot M): a cratered moon lit from the upper left, inside a drop of liquid glass with a warm accent caustic, on a black rounded tile. Sources: `build/icon.svg` and `build/icon-small.svg` (64px and below), made by `docs/brand/moon.mjs`; the sidebar uses the small tile (`src/renderer/src/logo.svg`).
- **Tutor box:** every tutor message and every probe question sits in a `box` fill with a `box-line` hairline and a 16px radius, 18px × 24px padding.
- **Composer:** a white rounded box (16px radius, hairline border, 15.5px text) containing a placeholder ("Write your reasoning"), an **I don't know** button (bordered, help icon), and a 38px square ink Send button with an up arrow.
- **Buttons:** primary is an ink fill with page-coloured text, 8px radius. Secondary is a hairline border on white. Only one primary per view.
- **Learner bubble:** `bubble` fill, 18px radius with a 5px bottom-right corner, 13px × 18px padding, max 72% width, right-aligned.
- **Story block:** a "CONCEPT 2 OF 9" kicker and the concept name in Instrument Serif above the box, then the story in the box with a drop cap.
- **Pull-quote:** a line quoted from the learner's files: italic Newsreader at 21px with a 2px accent bar, and its source (file, place) as a small Inter caption. A code excerpt's source is the same caption under the code.
- **Your turn:** the question the learner answers now is set apart by a hairline, under a "YOUR TURN" kicker, in weight 500.
- **Sources:** a footnote at the end of the box, 12.5px Inter, muted, above a hairline.
- **Reply being written:** shows word by word with a soft accent caret; diagrams draw when it is done.
- **Plan path:** the plan drawn as a path to the goal (screen 3). Concepts to learn sit on a 2px vertical line in order; what the learner already knows branches off it on a dotted stub; the goal is the last stop.
- **Menu:** a white card with a hairline border and a 10px radius, at the pointer. Items are 14px with a 15px icon; a destructive item is in `error`.
- **Icons:** Tabler outline icons, 14–18px.
- **Borders:** 0.5px hairlines. No shadows or gradients.

## Screens

### 1. New goal (first probe question, FR-3, FR-4)
A centred title, "What do you want to *master*?" (with *master* in the accent), and a subline: "A topic, a concept, a goal, or your own files." Below sits one large composer. Files attach as chips (file icon, name, ×) using **Add files** or drag and drop. Start is the primary button. Small print: "Files stay on this computer. Drop any PDF, Markdown, transcript or other text file."

### 2. Probe question (FR-5, AC-2)
A centred box (`box` fill, 16px radius), max 480px:
1. Header: the kicker "FINDING WHERE YOU ARE" on the left, `4 of 8` on the right, and a 2px progress bar.
2. The question in Newsreader at 21px.
3. Options A–D as cards, each with a round letter badge. The chosen card gets an ink border and a filled ink badge.
4. **I don't know** as a dashed fifth card with a help icon.
5. A "How sure are you?" slider with four labelled stops: Guessing, Unsure, Fairly sure, Certain. The current level shows only as the darker label under the slider, with no repeat above it.
6. A reasoning box with the placeholder "Why did you pick B? One sentence is enough." and **Next** inside it. Reasoning is required, except when "I don't know" is chosen.

Answered questions stay in the conversation above the open one, so the learner can scroll back: a compact box with "QUESTION 3 OF 10", Right or Not quite, the question, the learner's choice and the right answer, and their confidence and reasoning.

### 3. Plan (FR-7, FR-8)
When the plan is ready it appears in the chat, in a tutor box under a "YOUR PLAN" kicker (v0.3). The heading says `6 concepts to learn, 4 you already know` in Instrument Serif, with the second part muted. A short paragraph says how the path was made, and the rule from `prompts/plan.md` for what counts as known: a right answer, fairly sure or certain, and reasoning that shows why. Then comes the plan path, and **Start learning** below the box. The chat opens at the top of the box.

The plan path, one row per concept, each after the concepts it needs:
- remaining: a hollow ink ring on the line
- current: a thick accent ring and the label "now"
- done: a filled ink dot with a check, muted name; the line after it turns ink
- skipped: a dashed ring, muted, and "skipped"
- already known: a small grey dot off the line on a dotted stub, muted name and "already known"
- the goal: a large ink ring, the "YOUR GOAL" kicker and the goal in Instrument Serif

Under each name is its line from the plan, in muted Inter at 13px. Under that, in italic Newsreader, is what the probe answer on that concept showed, for example "In the probe you were right and certain, and your reasoning showed why." It is left out when no probe question matches the concept.

The **Plan** button slides in a right-hand panel about 340px wide with the same path. It is white, with a hairline left border and a close ×; the chat behind it dims. It has the heading "Your plan" in Instrument Serif and the summary `2 done · 7 to go`. The top-bar hairline shows the same progress at all times.

### 4. Teach chat (FR-9 – FR-12)
A story block, then the question in Newsreader (weight 500). The learner answers in the bubble, and the tutor replies in its box. From v0.5 the story stage loops until the learner's reasoning is right, then the technical lesson opens in the next box by itself ("Writing your lesson…" while it is written). "I don't know" is always in the composer. A quiet **Skip concept** text button sits in the top bar next to Plan.

A visual (a diagram, chart, drawing, web image or formula; DECISION-42c0fca4) sits full-width inside the tutor box on white, with a 12px radius and a hairline border. A web image has a caption with its source link.

### 5. Final project (FR-13)
Each challenge question is a tutor box under a "QUESTION 2 OF 6" kicker: a case study, an "outline how you would approach…" question about the learner's own situation, or the goal itself. The question to answer is set apart under "YOUR TURN". The learner answers in the composer, and feedback comes in the next box.

The goal report is a box under a "GOAL REPORT" kicker, with the verdict ("Goal reached" in `ok`; "Almost there" or "Not yet" in `accent`) in Instrument Serif at 40px. Each concept is marked with a small pill tag: SOLID (`ok`) or SHAKY (`accent`). **New challenge** sits below it.

### 6. CLI connection status (FR-2)
This appears only at the bottom of the sidebar: a dot and the CLI name.
- Connected: an `ok` dot and "Claude Code" (or Codex, or Antigravity).
- Reconnecting: a `warn` dot and "Reconnecting…".
- Failed: an `error` dot and "Claude Code not found · Fix".

Clicking it opens a small card with the CLI name, version, status and a **Try again** button.

### 7. Goal menu (v0.3)
Right-clicking or double-clicking a goal in the sidebar opens a menu at the pointer: **Rename** (pencil icon) and **Delete…** (trash icon, in `error`).
- Rename turns the goal's row into a field with the name selected. Enter or clicking away saves, and Escape cancels. The name is only the label in the window. Every model call still gets the goal as first written, and hovering a renamed goal shows it.
- Delete… turns the menu into a card: "Delete “Goal”?" in Instrument Serif at 19px, then "Its chat, plan and files move to the Trash." If the goal taught ideas no other goal did, a checkbox says "Also remove its 9 ideas from your Second Brain", unticked by default. **Cancel** is secondary, and **Move to Trash** is primary in `error`. On Windows it says Recycle Bin.

### 8. Second Brain (v0.7)
**Second Brain** in the sidebar is one map of every concept the tutor taught, a cloud per goal, and around a goal in focus what it still needs (`docs/SECOND-BRAIN.md`; mockup in `docs/mockups/second-brain-v2.html`). It sits on the app's own `page` with a faint dot grid (`#E9E3D6`, 22px), and its controls float over the map in small cards: `surface`, a `line` border at .5px, 12px corners and a soft shadow.
- **Top left:** the search card, "Find a concept…"; under it the crumbs, "**All goals** · 4 goals, 27 concepts · Download all", or "All goals › **the goal**" when one is in focus; under those the update card when there is one.
- **Goal clouds.** A soft hull around a goal's concepts, filled with its goal colour at 13% and stroked at 30%. Its name sits above it in Instrument Serif, with "6 learned · 5 still needed" under it in Inter at 11px, `muted`. Goals that share concepts or reasoning sit closer; a line runs where one goal's idea leads to another's.
- **Concepts.** A small `ink` dot named under it in Inter 500 at 11px with a `page` halo; a concept two goals taught has a thin ring.
- **Arrows.** A thin `muted` arrow means one idea follows from another.
- **Focus.** Clicking a goal fades the other clouds out and zooms to it. Around it, dashed subject clouds (`#F3EFE6` at 60%, a `#C9C2B3` dashed stroke) hold its needs, each a hollow dashed dot named in `muted`, with the subject above in Inter 600 at 10.5px, uppercase with letter spacing: "MATH · 3 TO LEARN". Dashed arrows run between needs, basics first, and to the goal's concepts that rest on them. Clicking a goal opens no card.
- **Subject card,** on the right (360px): a kicker "MATH · FOR THE GOAL" in `accent`; the subject in Instrument Serif at 28px; "3 concepts this goal rests on that you haven't learned yet, basics first."; then each need, its why and "ready to learn" or what it rests on, with two quiet links, **I know this** and **Not for me**; **Test me** (primary) and **Learn all** (secondary); "Test me asks one question on each, answered in your own words. Each one you pass moves into your goal. Checking uses a little of your Claude Code usage."; and **Not for you** with **Put back**.
- **Test me** in the same card: "TEST ME · 1 OF 2", the concept's name, a thin progress bar, the question in a `box` in Source Serif at 18px, a text area "Answer in your own words", **Next** or **Check my answers**, and **Stop**. Then "Checking your answers…", then "1 of 2 passed" with "✓ Passed" in `ok` or "Not yet" in `muted` for each and one line on why, "Derivative is now in the goal.", **Done** and **Learn the rest**.
- **Note card,** in the same place: a kicker with the goals that taught it and "passed a test" or "you said you knew it"; its name in Instrument Serif and its statement; **In your words** in a `box` in Source Serif, or "You haven't explained this one in your own words yet."; **At first you thought** in italic, only when there was a mistake; **Rests on** and **Leads to**, each name a link; **Go to chat** (primary), **View .md**, a sheet with the note's Markdown and **Copy**, and **.md** to download; "Also learned in" for other lessons. For a deleted goal's idea, **Remove from Second Brain…** asks once more ("Remove the ideas only “Goal” taught from your Second Brain?", **Cancel**, and **Remove** in `error`).
- **Search.** Typing lists, under the box, learned concepts with their goal's dot and name, and needs with a hollow dot and "still needed · Math". Picking one goes to it. With no match: "You haven't learned “x” yet."
- **Update card.** "3 lessons since your last update." and "Updating uses some of your Claude Code usage." (the CLI's name follows Settings), with **Update** (primary) and **Not now**; Not now leaves "3 lessons not added · Update". While updating: `Adding “Concept”… 2 of 3`, then `Working out what your goals need…`. When the needs were never worked out: "Work out what each goal still needs." with **Update**.
- **Hint** at the bottom left: "Click a goal to see what it still needs · drag a concept · hover to trace its links", or with a goal in focus "Dashed clouds hold what this goal still needs · click one to test yourself or learn it". **＋ − Fit** at the bottom right.
- **Motion,** after Obsidian's graph view: the map settles on opening and drifts gently; focus fades the rest and slides the subject clouds out; a passed concept glides from its subject cloud into the goal. Hovering a concept lights up its links and dims the rest; dragging one pulls its neighbours. Escape or a click on empty space steps back. With reduce-motion on, nothing drifts.
- With nothing taught yet: "Nothing here *yet*" and one line on what will appear.

### 9. Settings (v0.5)
**Settings** at the bottom of the sidebar opens a sheet like the plan panel, titled "Settings", with "Used for every question, lesson and challenge." under it. One setting covers every call (DECISION-4ec04257):
- **Provider:** Claude Code, Codex or Antigravity.
- **Model:** a text field, "CLI default" when empty, suggesting the CLI's models: Claude Code's aliases (fable, opus, sonnet, haiku), and the lists `codex` and `agy` give. Any other name can be typed.
- **Thinking:** CLI default, Low, Medium, High, Extra high or Max, with "More thinking gives deeper answers but is slower and uses more of your plan."

**Save** checks the CLI runs (on macOS it finds the CLI's full path through the learner's shell, as the install does), then saves to `app.json`. If it can't, the sheet stays open with the reason.

## Voice

Use sentence case and contractions, put the verb first on buttons, and never write "please" or "successfully". Errors say what happened and what to do next.
