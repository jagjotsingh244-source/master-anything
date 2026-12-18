# UI design — Orbit

Agreed with the owner in the T1B design session on 2026-12-09. Style name: **Editorial**, which means calm, premium and like a well-made book. Restraint carries the design: lots of space, hairline borders, near-monochrome colour and one accent.

## Layout

Sizes were enlarged by the owner on 2026-12-09 after seeing the first build (about 1.2× the T1B mockups). v0.2 (2026-12-10) put all generated text in boxes, kept answered probe questions in the conversation and gave teaching more editorial type (DECISION-0240f5b5), added visuals and formulas (DECISION-42c0fca4) and the app icon (DECISION-92cf5c46). v0.3 (2026-12-10, the owner's requests) added the goal menu, the plan as a path shown in the chat, and the knowledge graph. v0.4 (2026-12-10) rebuilt the knowledge graph around Extract, Match and Merge. v0.5 added Settings: the CLI, its model and thinking level (DECISION-4ec04257). v0.6 turns the knowledge graph into Atlas (`docs/ATLAS.md`, DECISION-SB-01 to SB-12, SB-P01 to SB-P11). v0.7 (2026-12-11) rebuilds Atlas by goal, on the app's own light page (DECISION-a3211892).

```
+-------------+-------------------------------------------+
| Orbit       |  Recursion / 3 of 9               [Plan]  |
|  Your lear… |  ─────────── (progress hairline)          |
|             |                                           |
| + New goal  |  chat column (max ~680px, centred)        |
| ∴ Second    |                                           |
|   Brain     |                                           |
| GOALS       |                                           |
| ● Goal one  |                                           |
| ● Goal two  |                                           |
|             |  [ composer ........ I don't know  (↑) ]  |
| ⚙ Settings  |                                           |
+-------------+-------------------------------------------+
```

- **Left sidebar** (darker; layout D, owner 2026-12-14, from the unslop and ui-ux-pro-max rules): the logo with "Your learning agent" under it; an off-white "New goal" button with its shortcut (⌘N, Ctrl N off the Mac); "Atlas" with its idea count; then the goals in two groups, **Learning** and **Goal reached** (a report said Goal reached), each group with its count. Every row is 36px with 2px between. A goal's icon is its orbit: the goal colour as a dot in the middle, the share of its plan learned as an arc around it (accent on the open goal, full and dimmed once reached); on the right, the concept being taught ("8/15"), "Plan" or "TeachBack". Right-click or double-click a goal for its menu (screen 7). At the bottom, a strip with a green dot, the CLI and model ("Claude Code · Opus") and a gear opens Settings (screen 9).
- **Main pane** (lighter): one conversation per goal, which scrolls on its own while the top bar and composer stay put. Probe, plan, teach and TeachBack flow in it, top to bottom.
- **Top bar:** where you are (`Recursion / 3 of 9`) on the left and a **Plan** button on the right. A hairline under it shows plan progress.
- **Silver Hound** (owner, 2026-12-13, after HorizonX's Silver Hound texture and Lumen dashboard, licensed by the owner). One WebGL layer behind everything (`src/renderer/src/field.tsx`) draws the window as the texture is made: soft-focus tones first (silver, lighter in the middle and darker in the corners; the dark side, whose edge is an uneven soft curve; black birds), then film grain over all of it, strongest in the mid-greys and gone in white and black. The birds move like Lumen's moths: they drift and gather, one darts off now and then, they scatter from the pointer, steer round text that sits straight on the silver and fade if they can't. The dark and the silver meet in a wide soft blend with smoky wisps reaching into the silver. Every block of text sits on liquid glass (`--glass` tokens: a light tint, little blur, bright rims), so birds pass behind it as soft shapes; they steer round the tutor's boxes and question cards and fade if they can't (owner, 2026-12-14), so nothing crosses the text being read. Atlas turns the window over: a soft black wave sweeps in from the left through the grain, the sidebar becomes silver with dark text, the map is black, and there are no birds. It turns back the same way. Everything holds still with reduced motion.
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
The night tokens (v0.4–v0.6) went in v0.7: Atlas now uses the app's own light tokens.

Goal dot colours rotate through muted hues: `#A4502E`, `#5E7D6A`, `#6A6A8E`, `#8A6A3E`, `#7A5C7A`.

Use the accent sparingly: for small section kickers ("Concept 2 of 9", "Finding where you are", "Your turn"), the story's drop cap, the bar beside a pull-quote, list markers, the current concept in the plan, and the goal marker. Never for buttons. Primary buttons are ink.

Diagrams and charts use the same palette: nodes in `bubble` with a hairline border, and chart series in the goal dot colours.

## Type

Bundle all three as free Google fonts with the app, so they work offline.

| Font | Use |
|---|---|
| **Instrument Serif** | logo (27px), screen and story titles (28–46px), option letters, plan heading |
| **Newsreader** | everything the tutor says: stories, explanations, questions (18.5px, line-height 1.6; probe question 21px) |
| **Inter** | learner messages, the interface, labels, buttons (11.5–16px; learner messages 16px) |

The type shows who is speaking: the tutor writes in serif inside a rounded box a shade darker than the page, and the learner writes in sans inside a soft bubble at the right. Kickers are 12.5px, weight 500, in sentence case with no extra tracking, in the accent colour (owner, 2026-12-13: all-caps tracked labels read as a template).

Teaching type, like a good magazine page: the story opens with a drop cap (Instrument Serif, accent, about three lines tall); headings and short bold lead lines are in Instrument Serif at 24px; numbered lists use small accent rings; tables are white with hairline rows in Inter; code is in a white box. Formulas (KaTeX) sit in a white box when on their own line.

## Components

- **Logo** (owner, 2026-12-14, renamed from Master Anything): `Orbit` in Instrument Serif at 27px, with "Your learning agent" under it in 12px `side-label`, after a small mark (below).
- **App icon and mark** (DECISION-moon-logo, owner 2026-12-12, replacing DECISION-92cf5c46's plan-dot M): a cratered moon lit from the upper left, inside a drop of liquid glass with a warm accent caustic, on a black rounded tile. Sources: `build/icon.svg` and `build/icon-small.svg` (64px and below), made by `docs/brand/moon.mjs`; the sidebar uses the small tile (`src/renderer/src/logo.svg`).
- **Tutor box:** every tutor message and every probe question sits in a `box` fill with a `box-line` hairline and a 16px radius, 18px × 24px padding.
- **Composer:** a white rounded box (16px radius, hairline border, 15.5px text) containing a placeholder ("Write your reasoning"), an **I don't know** button (bordered, help icon), and a 38px square ink Send button with an up arrow.
- **Buttons:** primary is an ink fill with page-coloured text, 8px radius. Secondary is a hairline border on white. Only one primary per view.
- **Learner bubble:** `bubble` fill, 18px radius with a 5px bottom-right corner, 13px × 18px padding, max 72% width, right-aligned.
- **Story block:** a "Concept 2 of 9" kicker and the concept name in Instrument Serif above the box, then the story in the box with a drop cap.
- **Pull-quote:** a line quoted from the learner's files: italic Newsreader at 21px with a 2px accent bar, and its source (file, place) as a small Inter caption. A code excerpt's source is the same caption under the code.
- **Your turn:** the question the learner answers now is set apart by a hairline, under a "Your turn" kicker, in weight 500.
- **Sources:** a footnote at the end of the box, 12.5px Inter, muted, above a hairline.
- **Reply being written:** shows word by word with a soft accent caret; each new word arrives as film grain out of focus and settles sharp in under a second (owner, 2026-12-14, after a scattered-points reference video; off with reduced motion). Diagrams draw when it is done.
- **How sure?** sits over the composer in lessons and in TeachBack (owner, 2026-12-14): Guessing, Unsure, Fairly sure, Certain, none chosen until the learner picks one. The choice shows under the learner's answer.
- **Top bar while learning** (owner, 2026-12-13): a step rail. The goal's name in ink, then the concept learned last (a green check), the one now (a small glass chip with an `accent` dot and its name, the only step named; the others show their name on hover, owner 2026-12-14), the next two (hollow dots) and "+5" for the rest. Earlier steps scroll the chat to their lesson; later ones and "+5" open the plan. Under it, the progress line becomes one 3px segment per concept: ink for done, `accent` for now, `track` for skipped and to come.
- **Skip concept waits six seconds with Undo** (owner, 2026-12-13): a dark toast above the composer, "Skipping “Logistic regression”" with **Undo** and a thin line that runs out. The composer hides meanwhile; when the line runs out the concept is ticked as skipped. Delete goal already asks first and moves the goal to the Trash.
- **Plan tree** (owner, 2026-12-13): the plan drawn as a graph tree, top to bottom (screen 3). The goal sits at the top; each concept sits one row below the lowest concept it builds on (`(builds on: …)` in `plan.md`), placed near the middle of those, with a soft curve from each, so a concept like Model evaluation hangs below Linear regression, Logistic regression and k-means clustering together. Each concept is a small glass card with its teaching number, its name (up to two lines) and one line of why; done shows a filled check, now an `accent` ring and NOW, known and skipped a dashed card. Branches already walked are darker. A plan made before "builds on" is one chain in its order. The **Plan** button opens the same tree in a glass sheet in the middle of the window (Escape or a click outside closes it). The tree never grows wider than its room: a row holds as many cards as fit at about 150px or more, and a level with more wraps onto the next row, so a big plan grows taller instead.
- **Menu:** a white card with a hairline border and a 10px radius, at the pointer. Items are 14px with a 15px icon; a destructive item is in `error`.
- **Icons:** Tabler outline icons, 14–18px.
- **Borders:** 0.5px hairlines. No shadows or gradients.

## Screens

### 1. New goal (first probe question, FR-3, FR-4)
A centred title, "What do you want to *master*?" (with *master* in the accent), and a subline: "A topic, a concept, a goal, or your own files." Below sits one large composer. Files attach as chips (file icon, name, ×) using **Add files** or drag and drop. Start is the primary button. Small print: "Files stay on this computer. Drop any PDF, photo of your notes, Markdown, transcript or other text file."

From v0.10 the goal's opening message, under its file chips, says in a muted line "Looking at 6 pages with pictures or handwriting…" while pages are being looked at, and in the accent says why, if looking stopped (for example with Antigravity, which can't take pictures). There is no question before looking: adding the files is the learner's permission (owner, 2026-12-15).

### 2. Probe question (FR-5, AC-2)
A centred box (`box` fill, 16px radius), max 480px:
1. Header: the kicker "Finding where you are" on the left, `4 of 8` on the right, and a 2px progress bar.
2. The question in Newsreader at 21px.
3. Options A–D as cards, each with a round letter badge. The chosen card gets an ink border and a filled ink badge.
4. **I don't know** as a dashed fifth card with a help icon.
5. "How sure are you?" with four buttons in a row: Guessing, Unsure, Fairly sure, Certain (owner, 2026-12-14). One is chosen at a time, filled in ink; Unsure is chosen to begin with. Arrow keys move the choice. The page's own progress bar is hidden while these questions are asked, so the card's bar is the only one.
6. A reasoning box with the placeholder "Why did you pick B? One sentence is enough.", and **Next** below it on the right. Reasoning is required, except when "I don't know" is chosen.
7. Choosing **I don't know** folds 5 and 6 away (v0.10.1, owner 2026-12-17): they shrink to nothing and fade over about 0.35s, leaving only **Next**. Choosing an option again unfolds them.
8. After **Next**, the card marks the right option and says "Right." or "Not quite. The answer is C.", with "Next question…" in muted text under it. About 1.4s later (2.4s after a wrong answer, so the right one can be read) the next question opens by itself; there is no Continue button.

Answered questions stay in the conversation above the open one, so the learner can scroll back: a compact box with "QUESTION 3 OF 10", Right or Not quite, the question, the learner's choice and the right answer, and their confidence and reasoning.

### 3. Plan (FR-7, FR-8)
When the plan is ready it appears in the chat, in a tutor box under a "Your plan" kicker (v0.3). The heading says `6 concepts to learn, 4 left out because you know them` in Instrument Serif, with the second part muted. A short paragraph says how the path was made, and the rule from `prompts/plan.md` for what is left out: a right answer, fairly sure or certain, and reasoning that shows why; anything else stays, even a right answer the learner was unsure of or reasoning that missed a step. Then comes a line with the "Depth" kicker and the plan's depth (v0.10), the plan path, then (v0.10.1, owner 2026-12-17) a **Left out** list (each concept in semibold, then what the learner showed) and a **Why this plan** list, one line per decision from the plan's `## Why`, and **Start learning** below the box. Known concepts are no longer drawn on the path; a plan made before 0.10.1 still shows them as known. The chat opens at the top of the box.

**Review, before learning (v0.10, owner 2026-12-15).** Until **Start learning**, the box ends with "Do you want to change or remove anything before you start? Type what to change below." (owner: the learner just types it, no buttons on the cards). The composer stays open under the box, with the placeholder "Change anything? “Go deeper on the maths”, “Add Helm charts”…" and no "I don't know". A typed change shows as the learner's bubble, "Changing your plan…" while it is rewritten, then the box shows the new plan at the newest message.

The plan path, one row per concept, each after the concepts it needs:
- remaining: a hollow ink ring on the line
- current: a thick accent ring and the label "now"
- done: a filled ink dot with a check, muted name; the line after it turns ink
- skipped: a dashed ring, muted, and "skipped"
- already known: a small grey dot off the line on a dotted stub, muted name and "already known"
- the goal: a large ink ring, the "Your goal" kicker and the goal in Instrument Serif

Under each name is its line from the plan, in muted Inter at 13px. Under that, in italic Newsreader, is what the probe answer on that concept showed, for example "In the probe you were right and certain, and your reasoning showed why." It is left out when no probe question matches the concept.

The **Plan** button slides in a right-hand panel about 340px wide with the same path. It is white, with a hairline left border and a close ×; the chat behind it dims. It has the heading "Your plan" in Instrument Serif and the summary `2 done · 7 to go`. The top-bar hairline shows the same progress at all times.

### 4. Teach chat (FR-9 – FR-12)
A story block, then the question in Newsreader (weight 500). The learner answers in the bubble, and the tutor replies in its box. From v0.5 the story stage loops until the learner's reasoning is right, then the technical lesson opens in the next box by itself ("Writing your lesson…" while it is written). "I don't know" is always in the composer. A quiet **Skip concept** text button sits in the top bar next to Plan.

**Waiting** (v0.10.1, owner 2026-12-17): wherever a reply is awaited, the italic line ("Writing your lesson…") has three small accent dots pulsing before it. Under it, in muted Inter at 12.5px, what the model is doing now when the CLI says (Claude Code: "Thinking it through", "Searching the web", "Reading a page from the web", "Writing") and, from 3 seconds, the seconds passed: "Searching the web · 14s". After 25 seconds a second line says "Still working. A full lesson or plan can take a minute or two, more with a high thinking level." The words appear as soon as the reply starts streaming.

A visual (a diagram, chart, drawing, web image or formula; DECISION-42c0fca4) sits full-width inside the tutor box on white, with a 12px radius and a hairline border. A web image has a caption with its source link. One of the learner's own diagrams (v0.10) looks the same, captioned "Your diagram: <name> · <file>, page <n>".

**Parts (v0.10).** A concept has one story, under its usual heading. When its technical lesson is in parts, each part's lesson gets a heading too: the kicker "Concept 8 of 15 · part 2 of 3", the concept name in Instrument Serif, and a row of chips, one per part. Chips are pills (12.5px Inter, 99px radius, glass fill): parts done have a green check, the part now is filled ink with page-coloured text, parts to come are muted. In the top bar the current step reads "Attention: how… · part 2 of 3", the name truncating and the part kept whole in muted text. A one-part concept shows neither.

**Side questions (FR-13c, owner 2026-12-18).** Under each tutor box in the plan and the lessons, centred, a small secondary button: a speech-bubble question icon and "Ask about this" (12.5px Inter, 9px radius, muted; ink when hovered or when its window is open). It opens a floating side window on the right (380px wide, up to 640px tall, 14px radius, a lifted shadow) that can be dragged by its header. The header reads **Side question** with "Doesn't count in your lesson" in muted text and a close button with a 34px target and a 20px ×. Under it, the message quoted in Newsreader with an accent bar ("About: "…""), then the side chat: the learner's questions in grey bubbles on the right, the answers in Newsreader, streaming as they are written. A muted line "Answers here don't change your plan, notes or progress." sits above a small composer ("Ask anything about this message"). Escape closes it. Not shown in the probe or TeachBack.

### 5. TeachBack (FR-13)
TeachBack replaced the final project (owner, 2026-12-18). Mockups were agreed before it was built.

**Start.** Once the rounds are planned, the chat ends in a centred start page, not a chat box: the kicker "TeachBack" in accent, "Now you're the teacher." in Instrument Serif at 44px, one line in Newsreader ("You'll explain what you learned to a curious beginner, one real situation at a time."), then the rounds as numbered circles joined by hairlines, round 1 ringed in accent and the rest dashed. Past six rounds the circles shrink and lose their labels. Nothing about the rounds' content shows: no situations, no concept names, so the start never gives away which concepts come where (owner). Three small glass cards say how it works (Explain it your way; Stuck? Hints first; Every idea counts), and **Start round 1** sits under them. The composer is hidden until the round starts.

**A round.** Each round's first message has a header over it: a row of short bars, one per round (done in ink, now in accent, to come in the hairline colour) and "Round 2 of 5" in muted Inter. Over round 1 the beginner is introduced in a glass card: a 42px ink circle with their initial in Instrument Serif, their name in 14.5px semibold Inter, and one line on who they are. The beginner's messages are ordinary tutor boxes. A hint carries a small accent pill over its text, "HINT 1", "HINT 2", with no limit. The top bar reads "TeachBack, round 2 of 5". The composer's placeholder is "Explain it to Sam"; **How sure?** sits over it as in lessons. While a hint is open, **Skip it** takes the place of **I don't know**.

The goal report is a box under a "Goal report" kicker, with the verdict ("Goal reached" in `ok`; "Almost there" or "Not yet" in `accent`) in Instrument Serif at 40px. There is no solid or shaky: each concept says whether it was explained, and with how many hints, or skipped. **New TeachBack** sits below it. Reports from the old final challenge keep their SOLID and SHAKY tags.

**New version (owner, 2026-12-18).** When a newer release is out, a small sheet sits over the whole window on a blurred backdrop: the kicker "New version" in accent, "Orbit 0.12.0 is here" in Instrument Serif at 30px, the release's headline in Newsreader, and a muted line ("Your goals and Atlas stay as they are. Orbit restarts when the update is in."). **Cancel** (secondary) and **Update** (primary) sit bottom right. After Update, the buttons give way to a thin accent progress bar with "Downloading… 45%", then "Restarting into the new version…". An error shows in the sheet with the buttons back.

### 6. CLI connection status (FR-2)
This appears only at the bottom of the sidebar: a dot and the CLI name.
- Connected: an `ok` dot and "Claude Code" (or Codex, or Antigravity).
- Reconnecting: a `warn` dot and "Reconnecting…".
- Failed: an `error` dot and "Claude Code not found · Fix".

Clicking it opens a small card with the CLI name, version, status and a **Try again** button.

### 7. Goal menu (v0.3)
Right-clicking or double-clicking a goal in the sidebar opens a menu at the pointer: **Rename** (pencil icon) and **Delete…** (trash icon, in `error`).
- Rename turns the goal's row into a field with the name selected. Enter or clicking away saves, and Escape cancels. The name is only the label in the window. Every model call still gets the goal as first written, and hovering a renamed goal shows it.
- Delete… turns the menu into a card: "Delete “Goal”?" in Instrument Serif at 19px, then "Its chat, plan and files move to the Trash." If the goal taught ideas no other goal did, it goes on ", and its 9 ideas leave your Atlas. Ideas another goal also taught stay." There is no checkbox: deleting a goal always takes its ideas out of Atlas (v0.10.1, owner 2026-12-17). **Cancel** is secondary, and **Move to Trash** is primary in `error`. On Windows it says Recycle Bin.

### 8. Atlas (v0.8, owner 2026-12-13)
**Atlas** in the sidebar turns the window over (see Silver Hound) onto black space, drawn as particles on one canvas (`src/renderer/src/cosmos.ts`, after the owner's two reference videos: a particle galaxy and a sphere of points). Controls float over it on dark glass: the search card, "Find a concept…", top left; under it the crumbs, "**All goals** · 4 goals, 30 concepts · Download all"; then the update card when there is one, and "Learn once, helps more than one goal".
- **Galaxies are goals.** Each is a tilted ring of a few thousand blue-white points, touched with the goal's colour, with a fainter inner ring and loose stars; it turns slowly, larger the more it taught. They drift about the whole window, keeping their room. Under each, its name in Instrument Serif at 21px and "10 learned · 4 next" in Inter at 11px, `muted`.
- **Click a galaxy:** the others drift outward and fade, it settles in the middle at half size, and its subjects come out of it as **planets**: spheres of points, one in ten larger, that turn and breathe, sized by how many concepts you know in them. They orbit on flattened circles, the subject with most of the goal's lessons nearest, each named under it ("Machine learning", "9 known · 1 next"). The goal's note sits top left: its name, counts, **Learn next**, **Go to chat**, and any concept not sorted into a subject yet. Hovering a planet holds the orbits still.
- **Click a planet:** every other body fades, it glides left and grows to about a third of the window, its next concepts glow round it as warm moons with their names (a thin ring when a next concept helps more than one goal), and its card slides in from the right: "Machine learning · for Neural networks", the subject in Instrument Serif at 28px, **Next** with **I know this** and **Remove from this goal**, **Test next** and **Learn next**, then **Known**. A known concept opens its **note card** in the same place (In your words, At first you thought, Rests on, Leads to, **Go to chat**, **View .md**, **.md**).
- **Test next** in the same card: "Test next · 1 of 2", the concept's name, a thin progress bar, the question in a `box`, a text area "Answer in your own words", **Next** or **Check my answers**, and **Stop**; then "1 of 2 passed" with "✓ Passed" or "Not yet" and why, **Done** and **Learn the rest**.
- **Motion.** Every body eases toward where it should be, so opening and closing play the same motion forwards and back; cards slide in from the right and out again. Escape or a click on empty space steps back: note → planet → the goal's orbits → every goal. With reduce-motion on, nothing drifts and every change is immediate.
- **The goal card leads with the next step** (owner, 2026-12-13): the goal's name, "Next up", the next concept in Instrument Serif at 24px (it opens its planet) and why, **Learn it** and **Go to chat**, then one quiet line of counts under a hairline: "10 learned · 3 subjects · 3 more next · 1 coming up". Under each planet, "N next" is set in a warm `#E39B7A`, at 12.5px.
- **Sky / List** (owner, 2026-12-13): a two-way switch beside the search. List shows the same things as rows you can scan and reach with Tab: with no goal open, a column per goal listing its subjects with their counts; with a goal open, a column per subject with a bar of known against to go, next and coming-up concepts first (warm dot), then what you learned (green check). Rows open the same cards as the sky.
- **Stars** (owner, 2026-12-13): behind the galaxies, a few hundred small stars that twinkle slowly, a few a little larger; about every 3 to 8 seconds a falling star crosses the upper sky, a bright head with a soft glow and a fading trail, gone in under a second. With reduce-motion on, the stars hold still and none fall.
- **Search.** Typing lists learned concepts with their goal's dot, and next concepts with a hollow dot and "next · Goal". With no match: "You haven't learned “x” yet."
- **Hint** at the bottom left: "Each galaxy is a goal · click one to see its subjects", then "Planets are this goal’s subjects, sized by what you know · click one to open it", then "The glowing points are next: one step past this goal · Escape to go back".
- With nothing taught yet: "Nothing here *yet*" and one line on what will appear.

### 9. Settings (v0.5)
**Settings** at the bottom of the sidebar opens a sheet like the plan panel, titled "Settings", with "Used for every question, lesson and TeachBack." under it. One setting covers every call (DECISION-4ec04257):
- **Provider:** Claude Code, Codex or Antigravity.
- **Model:** a dropdown (v0.10.1, owner 2026-12-17): "CLI default", then the CLI's models (Claude Code's aliases, shown as "Opus (latest)" and so on, and the lists `codex` and `agy` give), then "Other…", which opens a Model name field for any other name. Changing the provider resets it to CLI default.
- **Thinking** hint (v0.10.1): "Medium suits most learning. High and Max think longer on every question and lesson, so they are slower and use much more of your plan."
- **Light jobs** (v0.10.1): a dropdown, "Sonnet (recommended)" first with Claude Code (or "Same as the model above" with the others), then "Same as the model above" and the CLI's other models. Under it: "Reading pictures and handwriting, outlining each concept and building your plan. A lighter model does these well for much less of your plan, thinking at most Medium." 
- **Thinking:** CLI default, Low, Medium, High, Extra high or Max, with "More thinking gives deeper answers but is slower and uses more of your plan."

**Version** (v0.11.1): under Save, centred in muted Inter at 12.5px, "Orbit 0.11.1", the version of the app that is running, so a learner can see whether an update has landed.

**Save** checks the CLI runs (on macOS it finds the CLI's full path through the learner's shell, as the install does), then saves to `app.json`. If it can't, the sheet stays open with the reason.

## Voice

Use sentence case and contractions, put the verb first on buttons, and never write "please" or "successfully". Errors say what happened and what to do next.
