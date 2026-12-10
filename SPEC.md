# Product specification — Master Anything

> Status: draft. A coding agent must not implement product code until this specification is approved through Genesis.

*Experts are made, not born.*

## Problem

People who want to learn a topic, concept or goal, from scratch or from their own material, get generic courses or chatbot answers. Those don't start from what the learner already knows. They don't order concepts from the big picture down, and they check memory instead of understanding. Master Anything is a lightweight learning harness. It measures where a learner's understanding ends, builds an ordered plan to their goal, and teaches each concept through reasoning until the learner actually understands it. It runs on the learner's existing coding-agent subscription (Claude Code, Codex or Antigravity), so it needs no separate model account.

## Users

- **Learner (primary):** anyone with a goal, a topic or their own resources (files) who has one of the supported coding-agent CLIs installed and signed in. They may be a complete beginner in the topic.
- **Owner/maintainer:** publishes the public GitHub repository as a portfolio project and must be able to explain and defend every design choice.

## Functional requirements

### Install and connect
- FR-1: A learner can paste one install link into Claude Code, Codex or Antigravity, and that agent installs the Master Anything desktop app on the learner's machine.
- FR-2: During install, the agent connects the desktop app to the CLI it is running in, so model calls run through that CLI and the learner's existing subscription. The app needs no API key.

### Probe
- FR-3: The first probe question captures the learner's goal (topic, concept, goal or supplied resources).
- FR-4: A learner can supply their own resources as input to the probe, the plan and teaching. Text files (Markdown, notes, transcripts, code) and PDFs count. The app extracts their text once, in the background, and gives each call the passages it needs, the same way for every CLI.
- FR-5: Every later probe question is multiple choice with four options and an "I don't know" option, plus a confidence slider and a reasoning box. Reasoning is optional when "I don't know" is selected. Answered questions stay in the conversation with the learner's choice and the right answer.
- FR-6: Probe questions measure the learner's current knowledge of the concepts the goal or the supplied resources require.

### Plan
- FR-7: From the probe results, the agent builds a plan: the concepts that make up the learner's goal, each placed after the concepts it needs, skipping concepts the learner already understands. Every concept is part of the goal; there is no separate overview or goal item.
- FR-8: The learner can see the whole plan and which concepts are done and which remain.

### Teach
- FR-9: Each concept opens with a short everyday story, with no technical words, about a problem the concept solves. Then comes a free-text question asking what will happen and what the learner would choose, and why; "I don't know" gets a hint. Only when the learner's reasoning about the story is right does the technical lesson begin (v0.5, DECISION-4ec04257).
- FR-10: The agent explains and expands the concept starting from the learner's own reasoning, using visuals where they help understanding: diagrams, charts, drawings, photos, formulas or small interactive explorables. The reply that first teaches a concept includes one unless the idea has no shape to draw. How visuals work is designed with the owner before it is built.
- FR-11: If the reasoning is wrong or incomplete, the agent corrects it in a loop until it is right or the learner chooses to skip: in the story stage in everyday words with a twist on the story (a fresh story after every second miss), in the technical stage by explaining the technical part again from a new angle. A right answer with wrong reasoning counts as wrong.
- FR-12: Teaching questions test understanding (applying or predicting), never recall of definitions.

### Final challenge
- FR-13: After the plan's concepts are completed or skipped, the learner gets a final challenge: scenario questions set in their own goal, then questions asking them to outline how they would approach parts of their real goal in their own situation, each needing several concepts together, and last a question asking how they would now tackle their whole goal. The agent gives feedback on each answer and ends with a report on whether the goal was reached and which concepts to revisit.

### Context and storage
- FR-14: Each model call for a concept receives a bounded context: that concept's chat history, a summary of whole-plan progress and the passages from the learner's files that match the concept, not every past conversation or whole files.
- FR-15: Each phase (probe, plan, teach, final challenge) is driven by its own versioned `prompt.md` file with a declared list of the tools it may use. The teaching and explaining method, and each `prompt.md`'s content, are designed in a discussion with the owner and agreed before that phase is built; this spec fixes only the rough structure.
- FR-16: Plans, progress and chats are stored as plain Markdown and JSON files in one local folder per learning goal.
- FR-17: Reopening the app after closing it resumes exactly where the learner left off: same goal, phase, concept and conversation.
- FR-18: While connecting the app (FR-2), the agent asks which default models and thinking level the app should use, recommending a lighter model for light jobs such as reading the learner's files and a stronger one for probe, plan and teach. The app sends the chosen model and thinking level with every CLI call, and the learner can change the choice later.

## Non-functional requirements

- NFR-1: (privacy) Learner data and files never leave the machine except in model calls made through the learner's own CLI. There is no Master Anything server, account or telemetry. Teaching calls may also send topic-only search terms and page requests through the CLI's own web tools; these never include the learner's words, name or preferences.
- NFR-2: (durability) The app saves state locally after every message the learner sends, in every phase. Closing it at any point loses at most the message still being typed, and reopening resumes from there.
- NFR-3: (install trust) Before running, the install instructions behind the link are plain, human-readable text that the agent shows the learner, and it asks for the learner's consent before installing anything.
- NFR-4: (readability) Every phase prompt is human-readable Markdown, agreed with the owner before it is written, and published in the repo.
- NFR-5: (portability) Runs on macOS and Windows, with each of Claude Code, Codex and Antigravity.
- NFR-6: (originality and credit) learnharness's knowledge-graph mechanism and the graph's look are used with its authors' permission (owner, 2026-12-10, DECISION-619e3889) and credited in the README. Nothing else is copied from it; it inspired only the idea of a learning harness inside a coding agent.
- NFR-7: (responsiveness) Tutor replies appear word by word as the model writes them wherever the learner's CLI can stream (Claude Code and Antigravity; Codex's headless mode returns whole replies). Reading the learner's files runs in the background and never delays the first question.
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
- AC-2: A learner who states a goal completes the probe. Every non-goal question shows four options, "I don't know", a confidence slider and a reasoning box, and the form submits with an empty reasoning box only when "I don't know" is selected.
- AC-3: After the probe, a plan file exists listing the goal's concepts, each after the concepts it needs, and the app shows done/remaining status.
- AC-4: For a concept, the app shows a story and a free-text question. A deliberately wrong answer produces a correction and another attempt, and choosing skip moves on.
- AC-5: Every model call's context for a concept contains only that concept's chat, a plan-progress summary and passages from the learner's files for that concept (checked from a logged request).
- AC-6: Closing the app mid-concept and reopening it returns the learner to the same concept and conversation, with plan and progress restored from the local folder.
- AC-7: After the last concept, a final challenge is offered, each answer gets feedback, and a goal report names the concepts to revisit.
- AC-8: The repo contains one `prompt.md` per phase and a README covering install, workflow and design choices, with screenshots of the probe, teaching and final challenge from a real run.
- AC-9: A PDF, a Markdown file and a transcript supplied by the learner are each used in the probe questions, the plan and teaching, and every CLI receives the same passages from them.
- AC-10: After install, light calls use the chosen light model and teaching calls use the chosen main model.
- AC-11: With Claude Code or Antigravity, a tutor reply starts showing in the app before the model call ends (checked with a fake CLI that streams).
- AC-12: An explorable in a tutor reply runs in a frame where network requests, navigation and access to the app fail (checked with a test explorable that tries each).

## Risks

- **CLI headless support varies.** Claude Code and Codex can be driven non-interactively; Antigravity's support is unverified, and all three are in scope. Mitigation: prove each CLI in the first build task; if Antigravity cannot be driven, bring it back to the owner before going further.
- **Install-by-link trust.** An agent running install steps from a URL is a trust boundary. Mitigation: NFR-3 (readable steps, explicit consent, pinned release download with checksum).
- **Owner token budget.** A Claude Pro subscription limits how much building fits in a session. Mitigation: small tasks, bounded Genesis briefs, concise artefacts.
- **Subscription terms.** Driving a CLI programmatically must stay within each provider's terms. Mitigation: check each CLI's documented non-interactive mode.
- **Teaching loop never converges.** Mitigation: skip is always available (FR-11).

## Open questions

- None blocking approval. Deferred to design sessions with the owner, before the matching phase is built: what goes in each phase `prompt.md`, and how visuals work in teaching (FR-10).
