# Master Anything

A desktop app that helps one person master any topic. It finds where your understanding ends, builds an ordered plan to your goal, and teaches each concept through your own reasoning until you actually understand it.

It runs on the coding-agent CLI you already have (Claude Code, Codex or Antigravity), so there is no account, no API key and no Master Anything server. Your goals, plans and chats stay in plain files on your computer.

## Install

Paste this into Claude Code, Codex or Antigravity:

```text
Install Master Anything by following https://raw.githubusercontent.com/jagjotsingh244-source/master-anything/v0.1.0/INSTALL.md
```

The agent shows you the install steps in plain text and asks before it runs anything. It then downloads the release for macOS or Windows, checks its SHA-256, installs the app for your user only and connects it to the CLI you pasted the link into. You can read [INSTALL.md](INSTALL.md) first to see exactly what it does.

The app is not code-signed yet, so the install clears the "downloaded from the internet" mark that would otherwise make macOS or Windows block it. It asks you before doing this. Linux is not supported in release 1.

## How it works

Each learning goal is one chat in the sidebar. It goes through four phases, and each phase has its own prompt in [`prompts/`](prompts):

1. **Probe** ([`probe.md`](prompts/probe.md)). You say what you want to master and can add your own files. The model asks one clarifying question, then 5 to 10 multiple-choice questions. Each one has an "I don't know" option, a confidence slider and a box for your reasoning, so it measures understanding, not lucky guesses.
2. **Plan** ([`plan.md`](prompts/plan.md)). From the probe, the model writes `plan.md`, a checklist of every concept your goal needs, each placed after the ones it builds on. A concept is skipped only if your answer was right, you were fairly sure and your reasoning was sound.
3. **Teach** ([`teach.md`](prompts/teach.md)). Each concept opens with a short everyday story and a question such as "What do you think will happen?" The tutor then builds on your answer and corrects it in a loop until your reasoning is right, or until you skip. It uses a picture, a diagram or a web source when that explains better than words.
4. **Final challenge** ([`final.md`](prompts/final.md)). A few short case studies set in your goal, each needing several concepts together. The last one asks how you would now tackle your real goal. You get feedback on each answer and a verdict on whether you reached your goal, with the concepts to revisit.

Everything is saved after every message, so closing the app and reopening it resumes exactly where you were. Files live in `~/Documents/Master Anything/`, one folder per goal (`goal.json`, `chat.jsonl`, `plan.md`, `resources/`).

## Design choices

- **Your CLI is the model.** Each model call is one headless CLI run (`claude -p`, `codex exec`, `agy -p`) on your existing subscription. The app has no model of its own and no API key mode.
- **The app owns the context.** Every call gets only what the app chooses: the current concept's chat plus a short summary of plan progress, not your whole history. That keeps calls small and the tutor focused.
- **Locked-down calls.** A call may read only that goal's folder, never writes files or runs commands, and loads none of your own connectors or settings. Only teaching may use the web, and its search terms name the topic only, never your words or name.
- **Understanding over recall.** Probe questions carry confidence and reasoning. Teaching asks you to predict or decide, never to recite definitions, and the final challenge uses new situations rather than reworded lessons.
- **Prompts agreed before code.** Each phase's prompt was written and agreed by hand before that phase was built, and each one declares the tools its calls may use.
- **Plain files.** Plans are Markdown and state is JSON, so you can read, back up or delete everything without the app.
- **Install you can read.** One pasted link, readable steps, consent first, a download pinned to a release tag and checked against its SHA-256, and no admin rights. Releases are plain zips rather than installers, so an agent can install them without clicking through dialogs.
- **Small stack.** Electron, React and TypeScript, with tests on Node's built-in runner and a fake CLI script, so running the tests spends no subscription tokens.

## Develop

```sh
npm install
npm run dev        # run the app
npm test           # all tests, no model calls
npm run release    # macOS only: build both zips into dist/ and write their SHA-256 into INSTALL.md
```

To publish a release, run `npm run release`, commit `INSTALL.md` and `README.md`, tag `v<version>`, push the tag and upload `dist/*.zip` to that GitHub release. The requirements are in [SPEC.md](SPEC.md) and the agreed UI design is in [docs/DESIGN.md](docs/DESIGN.md).

## Credits

The idea of a learning harness that runs inside a coding agent was inspired by [learnharness](https://github.com/amosblomqvist/learnharness). That project is AGPL-licensed, so it was used for ideas only: no code or prompt text was copied from it.
