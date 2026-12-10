# UI design — Master Anything

Agreed with the owner in the T1B design session on 2026-12-09. Style name: **Editorial**, which means calm, premium and like a well-made book. Restraint carries the design: lots of space, hairline borders, near-monochrome colour and one accent.

## Layout

Sizes were enlarged by the owner on 2026-12-09 after seeing the first build (about 1.2× the T1B mockups). v0.2 (2026-12-10) put all generated text in boxes, kept answered probe questions in the conversation and gave teaching more editorial type (DECISION-0240f5b5), added visuals and formulas (DECISION-42c0fca4) and the app icon (DECISION-92cf5c46). v0.3 (2026-12-10, the owner's requests) added the goal menu, the plan as a path shown in the chat, and the knowledge graph. v0.4 (2026-12-10) rebuilt the knowledge graph on learnharness's mechanism and look, used with its authors' permission (DECISION-619e3889). v0.5 added Settings: the CLI, its model and thinking level (DECISION-4ec04257). v0.6 turns the knowledge graph into Second Brain (`docs/SECOND-BRAIN.md`, DECISION-SB-01 to SB-12, SB-P01 to SB-P11).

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
- Light theme only. There is no dark mode and no theme toggle.

## Colour tokens

| Token | Value | Use |
|---|---|---|
| `sidebar` | `#EFEAE0` | left sidebar |
| `page` | `#FFFEFB` | main pane |
| `surface` | `#FFFFFF` | composer, cards, options |
| `bubble` | `#F3EFE6` | learner messages |
| `box` | `#F8F5EE` | tutor messages and probe questions: a shade darker than the page |
| `box-line` | `#EAE4D7` | the box's hairline |
| `selected` | `#E3DCCE` | active goal in sidebar |
| `ink` | `#1C1B19` | text, primary buttons, done state |
| `ink-2` | `#33302B` | tutor body text |
| `muted` | `#8A857A` | metadata, labels |
| `placeholder` | `#A8A397` | input placeholders |
| `line` | `#E4DED1` | hairlines, card borders |
| `line-strong` | `#DDD7CA` | control borders |
| `accent` | `#A4502E` | the single accent (terracotta) |
| `ok` | `#5E7D6A` | CLI connected, success |
| `warn` | `#BA7517` | CLI reconnecting |
| `error` | `#A32D2D` | CLI failed |
| `night` | `#141414` | Second Brain canvas (after learnharness) |
| `night-card` | `#1C1C1C` | cards floating over the map |
| `night-ink` | `#E6E6E6` | ideas, and text on the map |
| `night-muted` | `#8D8D8D` | reasons (lines), and quiet text on the map |
| `night-line` | `#434343` | borders of the map's cards |
| `night-ghost` | `#6E6E6E` | ghost dots (dashed rings) and dashed links between blobs (v0.6) |

Blob strength (v0.6) is the opacity of a blob's cloud: 8% when its direction needs it and none of what it needs is known, rising evenly to 32% when all of it is. A blob no direction needs sits at 16%. Blobs take their colour from the goal dot hues, brightened, in the order they appear.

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
- **App icon and mark** (DECISION-92cf5c46): five plan dots joined into an M, three done in ink, the current one ringed in the accent and the goal still open, on the page cream. Source: `build/icon.svg`.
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

### 8. Second Brain (v0.6, after learnharness)
**Second Brain** in the sidebar is one map of every idea the tutor taught, across all goals, grouped by subject and by the directions the learner is heading in (`docs/SECOND-BRAIN.md`). It keeps learnharness's dark `night` canvas filling the pane, with the controls floating over it in small cards (`night-card` at 85%, a `night-line` border, 12px corners, a soft shadow and a blur behind). The rest of the window keeps its light theme.
- At the top: "Second Brain" on the left; on the right the search card, "Do I know…?", and a card saying `33 ideas · 2 directions`.
- **Update card.** When lessons were taught since the last update, a card under the top cards says "3 new lessons since your last update." and "Updating uses some of your Claude Code usage." (the CLI's name follows Settings), with **Update** (primary) and **Not now**. Not now leaves a quiet line, "3 lessons not added · Update". While updating, a line says `Adding “Concept”… 2 of 3`, then `Checking your directions…`, and the map stays usable. After an update, a new direction gets one line: "New direction: Car engines."
- **Blobs.** Each blob is a soft blurred cloud for one subject. Its name sits at its centre in Inter 500, in a light shade of its colour, and fades out as idea names fade in. Its opacity shows its strength (see Colour tokens), with a small label under the name: `6 of 9 needed`. Blobs replace v0.4's one cloud per goal.
- **Directions.** Each direction's name sits above its group of blobs in Inter 600 at 11px, uppercase with letter spacing, in `night-muted`. Unrelated directions share no links, so they drift apart. Clicking a direction's name fades every blob outside it and shows each blob's strength for that direction. Clicking it again, or the empty canvas, shows everything.
- **Dots.** Every idea is the same small `night-ink` dot, and an idea taught by two or more goals has a thin ring. A ghost dot is a hollow dashed ring in `night-ghost`: a topic a direction needs that the learner hasn't learned.
- **Lines.** An arrow in `night-muted` means an idea follows from another. Ideas that only give a conclusion together meet at a small junction dot, with one arrow on to the conclusion. Related blobs are joined centre to centre: dashed in `night-ghost` until a chain of reasoning joins ideas in both, then solid in `night-muted`. Linked blobs pull together (d3-force springs).
- **Motion.** On opening, the map settles into place over about a second. After an update, new ideas fade in at their blob and settle. Hovering an idea gives it a soft white glow, lights up its neighbours and dims the rest. Motion stops once the map settles; with the system's reduce-motion setting on, nothing moves.
- Idea names are small Inter 500 with a `night` halo and fade in as you zoom (from 7 to 9px on screen). The wheel or the buttons at the bottom right zoom from the fit to eight times it; dragging pans once zoomed, and **Fit the map** goes back.
- **Note card.** Clicking an idea fades everything it doesn't touch and opens its note at the bottom left:
  - a kicker with its blob and the goals that taught it, then its name in Inter 500 at 17px and its statement;
  - **In your words**, or "You haven't explained this one in your own words yet.";
  - **At first you thought**, only when there was a mistake;
  - "Follows from A and B; or from C." and "Leads to X, Y.", each name a link that picks that idea;
  - **Where I learned it**, one link per lesson ("RAG · concept 1") that opens that chat at the lesson;
  - **View .md**, a sheet with the note's Markdown and **Copy**, and **Download .md**.

  For a deleted goal's idea the card offers **Remove from Second Brain…**, which asks once more ("Remove the 9 ideas only “Goal” taught from your Second Brain?", **Cancel**, and **Remove** in `error`).
- **Blob card.** Clicking a blob opens its card in the same place: its name; one line per direction ("For AI: 6 of 9 needed"); its ideas, each with Where I learned it; **Still needed**, basics first, each with why; **Learn next**, up to 3 per direction, each with "Coming up in RAG" and **Open goal**, or **Start learning this**, which opens New goal with the topic filled in; and the blobs it rests on and is needed by.
- **Search.** Typing in Do I know…? keeps only the ideas whose name or statement holds the words, with the reasons between them, and the count card says how many. Under the box: "Press Enter to ask. Uses a little of your usage." Enter opens an answer card under the search: **Yes**, **Partly** or **Not yet** in Inter 500, one line on why, the ideas that answer it as links, and Where I learned it, Coming up in or Start learning this.
- A legend card at the top right, below the top cards, lists the directions and their blobs with counts and explains the marks: follows from, reasons together, taught by 2+ goals, ghost dot, and linked and not-yet-linked blobs. **Download all** sits at its foot.
- With nothing taught yet: "Nothing here *yet*" on the dark canvas and one line on what will appear.

### 9. Settings (v0.5)
**Settings** at the bottom of the sidebar opens a sheet like the plan panel, titled "Settings", with "Used for every question, lesson and challenge." under it. One setting covers every call (DECISION-4ec04257):
- **Provider:** Claude Code, Codex or Antigravity.
- **Model:** a text field, "CLI default" when empty, suggesting the CLI's models: Claude Code's aliases (fable, opus, sonnet, haiku), and the lists `codex` and `agy` give. Any other name can be typed.
- **Thinking:** CLI default, Low, Medium, High, Extra high or Max, with "More thinking gives deeper answers but is slower and uses more of your plan."

**Save** checks the CLI runs (on macOS it finds the CLI's full path through the learner's shell, as the install does), then saves to `app.json`. If it can't, the sheet stays open with the reason.

## Voice

Use sentence case and contractions, put the verb first on buttons, and never write "please" or "successfully". Errors say what happened and what to do next.
