# UI design — Master Anything

Agreed with the owner in the T1B design session on 2026-12-09. Style name: **Editorial**, which means calm, premium and like a well-made book. Restraint carries the design: lots of space, hairline borders, near-monochrome colour and one accent.

## Layout

Sizes were enlarged by the owner on 2026-12-09 after seeing the first build (about 1.2× the T1B mockups).

```
+-------------+-------------------------------------------+
| Master      |  Recursion / 3 of 9               [Plan]  |
|   Anything  |  ─────────── (progress hairline)          |
|             |                                           |
| + New goal  |  chat column (max ~760px, centred)        |
| GOALS       |                                           |
| ● Goal one  |                                           |
| ● Goal two  |                                           |
|             |  [ composer ........ I don't know  (↑) ]  |
| ● Claude    |                                           |
+-------------+-------------------------------------------+
```

- **Left sidebar** (darker): one-line logo, "New goal", then one chat per learning goal, each with its own colour dot. The CLI status sits at the bottom.
- **Main pane** (lighter): one conversation per goal. Probe, plan, teach and final project flow in it, top to bottom.
- **Top bar:** where you are (`Recursion / 3 of 9`) on the left and a **Plan** button on the right. A hairline under it shows plan progress.
- The theme follows the system's light/dark setting. There is no in-app toggle.

## Colour tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `sidebar` | `#EFEAE0` | `#131210` | left sidebar |
| `page` | `#FFFEFB` | `#22211E` | main pane |
| `surface` | `#FFFFFF` | `#2A2925` | composer, cards, options |
| `bubble` | `#F3EFE6` | `#302E29` | learner messages |
| `selected` | `#E3DCCE` | `#24221E` | active goal in sidebar |
| `ink` | `#1C1B19` | `#EDE9E0` | text, primary buttons, done state |
| `ink-2` | `#33302B` | `#D6D1C6` | tutor body text |
| `muted` | `#8A857A` | `#938E84` | metadata, labels |
| `placeholder` | `#A8A397` | `#7E796F` | input placeholders |
| `line` | `#E4DED1` | `#34322D` | hairlines, card borders |
| `line-strong` | `#CFC9BB` | `#403D37` | control borders |
| `accent` | `#A4502E` | `#D98A66` | the single accent (terracotta) |
| `ok` | `#5E7D6A` | `#8FB09B` | CLI connected, success |
| `warn` | `#BA7517` | `#EF9F27` | CLI reconnecting |
| `error` | `#A32D2D` | `#F09595` | CLI failed |

Goal dot colours rotate through muted hues: `#A4502E`, `#5E7D6A`, `#6A6A8E`, `#8A6A3E`, `#7A5C7A`, plus lighter variants in dark mode.

Use the accent sparingly: for "Anything" in the logo, small section kickers ("A STORY", "FINDING WHERE YOU ARE"), the current concept in the plan, and the goal marker. Never for buttons. Primary buttons are ink.

## Type

Bundle all three as free Google fonts with the app, so they work offline.

| Font | Use |
|---|---|
| **Instrument Serif** | logo (27px), screen and story titles (28–46px), option letters, plan heading |
| **Newsreader** | everything the tutor says: stories, explanations, questions (18.5px, line-height 1.6; probe question 21px) |
| **Inter** | learner messages, the interface, labels, buttons (11.5–16px; learner messages 16px) |

The type shows who is speaking: the tutor writes in serif with no bubble, like a book page, and the learner writes in sans inside a soft bubble at the right. Kickers are 10.5px uppercase with `letter-spacing: .1em`, in the accent colour.

## Components

- **Logo:** `Master Anything` on one line in Instrument Serif, with *Anything* in italics and the accent colour.
- **Composer:** a white rounded box (16px radius, hairline border, 15.5px text) containing a placeholder ("Write your reasoning"), an **I don't know** button (bordered, help icon), and a 38px square ink Send button with an up arrow.
- **Buttons:** primary is an ink fill with page-coloured text, 8px radius. Secondary is a hairline border on white. Only one primary per view.
- **Learner bubble:** `bubble` fill, 18px radius with a 5px bottom-right corner, 13px × 18px padding, max 72% width, right-aligned.
- **Story block:** an "A STORY" kicker, a title in Instrument Serif, then the body in Newsreader. No box.
- **Icons:** Tabler outline icons, 14–18px.
- **Borders:** 0.5px hairlines. No shadows or gradients.

## Screens

### 1. New goal (first probe question, FR-3, FR-4)
A centred title, "What do you want to *master*?" (with *master* in the accent), and a subline: "A topic, a concept, a goal, or your own files." Below sits one large composer. Files attach as chips (file icon, name, ×) using **Add files** or drag and drop. Start is the primary button. Small print: "Files stay on this computer. Drop any PDF, Markdown or transcript."

### 2. Probe question (FR-5, AC-2)
A centred column, max 440px:
1. Header: the kicker "FINDING WHERE YOU ARE" on the left, `4 of 8` on the right, and a 2px progress bar.
2. The question in Newsreader at 21px.
3. Options A–D as cards, each with a round letter badge. The chosen card gets an ink border and a filled ink badge.
4. **I don't know** as a dashed fifth card with a help icon.
5. A "How sure are you?" slider with four labelled stops: Guessing, Unsure, Fairly sure, Certain. The current level shows only as the darker label under the slider, with no repeat above it.
6. A reasoning box with the placeholder "Why did you pick B? One sentence is enough." and **Next** inside it. Reasoning is required, except when "I don't know" is chosen.

### 3. Plan (FR-7, FR-8)
The **Plan** button slides in a right-hand panel about 230px wide. It is white, with a hairline left border and a close ×; the chat behind it dims. It contains:
- The heading "Your plan" in Instrument Serif, and the summary `2 done · 7 to go · big picture first`.
- A vertical timeline, big picture first:
  - done: a filled ink dot with a check, muted text
  - current: an accent ring and the label "now"
  - remaining: a hollow dot
  - skipped or already known: a dashed dot, struck-through name and "already known"
  - goal: a small accent square with the goal in serif, at the end
- The top-bar hairline shows the same progress at all times.

### 4. Teach chat (FR-9 – FR-12)
A story block, then the question in Newsreader (weight 500). The learner answers in the bubble, and the tutor replies in serif with no bubble. "I don't know" is always in the composer. A quiet **Skip concept** text button sits in the top bar next to Plan.

How visuals (diagrams, photos, 3D) appear inside tutor messages is deferred to the T4 teaching design session (DECISION-8aa388c2). Until then, a visual sits full-width in the chat column with a 12px radius and a hairline border.

### 5. Final project (FR-13)
The kicker "YOUR GOAL, PUT TO THE TEST", the project title in Instrument Serif, and the brief in Newsreader. The learner submits in the same composer, which has an extra **Attach** button. Feedback appears in a quiet card (slightly darker than the page, hairline border) headed "Feedback on your answer", with the verdict word in `ok` or `accent`.

### 6. CLI connection status (FR-2)
This appears only at the bottom of the sidebar: a dot and the CLI name.
- Connected: an `ok` dot and "Claude Code" (or Codex, or Antigravity).
- Reconnecting: a `warn` dot and "Reconnecting…".
- Failed: an `error` dot and "Claude Code not found · Fix".

Clicking it opens a small card with the CLI name, version, status and a **Try again** button.

## Voice

Use sentence case and contractions, put the verb first on buttons, and never write "please" or "successfully". Errors say what happened and what to do next.
