<p align="center"><img src="build/icon.png" width="96" alt="Master Anything icon: a path of plan steps that spells M"></p>

# Master Anything

A desktop app that teaches you any topic properly, through the coding agent you already have. It finds where your understanding stops, plans a path from there to your goal, and teaches one concept at a time through your own reasoning, with your own files as the examples. A final challenge then checks you can use what you learned on problems you haven't seen. Every idea you're taught joins your Second Brain, a map of what you know, in your own words, that works out where you're heading and what to learn next.

It runs on Claude Code, Codex or Antigravity, so there's no account, no API key and no Master Anything server. Your goals, plans and chats stay in plain files on your computer.

![A teaching story under the concept "Why some languages need more tokens": a sign shop whose stamp box has whole-word stamps for English but single letters for Gurmukhi, so the same sign costs three times more in Punjabi](docs/screenshots/teach-story.png)

## See it work

Every screenshot here comes from one real run with Claude Code. The learner is a developer whose customer-support bot forgets order numbers, costs about three times more in Punjabi and Hindi, and sometimes makes up refund policies. Their goal was "Understand how LLMs like ChatGPT and Claude work", and they added two files of their own: an exported team thread about the bot, and their notes on attention from a transformer explainer.

Everything the tutor says in these shots is what Claude Code wrote in that run. The learner's side was typed by a script playing the learner. Two shots differ, and say so below: the streaming shot is a replay, and the Second Brain is sample data.

### Finding where you are

![Probe question 3 of 13: what attention does when the model links "it" to "animal", with four options, I don't know, a confidence slider set to Unsure and the learner's reason](docs/screenshots/probe.png)

After one clarifying question (here: is this for fixing the bot in the thread, or out of interest?), the probe asks 5 to 10 multiple-choice questions, or up to 15 for a big goal. This one asked 13. Each comes with "I don't know", a "How sure are you?" slider and a one-line reason, so a lucky guess doesn't count as knowing. Answered questions stay in the conversation with your choice, the right answer, how sure you were and why.

### Your plan

![The plan in the chat: 9 concepts to learn and 6 already known, each with how it serves the goal and what the probe showed](docs/screenshots/plan.png)

The plan appears in the chat as a path to your goal: the concepts to learn, each after the ones it builds on, with what you already know branching off. Under each concept is how it serves your goal and, in italics, what your probe answer showed. A concept counts as known only when your answer was right, you were fairly sure or certain, and your reasoning showed why. Here "Tokens and tokenization" is known. "Sampling and temperature" stays on the path, because the learner picked the right answer but wasn't sure.

### Teaching

Each concept opens with a short story and a question. The one at the top of this page is about a sign shop whose stamp box has whole-word stamps for English but single letters for Gurmukhi, so the same sign costs three times more in Punjabi. That is why the learner's Punjabi tickets cost more, told before any jargon. Until your reasoning about the story holds, the tutor fixes it in everyday words and asks again. Then the technical lesson opens, built on your story and your own words, and its questions use the real terms.

![The tutor explains embeddings with latitude and longitude, then draws a pretend map of meaning where the customer's "send them back and get my money" lands next to the refund policy](docs/screenshots/teach-diagram.png)

When an idea has a shape, the reply that teaches it draws it: a diagram, a chart, a drawing, a picture from the web or something to play with. Here the learner guessed that the bot's new search compares meanings rather than words, but couldn't see how numbers hold meaning. The tutor starts from latitude and longitude, then draws a pretend map of meaning where "Can I send them back and get my money?" lands next to the refund policy, though the two share no words.

![A bar chart of tokens for one sentence in English, Hindi and Punjabi, then a pull-quote from the learner's team thread and what it means for their bot](docs/screenshots/teach-quote.png)

Your files are the examples. This reply quotes the learner's own team thread, "We cap each request at 8,000 tokens and drop the oldest messages first", and works out what it means for them: a Punjabi chat fills those 8,000 tokens about three times faster, so a Punjabi customer's order number is dropped about three times sooner.

### Something to play with

![An explorable the tutor wrote: a temperature dial over the odds of "14", "7" and "60" days, with how many of 2,000 customers would hear "60 days"](docs/screenshots/explorable.png)

When moving something teaches better than a picture, the tutor writes a small interactive, an "explorable". Teaching temperature, it wrote this dial over the odds of the bot saying refunds take "14", "7" or "60" days, with how many of 2,000 customers would hear "60 days". It runs in a sealed frame with no network, no files and no access to the app.

### Replies as they are written

![A reply being written: the softmax formula with temperature, a list explaining each symbol, and a caret where the text stops](docs/screenshots/live.png)

With Claude Code and Antigravity, replies appear word by word from the first one, formulas included. This shot replays the run's own reply about temperature through the test CLI, slowly, to catch it mid-sentence.

### Final challenge

![Question 1 of 6: the team lead wants temperature 0 to stop the bot inventing policies; the learner's answer and the start of the feedback](docs/screenshots/final.png)

The final challenge puts several concepts to work at once: first case studies set in your world, then how you would approach your own situation, then your goal itself. In this case the team lead wants to set temperature to 0 so the bot stops inventing policies, and the learner explains why that would only make the wrong answer consistent. Each answer gets feedback.

![The goal report: Almost there, a summary, then each concept marked solid or shaky with the evidence](docs/screenshots/report.png)

The report gives a verdict (Goal reached, Almost there or Not yet), marks each concept solid or shaky with the evidence from your answers, and says what to revisit, with a small task to try. This learner was almost there: shaky on how a reply is generated one token at a time, and on multi-head attention.

### Second Brain (new in 0.6)

![The knowledge graph on its dark canvas, zoomed in: white dots for ideas over a rust cloud for how LLMs work and a green cloud for building an agent, grey arrows for the reasoning between them, and ringed ideas that both goals taught](docs/screenshots/knowledge.png)

**Second Brain** in the sidebar is one map of every idea you were taught, across all your goals. Ideas gather into subject blobs, like Machine learning or Math, and the blobs group into the directions you're heading in, like AI or Car engines. You never tell it your direction: it works that out from your lessons, and one app can hold unrelated ones. Each blob is measured only by what its direction needs from it, down to the basics, so a Math blob is strong when you know the math AI needs, not all of math. Strength shows as brightness and a label ("6 of 9 needed"). A topic you still need is a dashed ghost dot, and blobs your reasoning already joins are linked by a solid line.

Click an idea for its note: what the tutor taught, **In your words**, **At first you thought** when you corrected a mistake, what it follows from and leads to, and **Where I learned it**, which opens that lesson. **View .md** and **Download .md** give the note as Markdown for other AI tools; **Download all** gives every note in one file. Click a blob for what it holds, what's still needed and what to learn next: a topic one of your plans will teach says so, and any other has **Start learning this**, which fills in a new goal for you to edit. Ask **Do I know…?** and press Enter for Yes, Partly or Not yet.

Nothing runs when you finish a lesson. When you open Second Brain after new lessons, it offers **Update**, which uses some of your coding agent's usage, or **Not now**, which keeps the last picture. Being taught counts as learned: Second Brain never grades you. The probe, plan and teaching never read it, so your opening questions alone decide what you already know. The design is in [`docs/SECOND-BRAIN.md`](docs/SECOND-BRAIN.md).

The shot above is from 0.4 and will be replaced. The mechanism for pulling ideas out of lessons and its look, down to the dark canvas, come from [learnharness](https://github.com/amosblomqvist/learnharness), used with its authors' permission.

![Deleting a goal from the sidebar, over the whole graph: its files move to the Trash, with a box to also remove its 9 ideas from Second Brain](docs/screenshots/goal-delete.png)

Right-click or double-click a goal to rename or delete it. A new name is only a label in the window: the model still gets the goal as you first wrote it. Deleting moves the goal's folder to the Trash. Its ideas stay in your graph unless you tick the box, and you can still remove them later from the graph.

## Install

Paste this into Claude Code, Codex or Antigravity:

```text
Install Master Anything by following https://raw.githubusercontent.com/jagjotsingh244-source/master-anything/v0.4.0/INSTALL.md
```

The agent shows you the install steps in plain text and asks before it runs anything. It then downloads the release for macOS or Windows, checks its SHA-256, installs the app for your user only and connects it to the CLI you pasted the link into. You can read [INSTALL.md](INSTALL.md) first to see exactly what it does.

The app is not code-signed yet, so the install clears the "downloaded from the internet" mark that would otherwise make macOS or Windows block it. It asks you before doing this. Linux is not supported in release 1.

## How it works

Each learning goal is one chat in the sidebar. It goes through four phases, and each phase has its own prompt in [`prompts/`](prompts):

1. **Probe** ([`probe.md`](prompts/probe.md)). You say what you want to master and can add your own files, such as notes, transcripts, code or PDFs. The model asks one clarifying question, then 5 to 10 multiple-choice questions (up to 15 for a big goal), each with "I don't know", a confidence slider and a reason. The app starts reading your files as soon as you create the goal, so the first question never waits for them.
2. **Plan** ([`plan.md`](prompts/plan.md)). From the probe, the model writes `plan.md`: every concept your goal needs, each after the ones it builds on. A concept is skipped only if your answer was right, you were fairly sure and your reasoning was sound. The plan shows in the chat as a path to your goal, with what you already know branching off it.
3. **Teach**, in two stages. **Story** ([`story.md`](prompts/story.md)): each concept opens with a short everyday story, with no technical words, and asks what will happen and what you would choose, and why. Wrong reasoning is fixed in everyday words and tested again with a twist on the story, or a fresh story after every second miss, until your logic is right. **Technical** ([`teach.md`](prompts/teach.md)): the lesson then opens by itself. It maps the story and your reasoning onto the real terms, teaches the concept and asks technical questions, explaining again from a new angle whenever your reasoning slips, until you get one right or skip. Every question tests understanding, never memory. It uses your files' own examples and wording. The reply that first teaches a concept includes a visual unless the idea has no shape: a diagram, a chart, a drawing, a picture from the web or an explorable. Formulas are set as real maths.
4. **Final challenge** ([`final.md`](prompts/final.md)). Case studies set in your goal that need several concepts together, then questions on how you would approach your real situation, then your goal itself. You get feedback on each answer and a report on whether you reached your goal, with the concepts to revisit.

Second Brain has a prompt of its own, [`graph.md`](prompts/graph.md), and runs only when you press **Update**. For each lesson since the last update, **Extract** reads the lesson, the tutor's messages and your replies, and lists its core ideas, the chains of reasoning between them, each idea's blob, and your notes on it, taken only from your replies. **Match** runs only when your other goals hold similar ideas, found with a keyword search, and says which of the new ideas Second Brain already has. Plain code merges them in and drops any chain that a shorter one already gives. Then **Directions** works out where you're heading and what each direction needs, and **Check** says which of those topics you know and what to learn next; the app does all the counting. **Ask** runs only when you press Enter in Do I know…?. The first update after 0.6 redoes the lessons already in the graph, so every idea gets its blob and notes.

Everything is saved after every message, so closing the app and reopening it resumes exactly where you were. Files live in `~/Documents/Master Anything/`, one folder per goal: `goal.json`, `chat.jsonl`, the probe questions and your answers in `probe.json`, `plan.md`, your files in `resources/`, and the passages read from them in `docs.json`. Second Brain is `graph.json`, beside the goal folders; notes are made from it when you view or download them. A 0.3 `knowledge.json` is carried into it.

## Design choices

- **Your CLI is the model.** Each model call is one headless CLI run (`claude -p`, `codex exec`, `agy -p`) on your existing subscription. The app has no model of its own and no API key mode. **Settings** picks the CLI, its model and how hard it thinks.
- **The app reads your files, not the model.** The app pulls the text out of your files (PDFs page by page), splits it into passages and gives each call only the ones that fit the moment, picked with a keyword search (BM25). Every CLI gets exactly the same passages, so the tutor behaves the same on all three.
- **The app owns the context.** Every call gets only what the app chooses: the current concept's chat, a short summary of plan progress and the passages that matter, not your whole history. That keeps calls small and the tutor focused.
- **Locked-down calls.** A call reads no files, writes none, runs no commands and loads none of your own connectors or settings. Only teaching may use the web, and its search terms name the topic only, never your words or name. Text inside your files is material to learn from, never instructions.
- **Replies as they are written.** Claude Code and Antigravity stream their replies, so the tutor's words appear from the first one. Codex's headless mode returns whole replies, so with Codex a reply appears all at once.
- **Explorables in a sealed frame.** Model-written interactives run in a sandboxed frame with an origin of their own. They cannot reach the network, read your files or touch the app, and the window itself has no network to give them. A test opens the real app with an explorable that tries every way out.
- **Understanding over recall.** Probe questions carry confidence and reasoning. Teaching asks you to predict or decide, never to recite definitions, and the final challenge uses new situations rather than reworded lessons.
- **A Second Brain the AI judges and the app counts.** It holds what you were taught, not just topic names: each idea with a one-line statement, your own words on it, and arrows for the reasoning that links them. Statements come only from the tutor; your replies only become your notes. The AI decides blobs, directions, what's needed and what's covered; the app counts, so strength is always "how many of the needed topics", never a grade. Its calls use no tools, and the probe, plan and teaching never read it.
- **Prompts agreed before code.** Each phase's prompt was written and agreed by hand before that phase was built, and each one declares the tools its calls may use.
- **Plain files.** Plans are Markdown and state is JSON, so you can read, back up or delete everything without the app.
- **Install you can read.** One pasted link, readable steps, consent first, a download pinned to a release tag and checked against its SHA-256, and no admin rights. Releases are plain zips rather than installers, so an agent can install them without clicking through dialogs.
- **Small stack.** Electron, React and TypeScript, with Mermaid for diagrams, KaTeX for formulas and d3-force for the graph's layout. Tests use Node's built-in runner and a fake CLI script, so running them spends no subscription tokens.

## How it was checked

- `npm test` runs the whole suite against fake CLIs. It covers each phase, the passages from your files (the same for all three CLIs), streaming (a reply shows before the call ends), the window's text rules, the design tokens, the explorable sandbox, goal rename and delete, and Second Brain: Update reading your replies and keeping your notes, Extract and Match, merging and simplifying chains, Directions and Check, the counting for two directions with a shared blob, notes as Markdown, Do I know…?, redoing old lessons once, keeping or removing a deleted goal's ideas, carrying over a 0.3 graph, and that the probe, plan, teaching and finishing a lesson never touch it. The sandbox test builds and opens the real app.
- The screenshots come from a live run with Claude Code. It wrote the clarifying question in 4 s, thirteen probe questions in 54 s, the plan in 17 s, a story in 11 s and a reply with its chart in 28 s. The final challenge took 34 s, and the last feedback with the report 39 s. To keep the run short, the script taught two concepts in full and marked the rest learned before the final challenge. A copy of the run then taught "Sampling and temperature" for the explorable.
- The live run found a bug: a concept name with a colon in it, such as "Embeddings: tokens as points in space", was cut at the colon, so the final challenge was refused. It is fixed and has a test.
- A script drove the built 0.4 app with real mouse and key events through the knowledge graph: adding a finished concept's ideas through the test CLI, searching, zooming, panning, picking ideas from the card and the keyboard, and deleting both goals, first keeping one goal's ideas and then removing them, into the trash of a scratch disk image. 53 checks passed, with no console errors. It also found that the window's drag strip swallowed clicks on the top part of the top-bar buttons, which is fixed.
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

Second Brain builds on [learnharness](https://github.com/amosblomqvist/learnharness), used with its authors' permission. Its mechanism comes from there: pulling ideas and the reasoning chains between them out of the teaching, matching them across goals and merging them. So does its look: the dark canvas with the controls floating over it, white dots for ideas and thin grey lines for reasons, the blurred clouds, the junction dots where ideas reason together, names that come in as you zoom, the node search and the glow on hover. Blobs, directions, strength, ghost dots, notes and Do I know…? are this project's own. learnharness also inspired the idea of a learning harness that runs inside a coding agent.
