<p align="center"><img src="build/icon.png" width="96" alt="Master Anything icon: a path of plan steps that spells M"></p>

# Master Anything

A desktop app that helps one person master any topic. It finds where your understanding ends, builds an ordered plan to your goal, and teaches each concept through your own reasoning until you actually understand it. A knowledge graph keeps every concept you learn, across all your goals.

It runs on the coding-agent CLI you already have (Claude Code, Codex or Antigravity), so there is no account, no API key and no Master Anything server. Your goals, plans and chats stay in plain files on your computer.

![Teaching a concept: a short story with a drop cap, under the concept's name](docs/screenshots/teach-story.png)

## See it work

These screenshots come from one real run with Claude Code. The goal was "Speed up the slow queries in my Postgres app", with three files of the learner's own: a Markdown note, a team-call transcript and a two-page PDF guide. Every tutor message, question and verdict is what Claude Code wrote in that run. The learner's side was typed by a test script playing the learner.

### Finding where you are

![A probe question with four options, I don't know, a confidence slider and a reason](docs/screenshots/probe.png)

After one clarifying question, the probe asks 5 to 10 multiple-choice questions, or up to 15 for a big goal. Each has an "I don't know" option, a "How sure are you?" slider and a short reason, so a lucky guess does not count as knowing. Answered questions stay in the conversation, showing your choice, the right answer, how sure you were and why.

### Your plan

![The plan in the chat: the concepts to learn on a path to the goal, the known ones branching off, each with what the probe showed](docs/screenshots/plan.png)

When the probe ends, the plan appears in the chat as a path to your goal. The concepts to learn sit on it in order, and what you already know branches off it. Under each concept is the plan's line on how it serves your goal, then, in italics, what your probe answer on it showed. So you can see why each concept is in or left out: only a right answer, given fairly sure or certain, with reasoning that shows why, counts as known. The Plan button shows the same path at any time.

### Teaching

![A reply quoting the learner's own note, with a diagram of the query plan](docs/screenshots/teach-diagram.png)

Each concept opens with a story and a question, like the one at the top of this page. The tutor then builds on your answer. Here it quotes the query plan from the learner's own note, names the source under it and draws how the rows flow.

![A pull-quote from the learner's team-call transcript](docs/screenshots/teach-quote.png)

Lines from your files appear as pull-quotes with their source. This one comes from the learner's call transcript.

### Final challenge

![A final challenge case study, the learner's answer and the start of the feedback](docs/screenshots/final.png)

First come case studies set in your goal, then questions on how you would approach your own real situation, then your goal itself. Each answer gets feedback.

![The goal report: a verdict, then each concept marked solid or shaky](docs/screenshots/report.png)

The report gives a verdict (Goal reached, Almost there or Not yet), marks each concept solid or shaky with the evidence from your answers, and says what to revisit.

### New in 0.2: replies as they are written, and explorables

![A reply appearing word by word: a table, a formula and a quote, with a caret](docs/screenshots/live.png)

With Claude Code and Antigravity, replies appear word by word. This shot was taken with the test CLI, which streams a fixed reply slowly. It also shows a table, a formula and a quote, all in the window's own type.

![An interactive explorable: a slider for table size and bars for rows read by each plan](docs/screenshots/explorable.png)

When moving something teaches better than a picture, the tutor can write a small interactive "explorable". It runs in a sealed frame with no network, no files and no access to the app. This sample was written by hand for the screenshot, because the live run's replies did not include one.

### New in 0.3: a knowledge graph, and goals you can rename and delete

![The knowledge graph: concepts from three goals, linked in plan order and by shared words, each chain ending at its goal](docs/screenshots/knowledge.png)

**Knowledge** in the sidebar shows every concept you learned, or showed you already knew, across all your goals. Each goal's concepts link in plan order and end at the goal they came from. A dashed line joins concepts from any goals whose names share key words. Click a concept to see its goal, why it was in the plan and what it connects to. The Postgres goal here is the live run above. The other two goals were written by hand for this shot, so the graph has more than one goal to connect.

![Deleting a goal from the sidebar: it moves to the Trash, with a box to also remove its concepts from the graph](docs/screenshots/goal-delete.png)

Right-click or double-click a goal to rename or delete it. A new name is only a label in the window: the model still gets the goal as you first wrote it. Delete moves the goal's folder to the Trash, and its concepts stay in your knowledge graph unless you tick the box. You can still remove them later from the deleted goal's card in the graph.

## Install

Paste this into Claude Code, Codex or Antigravity:

```text
Install Master Anything by following https://raw.githubusercontent.com/jagjotsingh244-source/master-anything/v0.3.0/INSTALL.md
```

The agent shows you the install steps in plain text and asks before it runs anything. It then downloads the release for macOS or Windows, checks its SHA-256, installs the app for your user only and connects it to the CLI you pasted the link into. You can read [INSTALL.md](INSTALL.md) first to see exactly what it does.

The app is not code-signed yet, so the install clears the "downloaded from the internet" mark that would otherwise make macOS or Windows block it. It asks you before doing this. Linux is not supported in release 1.

## How it works

Each learning goal is one chat in the sidebar. It goes through four phases, and each phase has its own prompt in [`prompts/`](prompts):

1. **Probe** ([`probe.md`](prompts/probe.md)). You say what you want to master and can add your own files, such as notes, transcripts, code or PDFs. The model asks one clarifying question, then 5 to 10 multiple-choice questions (up to 15 for a big goal), each with "I don't know", a confidence slider and a reason. The app starts reading your files as soon as you create the goal, so the clarifying question never waits for them.
2. **Plan** ([`plan.md`](prompts/plan.md)). From the probe, the model writes `plan.md`, a checklist of every concept your goal needs, each placed after the ones it builds on. A concept is skipped only if your answer was right, you were fairly sure and your reasoning was sound. When the plan is ready, it shows in the chat as a path to your goal, with what you already know branching off it.
3. **Teach** ([`teach.md`](prompts/teach.md)). Each concept opens with a short everyday story and a question such as "What do you think will happen?" The tutor then builds on your answer and corrects it in a loop until your reasoning is right, or until you skip. It uses your files' own examples and wording. The reply that first teaches a concept includes a visual unless the idea has no shape: a diagram, a chart, a drawing, a picture from the web or an explorable. Formulas are set as real maths.
4. **Final challenge** ([`final.md`](prompts/final.md)). Case studies set in your goal that need several concepts together, then questions on how you would approach your real situation, then your goal itself. You get feedback on each answer and a report on whether you reached your goal, with the concepts to revisit.

Everything is saved after every message, so closing the app and reopening it resumes exactly where you were. Files live in `~/Documents/Master Anything/`, one folder per goal: `goal.json`, `chat.jsonl`, the probe questions and your answers in `probe.json`, `plan.md`, your files in `resources/`, and the passages read from them in `docs.json`. Concepts you kept from deleted goals are in `knowledge.json`, so they stay in your knowledge graph.

## Design choices

- **Your CLI is the model.** Each model call is one headless CLI run (`claude -p`, `codex exec`, `agy -p`) on your existing subscription. The app has no model of its own and no API key mode.
- **The app reads your files, not the model.** The app pulls the text out of your files (PDFs page by page), splits it into passages and gives each call only the ones that fit the moment, picked with a keyword search (BM25). Every CLI gets exactly the same passages, so the tutor behaves the same on all three.
- **The app owns the context.** Every call gets only what the app chooses: the current concept's chat, a short summary of plan progress and the passages that matter, not your whole history. That keeps calls small and the tutor focused.
- **Locked-down calls.** A call reads no files, writes none, runs no commands and loads none of your own connectors or settings. Only teaching may use the web, and its search terms name the topic only, never your words or name. Text inside your files is material to learn from, never instructions.
- **Replies as they are written.** Claude Code and Antigravity stream their replies, so the tutor's words appear from the first one. Codex's headless mode returns whole replies, so with Codex a reply appears all at once.
- **Explorables in a sealed frame.** Model-written interactives run in a sandboxed frame with an origin of their own. They cannot reach the network, read your files or touch the app, and the window itself has no network to give them. A test opens the real app with an explorable that tries every way out.
- **Understanding over recall.** Probe questions carry confidence and reasoning. Teaching asks you to predict or decide, never to recite definitions, and the final challenge uses new situations rather than reworded lessons.
- **Prompts agreed before code.** Each phase's prompt was written and agreed by hand before that phase was built, and each one declares the tools its calls may use.
- **Plain files.** Plans are Markdown and state is JSON, so you can read, back up or delete everything without the app.
- **A graph without a model call.** The knowledge graph is drawn from your plans: concepts link in plan order and by shared key words. Opening it spends nothing and sends nothing anywhere.
- **Install you can read.** One pasted link, readable steps, consent first, a download pinned to a release tag and checked against its SHA-256, and no admin rights. Releases are plain zips rather than installers, so an agent can install them without clicking through dialogs.
- **Small stack.** Electron, React and TypeScript, with Mermaid for diagrams and KaTeX for formulas. Tests use Node's built-in runner and a fake CLI script, so running them spends no subscription tokens.

## How it was checked

- `npm test` runs the whole suite against fake CLIs. It covers each phase, the passages from your files (the same for all three CLIs), streaming (a reply shows before the call ends), the window's text rules, the design tokens, the explorable sandbox, goal rename and delete, and the knowledge graph. The sandbox test builds and opens the real app.
- The screenshots above come from a live run with Claude Code. It wrote the clarifying question in 3 s, ten probe questions in 22 s, the plan in 13 s, a story in 8 s, the final challenge in 26 s and the report in 42 s.
- The 0.3 screenshots were taken in the built app with the test CLI. A script also drove that build with real mouse and key events through the plan in the chat, rename, delete (into the trash of a scratch disk image) and the knowledge graph: 42 checks passed, with no console errors.
- The agreed look is written down in [docs/DESIGN.md](docs/DESIGN.md), and the requirements in [SPEC.md](SPEC.md).

## Develop

```sh
npm install
npm run dev        # run the app
npm test           # all tests, no model calls
npm run release    # macOS only: build both zips into dist/ and write their SHA-256 into INSTALL.md
```

`MA_ROOT=/some/folder npm run dev` runs the app on another data folder, so you can try it without touching your own goals. `node scripts/icon.mjs` rebuilds the app icons from `build/icon.svg` (macOS only).

To publish a release, run `npm run release`, commit `INSTALL.md` and `README.md`, tag `v<version>`, push the tag and upload `dist/*.zip` to that GitHub release.

## Credits

The idea of a learning harness that runs inside a coding agent was inspired by [learnharness](https://github.com/amosblomqvist/learnharness). That project is AGPL-licensed, so it was used for ideas only: no code or prompt text was copied from it.
