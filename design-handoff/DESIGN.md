# Orbit: design spec for a redesign

This describes every screen of the app, what each one must contain and how it behaves today, so a new visual design can cover all of it. The functionality is fixed. The look (colour, type, layout, motion, texture, illustration) is open.

## The product

A desktop app (macOS and Windows) that teaches you any topic properly. It runs on the coding agent you already have (Claude Code, Codex or Antigravity), so there's no account or server. For each learning goal it:

1. **Probes** what you already know with a few multiple-choice questions, each with a confidence level and a reason.
2. **Plans** a path from where you are to your goal.
3. **Teaches** one concept at a time: first an everyday story that checks your logic, then the technical lesson, built on your reasoning and your own files.
4. **Challenges** you at the end with real situations, and reports whether you reached your goal.

Everything you learn goes into **Second Brain**, a map of what you know across all your goals and where each goal can go next.

**Who uses it:** curious, serious learners, often developers or students, who want to understand something deeply, not skim it. They spend long stretches reading and writing in it, so it must be calm and comfortable to read for an hour.

**Feel the owner wants:** minimalist, premium, unique and creative. Not a generic SaaS dashboard or chat app.

## Window and layout

- A desktop window: default 1100 × 720, minimum 720 × 480. Design at 1440 × 900 and check at 1100 × 720.
- The title bar is hidden. The macOS window buttons sit over the top-left corner (about 18px in), so keep that area clear. The top 34px is a drag strip.
- **Sidebar** on the left (about 232px): logo, **New goal**, **Second Brain**, a "GOALS" list (one row per goal, each with its own colour), and **Settings** at the bottom.
- **Main pane:** one conversation per goal. It scrolls on its own while a top bar and the composer stay fixed. The reading column is about 760px wide and centred.
- **Top bar** in a goal: where you are (`Recursion / 3 of 9`), plus **Skip concept** (teaching only) and **Plan** buttons on the right. A thin line under it shows plan progress.

## Who is speaking

This is the most important rule in the current design, and it should survive in some form:
- **The tutor** writes long, reading-quality text: stories, lessons, feedback. Today that's a serif in a softly tinted rounded box.
- **The learner** writes short replies. Today that's a sans-serif bubble on the right.
- **The interface** (labels, buttons, metadata) is quiet and small.

## Screens and states

Copy in quotes is the app's real text. Keep it, or propose better wording.

### 1. New goal
- Title: "What do you want to *master*?" Subline: "A topic, a concept, a goal, or your own files."
- One large input, placeholder "Understand recursion well enough to solve tree problems".
- **Add files** (secondary) and **Start** (primary). Files attach as chips (icon, name, ×), also by drag and drop.
- Small print: "Files stay on this computer. Drop any PDF, Markdown, transcript or other text file."

### 2. Clarifying question
The tutor's first message is one short question (for example "Is this for fixing the bot in your team thread, or out of interest?"). The learner answers in the composer. While a reply is being written it appears word by word, with a caret.

### 3. Probe question (5 to 15 per goal)
- Header: "FINDING WHERE YOU ARE", "4 of 8" and a progress bar.
- The question (a short real situation).
- Four options, A to D, as selectable cards with letter badges.
- **I don't know** as a fifth, visually different option.
- "How sure are you?" with four stops: Guessing, Unsure, Fairly sure, Certain.
- A reason field, "Why did you pick B? One sentence is enough.", with **Next**. A reason is required unless "I don't know" is chosen.
- **Answered questions stay in the conversation** as compact records: "QUESTION 3 OF 10", Right or Not quite, the question, the learner's choice and the right answer, their confidence and their reason.

### 4. The plan
- It arrives in the chat under "YOUR PLAN": "6 concepts to learn, 4 you already know", plus one short paragraph on how it was made.
- **The plan path:** concepts in order on a line leading to the goal. Each row has the concept's name and one line on how it serves the goal, and in italics what the probe showed ("In the probe you were right and certain, and your reasoning showed why."). The states:
  - to learn
  - **now** (current)
  - done
  - skipped
  - already known (these branch off the path)
  - the goal itself, as the last stop
- **Start learning** (primary).
- The **Plan** button opens the same path in a side panel (about 340px) titled "Your plan", with "2 done · 7 to go".

### 5. Teaching: story stage
- "CONCEPT 2 OF 9" and the concept's name above an everyday story of about 100 words, with no jargon.
- The story ends with a question: "What do you think will happen? If you were Priya, which would you choose, and why?"
- The learner answers. The tutor replies, confirming the reasoning or fixing it and asking again. This can loop several times.
- The composer always has **I don't know**. **Skip concept** is in the top bar.

### 6. Teaching: technical lesson
It opens by itself in the next tutor message ("Writing your lesson…" while it's written). A lesson can contain:
- headings, short paragraphs, lists, tables and code
- **formulas** (inline and on their own line)
- **one visual per reply**, one of:
  - a diagram (flowchart, tree, timeline)
  - a chart (bar, line or pie)
  - a simple drawing
  - an image from the web with a caption and a source link
  - an **explorable**: a small interactive (sliders or toggles) in a sealed frame about 640 × 420
- a **pull-quote** from the learner's own files, with its source ("— rag-notes.md, page 2")
- "YOUR TURN": the question to answer now, set apart
- a **Sources** footnote when the web was used

### 7. Final challenge
- 4 to 6 questions, each under "QUESTION 2 OF 6": a case study (80 to 150 words) and a question, then "how would you approach…" questions, then the goal itself.
- One round of feedback per answer.
- **Goal report:** a verdict ("Goal reached", "Almost there" or "Not yet"), a summary, each concept tagged SOLID or SHAKY with its evidence, and what to revisit. **New challenge** sits below it.

### 8. Second Brain (its own full-pane view)
Today it's a dark starfield. Each goal is a slowly turning **galaxy** whose stars are the concepts learned in that chat, and related goals sit closer together. This metaphor can be redesigned too, but these functions must stay:
- **All goals view:** every goal at once; goals that share concepts are visibly related; a small panel "Learn once, helps more than one goal" lists concepts shared by two or more goals ("Partial derivative · helps 2 goals"). There's a search field, "Find a concept…", plus "All goals · 4 goals, 30 concepts · Download all".
- **One goal opened:** the goal's **subjects** (Math, Machine learning…) appear around it, each sized by how much you know of that subject across all goals. A card lists the subjects with their concepts as chips, "1 more coming up in your chat" with **Go to chat**, and **Learn next**.
- **One subject opened:**
  - **Known** concepts: what you know in it, each with the goal it came from.
  - **Next** concepts: a few concepts one step past the goal ("Momentum: builds on your Gradient descent, training that settles faster"). Each has **I know this** and **Remove from this goal**, and some are tagged "helps 2 goals".
  - **Test next** asks one question per next concept, answered in your own words. Then "Checking your answers…", then results ("✓ Passed" or "Not yet", with one line each).
  - **Removed from this goal** items have **Put back**.
- **A concept's note:** its statement, **In your words**, **At first you thought** (when a mistake was corrected), what it rests on and leads to, **Go to chat**, **View .md** and **.md**.
- **Update card:** "3 lessons since your last update. Updating uses some of your Claude Code usage." with **Update** and **Not now**, and progress ("Adding “Concept”… 2 of 3").
- Navigation crumbs, All goals › Neural networks › Math; Escape steps back; zoom **+ − Fit**.
- **Empty state:** "Nothing here *yet*" and one line on what will appear.

### 9. Goal menu
Right-clicking a goal opens **Rename** and **Delete…**. Delete asks: "Delete “Goal”? Its chat, plan and files move to the Trash.", with an unticked checkbox "Also remove its 9 ideas from your Second Brain", **Cancel** and **Move to Trash** (destructive).

### 10. Settings (a side sheet)
"Used for every question, lesson and challenge." It has three settings:
- **Provider:** Claude Code, Codex or Antigravity.
- **Model:** a text field with suggestions, "CLI default" when empty.
- **Thinking:** CLI default, Low, Medium, High, Extra high or Max, with the note "More thinking gives deeper answers but is slower and uses more of your plan."

Then **Save**. If the CLI can't run, an error stays inside the sheet.

### 11. States every screen needs
- loading ("Writing your questions…", "Building your plan…", "Writing your story…", "Thinking…")
- a reply streaming word by word
- errors that say what happened and what to do, with **Try again**
- empty sidebar (no goals yet)
- disabled buttons

## Fixed constraints

- **Readability first:** long serif-quality reading text at about 18px, with high contrast. Learners read for an hour.
- **Motion** must be calm and must stop completely when the system's reduce-motion setting is on. Nothing moves behind text being read.
- **Fonts** must be free to bundle with the app (for example Google Fonts or Fontshare). They load offline, with no web fonts from a CDN.
- **No copied assets:** no paid templates or textures, and nothing taken from another product. Images must be original or licensed for use in the app.
- **Built with** React, CSS and SVG, with canvas or WebGL allowed for Second Brain. Mermaid draws diagrams and charts, so give a palette for them. KaTeX draws formulas.
- **Accessibility:** keyboard focus states, a 4.5:1 contrast ratio for body text, and labels on icon buttons.

## Brand

- **Name:** Orbit, "Your learning agent".
- **App icon:** a cratered moon inside a drop of liquid glass, on a black rounded tile. It can stay or be redesigned.
- **Voice:** sentence case and contractions, verbs first on buttons, never "please" or "successfully".

## Directions already tried and rejected

So the new work doesn't repeat them:
- the current "Editorial" look: warm off-white paper, terracotta accent, Instrument Serif, Newsreader and Inter
- four scrolltide-style poster directions: clay render, green field-journal halftone, cobalt reeded glass, night glass network
- a silver film-grain page with a dark sidebar, a dissolving edge, and black ASCII-character birds flying over it. The owner felt the texture didn't look premium and the animation didn't look good.

## What to bring back

1. Screens at 1440 × 900 for 1 (new goal), 3 (probe, with answered questions above), 4 (plan), 5 and 6 (a lesson with a diagram, a formula and a pull-quote), 7 (goal report) and 8 (Second Brain: all goals, a goal, a subject).
2. **Tokens:** colours with hex values, the type scale (font, size, weight, line height), spacing, radii, borders and shadows.
3. **Components:** sidebar row (normal, selected, hover), buttons (primary, secondary, quiet, destructive), input and composer, probe option card (normal, chosen, right, wrong), tutor and learner messages, chips, side sheet, menu, toast or error.
4. **Motion:** what moves, durations and easing, and the reduced-motion fallback.
5. HTML/CSS or React code for the screens if the tool can produce it. It makes the build faster and closer to the design.
