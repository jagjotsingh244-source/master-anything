# Product specification — Orbit

> Status: draft. A coding agent must not implement product code until this specification is approved through Genesis.

*Experts are made, not born.*

## Problem

People who want to learn a topic, concept or goal, from scratch or from their own material, get generic courses or chatbot answers. Those don't start from what the learner already knows. They don't order concepts from the big picture down, and they check memory instead of understanding. Orbit is a lightweight learning harness. It measures where a learner's understanding ends, builds an ordered plan to their goal, and teaches each concept through reasoning until the learner actually understands it. It runs on the learner's existing coding-agent subscription (Claude Code, Codex or Antigravity), so it needs no separate model account.

## Users

- **Learner (primary):** anyone with a goal, a topic or their own resources (files) who has one of the supported coding-agent CLIs installed and signed in. They may be a complete beginner in the topic.
- **Owner/maintainer:** publishes the public GitHub repository as a portfolio project and must be able to explain and defend every design choice.

## Functional requirements

### Install and connect
- FR-1: A learner can paste one install link into Claude Code, Codex or Antigravity, and that agent installs the Orbit desktop app on the learner's machine.
- FR-2: During install, the agent connects the desktop app to the CLI it is running in, so model calls run through that CLI and the learner's existing subscription. The app needs no API key.

### Probe
- FR-3: The first probe question captures the learner's goal (topic, concept, goal or supplied resources).
- FR-4: A learner can supply their own resources as input to the probe, the plan and teaching. Text files (Markdown, notes, transcripts, code), PDFs and pictures (PNG, JPG) count. The app extracts their text once, in the background, and gives each call the passages it needs, the same way for every CLI.
- FR-4a (v0.10): PDF pages with pictures or little text (scanned, handwritten or drawn), and pictures, are drawn as images on the learner's computer and looked at once each through the learner's CLI (`prompts/look.md`), in the background, without asking: adding the files is the permission (owner, 2026-12-15). From v0.10.1, to save the learner's usage, pages with little text and photos are looked at right away (at most 40 per goal), and a page with its own text and pictures only when a concept whose pages include it is about to be taught; a page no concept names is never looked at. What is read becomes passages with its page, and each diagram is cut out so lessons can show it. A CLI that cannot take pictures reads text only, and the app says why.
- FR-5: Every later probe question is multiple choice with four options and an "I don't know" option, plus a confidence choice (four buttons: Guessing, Unsure, Fairly sure, Certain; a slider before 2026-12-14) and a reasoning box. Reasoning is optional when "I don't know" is selected. Choosing "I don't know" folds the confidence choice and the reasoning box away with a smooth animation, since neither applies (owner, 2026-12-17). After Next, the card shows right or wrong for a moment and the next question opens by itself, with no Continue button. Answered questions stay in the conversation with the learner's choice and the right answer.
- FR-6: Probe questions measure the learner's current knowledge of the concepts the goal or the supplied resources require.

### Plan
- FR-7: From the probe results, the agent builds a plan: the concepts that make up the learner's goal, each placed after the concepts it needs. Concepts the learner already understands (a right answer, fairly sure or certain, and reasoning that shows why) are left out of the plan, not shown as known; a right answer with low confidence or slightly wrong reasoning stays (owner, 2026-12-17). Every concept is part of the goal; there is no separate overview or goal item.
- FR-7a: When the plan first appears in the chat, it gives the reason for every decision: why each concept is on it (from the learner's probe answer), what was left out and what the learner showed, concepts added or split, the order, and the depth (owner, 2026-12-17).
- FR-8: The learner can see the whole plan and which concepts are done and which remain.
- FR-8a (v0.10): The plan says how deeply the goal needs each concept understood, following an expected standard when a file shows one, and which pages of the learner's files teach each concept.
- FR-8b (v0.10): Before learning starts, the app asks whether the learner wants to change or remove anything. They type what to change or remove, and one call applies it to the whole plan.

### Teach
- FR-9: Each concept opens with a short everyday story, with no technical words, about a problem the concept solves. Then comes a free-text question asking what will happen and what the learner would choose, and why; "I don't know" gets a hint. Only when the learner's reasoning about the story is right does the technical lesson begin (v0.5, DECISION-4ec04257).
- FR-10: The agent explains and expands the concept starting from the learner's own reasoning, using visuals where they help understanding: diagrams, charts, drawings, photos, formulas or small interactive explorables. The reply that first teaches a concept includes one unless the idea has no shape to draw. How visuals work is designed with the owner before it is built.
- FR-11: If the reasoning is wrong or incomplete, the agent corrects it in a loop until it is right or the learner chooses to skip: in the story stage in everyday words with a twist on the story (a fresh story after every second miss), in the technical stage by explaining the technical part again from a new angle. A right answer with wrong reasoning counts as wrong.
- FR-12: Teaching questions test understanding (applying or predicting), never recall of definitions.
- FR-12c: The story serves the concept: every correction and confirmation in the story stage teaches the concept's idea as a general rule, corrects the learner's reasoning against it and shows it in the story, rather than arguing over story details. Explanations, in the story stage and in lessons, take the room they need to be understood, with no step skipped for brevity and no padding (owner, 2026-12-17).
- FR-12a (v0.10): The plan sizes each concept so its logic fits one everyday story. When a concept starts, one call (`prompts/outline.md`) lists what its lesson must cover from its pages and the plan's depth, and splits the technical lesson into parts (at most 4) only where the concept holds separate technical pieces, such as BM25 and vector search. The concept has one story; each part then gets its own technical lesson and question, and the concept is done after its last part. Lessons cover every listed point.
- FR-12b (v0.10): Technical lessons are written for someone meeting the concept for the first time: each term explained in plain words before it is relied on, and nothing assumed that the plan has not taught or the learner shown.

### TeachBack
- FR-13: After the plan's concepts are completed or skipped, the learner gets TeachBack (it replaced the final challenge, owner 2026-12-18): they teach every concept of the plan to one curious beginner, in rounds planned at the start. Each round starts from a real situation from their goal and may combine concepts; there is no fixed number of rounds, and the learner sees only how many there are. The beginner asks why and how; where the reasoning has a gap, they give a hint and the learner explains again, each hint going further, until the reasoning is right or the learner skips. Each concept is marked explained or skipped, with the hints it took. A report says whether the goal was reached and which concepts to revisit, and the learner's explanations become each idea's "In your words" in Atlas. Goals left in the old final challenge move to TeachBack.
- FR-13d: Settings shows the version of the running app at its foot (owner, 2026-12-18).
- FR-13b: From v0.11.0 the installed app checks GitHub for a newer release when it opens and every 12 hours, sending nothing about the learner. A pop-up offers Update or Cancel; Update downloads this system's zip, checks its SHA-256 against the release notes, swaps the new copy in after the app quits, keeps the old copy in a temporary folder and reopens; goals are untouched (owner, 2026-12-18).
- FR-13c: Under each of Orbit's messages in the plan, the stories and the lessons, an "Ask about this" button opens a floating side window about that message. Each question there is one offline call (prompts/aside.md) that sees the goal, the concept, the message and the side chat so far. The side chat is saved in `aside/<n>.json` and never enters the lesson's chat, the plan, progress, Atlas or how sure the learner is. It is not offered in the probe or TeachBack (owner, 2026-12-18).
- FR-13a: In a lesson, a technical question may bring back at most one earlier concept, preferring one the concept builds on that the learner was unsure or wrong on (owner, 2026-12-18).

### Context and storage
- FR-14: Each model call for a concept receives a bounded context: that concept's chat history (from v0.10, the current part's), a summary of whole-plan progress and the passages from the learner's files that match the concept (from v0.10, its own pages first, up to about 30,000 characters), not every past conversation or whole files. From v0.10.1 pages go only where they are used: the full amount to the outline and the lesson's first reply, about 6,000 for the part now to later technical replies, about 4,000 to the story's opening, and none to story replies.
- FR-15: Each phase (probe, plan, teach, TeachBack) is driven by its own versioned `prompt.md` file with a declared list of the tools it may use. The teaching and explaining method, and each `prompt.md`'s content, are designed in a discussion with the owner and agreed before that phase is built; this spec fixes only the rough structure.
- FR-16: Plans, progress and chats are stored as plain Markdown and JSON files in one local folder per learning goal.
- FR-17: Reopening the app after closing it resumes exactly where the learner left off: same goal, phase, concept and conversation.
- FR-18: While connecting the app (FR-2), the agent asks which default models and thinking level the app should use, recommending a lighter model for light jobs such as reading the learner's files and a stronger one for probe, plan and teach. The app sends the chosen model and thinking level with every CLI call, and the learner can change the choice later. In Settings, the model is a dropdown under the provider, listing that CLI's models, with CLI default and Other… for a name the list lacks (owner, 2026-12-17). From v0.10.1, light jobs (looking at pictures, outlines, building and changing the plan) run on a light model chosen in Settings, Sonnet by default with Claude Code, thinking at most Medium; Settings says that High and Max thinking use much more of the learner's plan.

### Atlas (v0.7, design in `docs/ATLAS.md`)
- FR-19: The knowledge graph becomes **Atlas**: one map of every idea the tutor taught, across all goals. Ideas gather into a cloud per goal (v0.7), arrows show the reasoning between ideas, and each idea is named a subject. The AI makes every judgement; the app only counts, draws and links (DECISION-SB-01, SB-02, SB-07).
- FR-20: Every taught idea has a note: its statement, taken only from the tutor's teaching; **In your words**, from the learner's messages in that lesson; **At first you thought**, a mistake the learner made and then corrected, left out when there was none; what it follows from and leads to; and **Where I learned it**, one link per lesson that opens that goal's chat at that lesson. A note can be viewed and copied as Markdown or downloaded as a `.md` file, and **Download all** saves every note as one Markdown file. Notes are made from `graph.json` when shown, never kept as separate files (SB-03, SB-11, SB-P01, SB-P05, SB-P06).
- FR-21: Atlas shows each goal as a cloud of the concepts its chat taught. Clouds of goals that share concepts or reasoning sit closer, joined by lines where one goal's idea leads to another's. Clicking a goal fades the other clouds and shows, around it, a dashed cloud per subject holding the concepts that goal rests on and the learner hasn't learned, down to what they know; no subject list or rule is written into a prompt. Clicking a goal opens no card (SB-07 v0.7, DECISION-a3211892).
- FR-22: The AI works out each goal's needs once per Update: each with a subject, why the goal needs it, the needs it rests on and the ideas that rest on it; last time's needs are kept steady. The app takes out anything that is an idea (by name or another name), a concept a plan marked already known, or one the learner set aside, and orders each subject's needs basics first, marking those ready to learn. Deleting a goal drops its needs at once, with no update, and from v0.10.1 always takes its ideas out of Atlas, except ideas another goal also taught (owner, 2026-12-17).
- FR-23: Clicking a subject cloud shows its needs, basics first, each with why and "ready to learn" or what it rests on, and **Test me** and **Learn all**. Each need has **I know this**, which makes it an idea of the goal, and **Not for me**, which takes it out of every goal's needs, listed with **Put back**; neither calls the model. **Learn all** fills in New goal with the subject's needs, for the learner to edit and send (SB-P07).
- FR-24: A search box finds learned concepts by name or another name and needs by name, with no model call; picking one goes to it. A learned concept's note has **Go to chat**, which opens the chat at the lesson that taught it.
- FR-25: Atlas changes only when the learner presses **Update**. When lessons were taught since the last update, opening Atlas says how many and that updating uses some of their CLI's usage, with **Update** and **Not now**; Not now keeps the last picture with a quiet reminder. Update runs, for each new lesson, Extract and Match, then the app's merge, and then Needs once. A lesson whose step fails waits for the next Update. The first update after upgrading redoes the lessons already in the graph (SB-09, SB-P10).
- FR-26: Atlas's calls may read every chat, completed lesson and concept, and like the graph's calls before them they use no tools. The probe, plan, teaching and TeachBack never read Atlas; FR-14 is unchanged (SB-10).
- FR-27: **Test me** asks one question per need of a subject, written by the app ("Explain X as if to a friend, and say how it connects to what you learned in “Goal”."), answered in the card. **Check my answers** makes one Test call, which marks each answer pass or not with one line on why; an empty answer never passes. A passed need becomes an idea of the goal, with a statement written by the checker, the learner's answer as In your words, and links to the ideas that rest on it, and leaves every goal's needs. **Learn the rest** fills in New goal with those not passed.

## Non-functional requirements

- NFR-1: (privacy) Learner data and files never leave the machine except in model calls made through the learner's own CLI. There is no Orbit server, account or telemetry. The lesson's first reply in each part may also send topic-only search terms and page requests through the CLI's own web tools (later replies stay offline from v0.10.1); these never include the learner's words, name or preferences.
- NFR-2: (durability) The app saves state locally after every message the learner sends, in every phase. Closing it at any point loses at most the message still being typed, and reopening resumes from there.
- NFR-3: (install trust) Before running, the install instructions behind the link are plain, human-readable text that the agent shows the learner, and it asks for the learner's consent before installing anything.
- NFR-4: (readability) Every phase prompt is human-readable Markdown, agreed with the owner before it is written, and published in the repo.
- NFR-5: (portability) Runs on macOS and Windows, with each of Claude Code, Codex and Antigravity.
- NFR-6: (originality) Atlas is this project's own design: its update mechanism (Extract, Match and Merge), goal and subject clouds, needs, Test me, notes, search and its look.
- NFR-7: (responsiveness) Tutor replies appear word by word as the model writes them wherever the learner's CLI can stream (Claude Code and Antigravity; Codex's headless mode returns whole replies). Reading the learner's files runs in the background and never delays the first question. While the learner waits for a reply, the window shows what is being written, what the model is doing now where the CLI says (thinking, searching the web, reading a page) and the seconds passed, with a note after 25 seconds that it is still working. A concept's outline is written while its story is, so the learner waits for one call, not two (owner, 2026-12-17).
- NFR-8: (sandbox) An interactive explorable written by the model runs in a sandboxed frame that cannot reach the network, the learner's files or the rest of the app.

## Constraints

- Model access only through the learner's installed coding-agent CLI (Claude Code, Codex, Antigravity); the product has no model of its own and needs no API key.
- Public GitHub repository with a complete README; doubles as the owner's portfolio.
- Keep it simple: no database, no backend service, minimal dependencies.
- Genesis profile: production. No autonomous builds; the owner approves every task.
- Build economy: the owner builds on a Claude Pro subscription, so the build must spend few tokens: small bounded tasks, concise prompts and docs, no wide re-reading. Desktop app size does not matter.

## Non-goals

- Spaced repetition / review scheduling (release 1).
- A separate mastery-check phase per concept (release 1).
- Hosted accounts, sync, multi-user or classroom features.
- Its own model hosting or a direct API-key mode.
- Mobile app.
- Linux support (release 1).

## Acceptance criteria

- AC-1: On clean macOS and Windows machines, for each of Claude Code, Codex and Antigravity (signed in), pasting the install link leads to the desktop app installed and connected after the learner gives consent, with no manual steps beyond consent.
- AC-2: A learner who states a goal completes the probe. Every non-goal question shows four options, "I don't know", a confidence choice and a reasoning box, and the form submits with an empty reasoning box only when "I don't know" is selected.
- AC-3: After the probe, a plan file exists listing the goal's concepts, each after the concepts it needs, and the app shows done/remaining status.
- AC-4: For a concept, the app shows a story and a free-text question. A deliberately wrong answer produces a correction and another attempt, and choosing skip moves on.
- AC-5: Every model call's context for a concept contains only that concept's chat, a plan-progress summary and passages from the learner's files for that concept (checked from a logged request).
- AC-6: Closing the app mid-concept and reopening it returns the learner to the same concept and conversation, with plan and progress restored from the local folder.
- AC-7: After the last concept, TeachBack is offered, each explanation gets the beginner's reply, a gap gets a hint until the reasoning is right or the learner skips, and a goal report names the concepts to revisit.
- AC-8: The repo contains one `prompt.md` per phase and a README covering install, workflow and design choices, with screenshots of the probe, teaching and TeachBack from a real run.
- AC-9: A PDF, a Markdown file and a transcript supplied by the learner are each used in the probe questions, the plan and teaching, and every CLI receives the same passages from them.
- AC-10: After install, light calls use the chosen light model and teaching calls use the chosen main model.
- AC-11: With Claude Code or Antigravity, a tutor reply starts showing in the app before the model call ends (checked with a fake CLI that streams).
- AC-12: An explorable in a tutor reply runs in a frame where network requests, navigation and access to the app fail (checked with a test explorable that tries each).
- AC-13: After a lesson in which the learner explained an idea and corrected a mistake, Update gives that idea a note whose statement comes from the tutor's teaching and whose In your words and At first you thought come from the learner's messages. Where I learned it opens that lesson, and View .md, Download .md and Download all give that note's Markdown (checked with a fake CLI).
- AC-14: Finishing a lesson makes no Atlas call. Opening Atlas afterwards shows the number of new lessons and the usage note; Not now makes no call, and Update makes the Extract, Match and Needs calls (counted on a fake CLI).
- AC-15: Given a fake Needs reply, a goal's needs leave out every idea, every concept a plan marked already known and every topic set aside; I know this and Not for me change them with no model call, and Put back undoes Not for me (checked with a fake CLI).
- AC-16: Test me makes exactly one model call. A passed concept becomes an idea of its goal with the learner's answer as In your words, and leaves every goal's needs; an empty answer never passes (checked with a fake CLI).
- AC-17: Probe, plan, teaching and TeachBack requests contain nothing from Atlas (checked from logged requests), and a concept a plan marks already known is never shown as a need.
- AC-18 (v0.10): With a fake CLI and fake page drawing: a scanned PDF page and a photo are looked at once each and become passages with their page; a figure is cut out and a lesson's `[figure: name]` shows it; with Antigravity the window says why pages were read as text only.
- AC-19 (v0.10): A plan's depth line and pages are read and written back unchanged; a concept's lessons receive its own pages first; a concept outlined in two parts gets one story and two lessons, the second opening straight after the first part's right answer, and is ticked only after the second part's right answer.
- AC-20 (v0.10): Before learning, a typed change makes one Change call with the plan and the request; it is not possible once learning starts.

## Risks

- **CLI headless support varies.** Claude Code and Codex can be driven non-interactively; Antigravity's support is unverified, and all three are in scope. Mitigation: prove each CLI in the first build task; if Antigravity cannot be driven, bring it back to the owner before going further.
- **Install-by-link trust.** An agent running install steps from a URL is a trust boundary. Mitigation: NFR-3 (readable steps, explicit consent, pinned release download with checksum).
- **Owner token budget.** A Claude Pro subscription limits how much building fits in a session. Mitigation: small tasks, bounded Genesis briefs, concise artefacts.
- **Subscription terms.** Driving a CLI programmatically must stay within each provider's terms. Mitigation: check each CLI's documented non-interactive mode.
- **Teaching loop never converges.** Mitigation: skip is always available (FR-11).

## Open questions

- None blocking approval. Deferred to design sessions with the owner, before the matching phase is built: what goes in each phase `prompt.md`, and how visuals work in teaching (FR-10).
