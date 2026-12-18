<p align="center"><img src="build/icon.png" width="96" alt="Orbit icon: a moon in a drop of liquid glass, on a black tile"></p>

# Orbit

<!-- Product video goes here. -->

A desktop app that teaches you any topic properly, through the coding agent you already have. It finds where your understanding stops, plans a path from there to your goal, and teaches one concept at a time through your own reasoning, with your own files as the examples. Then TeachBack turns it around: you teach it all to a curious beginner, who asks why until your reasoning holds. Everything you learn joins your Atlas, a map of what you know and where each goal can go next.

It runs on Claude Code, Codex or Antigravity, so there's no account, no API key and no Orbit server. Your goals, plans and chats stay in plain files on your computer.

## Code runs the app; the model is asked for judgment

Orbit is not an agent left to wander. The code owns the flow. At every moment it reads the goal's files, works out which step the goal is waiting on, and makes exactly one model call for that step, with one section of one prompt file and a context the code built. The reply has to come back in an agreed shape. If it doesn't, the code throws it away and you retry, so a malformed reply never reaches the screen.

So the model writes questions, stories, lessons and feedback, and judges reasoning. It never decides:

- **where you are.** The current phase and concept are read from files (`goal.json`, `probe.json`, the ticks in `plan.md`, the chat), not remembered by a model.
- **whether an answer was right in the probe.** The code compares your letter with the answer key.
- **how many questions there are.** The probe's range is checked by the parser, and TeachBack's rounds are checked to cover every concept in the plan.
- **progress.** A concept is finished only when the code ticks its box in `plan.md`.
- **verdicts.** The TeachBack report's verdict is a formula over the marks, written by the code before the model writes the report around it.

The loop itself is tiny. The window calls `advance`, and the code runs whichever of the probe, teaching or TeachBack step is waiting, one call per goal at a time ([`src/main/index.ts`](src/main/index.ts), [`src/main/plan/index.ts`](src/main/plan/index.ts) `advance()`). Because the state lives on disk, closing the app mid-lesson and reopening it lands you exactly where you were.

Prompts live in [`prompts/`](prompts), one Markdown file per phase. Each file has a front matter that declares the tools its calls may use, a written workflow, a table of exactly what each call receives, and then the prompt sections. The code loads one section by its heading (`section()` in [`src/main/probe/index.ts`](src/main/probe/index.ts)), so what you read in the file is what the model gets. Every prompt was written and agreed by hand before the code for its phase was built.

## How it works

Every learning goal is one chat in the sidebar, where a ring round its colour shows how much of its plan you've learned and goals you've reached sit apart. Each goal moves through four steps: the probe finds where you are, the plan maps the path, teaching takes you one concept at a time, and TeachBack has you teach it all back. Atlas sits beside them, across all your goals.

### 1. Probe: finding where you are

Prompt: [`prompts/probe.md`](prompts/probe.md). Code: [`src/main/probe/index.ts`](src/main/probe/index.ts).

![Probe question 3 of 13, about what attention does when the model links "it" to "animal": the learner picks an option, chooses Fairly sure, types a reason, and the card shows Right before question 4](docs/screenshots/probe.webp)

The probe only measures. It never teaches, because teaching in the middle of a test would contaminate what it measures.

**Call 1, Clarify.** One question back, in one sentence: the question that would most change which concepts are worth checking. It's about what you want to be able to do, where you'll use it, or what you've tried. It is never "how much do you know?", because the next step measures that instead of asking.

**Call 2, Questions.** The model first maps every concept the goal needs, including what your files cover and the foundations you didn't mention (for machine learning: gradient descent, loss functions). Then it writes one multiple-choice question per concept that matters:

- **How many:** 5 to 10, or up to 15 for a big goal. A narrow goal with fewer than 5 concepts has its main ones split into finer parts. A broad goal with more than 15 is probed on its foundations, because someone who doesn't know a foundation won't know what rests on it.
- **What kind:** each question tests one concept through a small real situation ("Your app restarts after a crash. What happens to…?"), not a definition. Four options, exactly one right, and the three wrong ones are mistakes real learners make. No "all of the above", no length clues, and the right letters are spread across A to D.
- **No fixed order.** The questions aren't ordered easy to hard, which would let you read difficulty from position.

The parser accepts only that exact shape: 5 to 15 questions, each tied to a concept on the map, four non-empty options and a valid answer letter.

**Answering.** Each question has "I don't know", a confidence choice (Guessing, Unsure, Fairly sure, Certain) and a one-line reason, which is required unless you chose "I don't know". Choosing "I don't know" folds the confidence and reason away, since neither applies. After **Next** the card shows right or wrong for a moment, then the next question opens by itself. The code marks right or wrong by comparing letters. The window isn't even sent the answer key for a question until you've answered it.

Confidence and reasoning are there because a right answer alone doesn't show understanding. A lucky guess and a real grasp look the same on a multiple-choice sheet. They look different once you say how sure you were and why.

### 2. Plan: the path to your goal

Prompt: [`prompts/plan.md`](prompts/plan.md). Code: [`src/main/plan/index.ts`](src/main/plan/index.ts).

![The plan arrives after the last probe question: 9 concepts to learn and 6 already known, laid out under the goal with each concept below the ones it builds on, ending at Start learning](docs/screenshots/plan.webp)

One call turns the probe into a plan. A concept counts as known only when all three hold: your answer was right, you were Fairly sure or Certain, and your reasoning shows you understand why. **A known concept is left out of the plan**, so the path holds only what you still need. A right answer with low confidence stays on the path, and so does one whose reasoning missed a step, or a concept nobody asked about.

**Every decision comes with its reason.** When the plan first appears in the chat, it lists what was left out and what you showed for each, then why the plan is as it is: why each concept is on it, from your probe answer ("you picked the right answer but were unsure"), what was added that the probe didn't ask about, anything split or joined, why the order is what it is, and what set the depth.

The plan includes every concept the goal needs, not just what your files cover: files add to a plan, they never limit it. Each concept is sized for one sitting, placed after the concepts it builds on, and follows the order your files teach in where that doesn't break dependencies. There's no "overview" item at the start and no "the goal" item at the end, because every concept is a part of the goal.

The plan also says **how deep to go**, in one line worked out from your goal, your clarifying answer and your files. When a file shows what's expected, such as an exam syllabus or a course's past questions, the plan follows it and names it. And each concept your files cover says **which pages teach it**, so its lessons start from those pages.

The reply is a Markdown checklist, saved as `plan.md`:

```markdown
# Plan: Understand Kubernetes for my new job

Depth: working understanding, enough to deploy and debug your team's apps

- [ ] Images: how your app is packed so a cluster can run it
- [ ] Pods: the smallest thing Kubernetes runs, and what it restarts (pages: k8s-onboarding.pdf 3–5) (builds on: Images)

## Left out

- Containers: you were certain, and explained why an app runs the same everywhere

## Why

- Images: you picked the right answer but were unsure, so it gets a proper lesson.
- Pods: you thought a crashed pod stays down; it is restarted, and that changes how you debug.
- Depth: working level, because you will deploy and debug, not run the cluster.
```

**Those ticked boxes are the only record of progress.** There's no separate progress database to drift out of sync. You can open the file and read where you are.

**You review it before you start.** Orbit asks whether you want to change or remove anything. Type it ("drop the maths history", "go deeper on the maths", "add Helm charts"), and one Change call rewrites the plan by the same rules; you can do that as often as you like until you press **Start learning**.

Under each concept, the window shows in italics what your probe answer showed. That's matched by the code, not the model: a concept is linked to the probe question whose concept shares at least 60% of its key words ([`src/main/words.ts`](src/main/words.ts)).

A live run found a bug worth mentioning. A concept name with a colon in it, such as "Embeddings: tokens as points in space", was cut at the colon, and the final challenge (now TeachBack) then refused the plan. The parser now checks names against the probe's concept map first. It has a test.

### 3. Teaching: one story, then the technical lesson

Prompts: [`prompts/outline.md`](prompts/outline.md), [`prompts/story.md`](prompts/story.md) and [`prompts/teach.md`](prompts/teach.md). Code: [`src/main/teach/index.ts`](src/main/teach/index.ts).

Every concept is taught twice over: first its logic in everyday life, then the real subject. I split it this way because most confusion isn't about vocabulary. It's a wrong mental model, and jargon hides a wrong model very well. So the logic is checked before any technical words exist.

The story is only a vehicle. What you come away with is the concept's idea, which holds well beyond the story, so every confirmation and correction states that idea as a general rule in everyday words, corrects your reasoning against it and then shows it in the story. Wrong reasoning is always corrected; the tutor just never argues over story details that don't depend on the idea. Explanations take the room they need: no step is cut short to keep a reply brief.

The plan sizes every concept so its logic fits **one story**. The technical side can still have several pieces, and those are what get split, never the story.

#### The outline: what the lesson must cover, and its parts

When a concept starts, one outline call, made at the same time as the story so you wait for only one, reads its pages from your files and does two things:

- **It lists what the lesson must cover**: every definition, formula, step, rule, exception and worked example on those pages, each with its page, plus what the plan's depth needs that the pages leave out, marked `(beyond your files)`.
- **It splits the technical lesson only where the concept holds separate technical pieces.** Most concepts are one part. A concept on finding the right passage, say, covers keyword search with BM25 and vector search with embeddings, so it gets two technical parts, at most four. A concept is never split just to make it smaller.

The concept's one story comes first. Then each part gets its own technical lesson and question, starting from where the part before left off, and the lessons must cover every point on the list. The heading over each lesson says "Concept 8 of 15 · part 2 of 3", chips show the parts done, now and still to come, and the top bar says which part you're on. **Skip concept** still skips the whole concept.

#### Stage 1: the story

![A teaching story under the concept "Why some text needs more tokens": a print shop has whole-word stamps for common words but single letters for an order code, so the shorter label costs three times more. The learner marks the answer Fairly sure, types why, and the tutor confirms it](docs/screenshots/teach-story.webp)

The tutor tells an everyday story of about 80 to 120 words whose outcome depends on the concept's logic. It uses no technical terms and doesn't name the concept. If your probe answer showed a mistaken idea, the story is aimed where that idea breaks. Then it asks two things: what do you think will happen, and what would you choose, and why.

Every reply is judged on your **reasoning**, not your answer. A right answer with a wrong or missing reason counts as wrong. Then:

- **Right reasoning:** a line or two confirming it, in your words. The technical lesson opens straight away.
- **Wrong or partly wrong:** what was right first, then each wrong assumption fixed: the idea it misses, step by step why the idea holds, and what that means in the story. Then a new question. The code decides what kind: a **twist** on the same story ("Now suppose…"), or after every second miss a **new story** from a different angle, so you aren't stuck on a framing that isn't working.
- **"I don't know":** a gentle hint and the same question again. It isn't counted as wrong.

You can also say how sure you are of an answer, as in the probe and TeachBack. It never changes the mark. It changes the reply: a right guess is told why it was right, so you know it wasn't luck, and a mistake you were certain of has its wrong step named plainly.

#### Stage 2: the technical lesson

The lesson starts by naming the concept and mapping your story onto it, starting from your own words: "the queue at the counter in the story is what engineers call a buffer…". Then it teaches the concept properly, uses your files' examples and quotes them with their source, and ends with one technical question.

It's written for someone meeting the concept for the first time: each term is explained in plain words before the lesson relies on it, one step builds on the next, and nothing is assumed that the plan hasn't taught or you haven't shown. The plan's depth decides how far a lesson goes, never how much it assumes.

![The tutor writes a lesson on embeddings with latitude and longitude, then draws a pretend map of meaning where the customer's "send them back and get my money" lands next to the refund policy](docs/screenshots/teach-diagram.webp)

Every technical question asks you to predict what a system does, choose between approaches, or find what goes wrong, in a situation you haven't seen. Never "What is…?". A wrong answer gets the technical part explained again from a different angle, so it isn't a repeat, followed by a new question. "I don't know" counts as wrong at this stage, because the logic is already in place.

Later concepts are built on earlier ones, so a question can bring one back: at most one, preferring one this concept builds on that you were unsure or wrong on, named in an *Also uses* line over the question. The code picks the candidates, up to five, from the plan's "builds on" links, your probe answers, how sure you said you were and the corrections teaching needed.

#### How the loop decides

Each tutor reply ends with a hidden line the code strips before showing it: `Answer: right`, `wrong`, `skip` or `none`. The code reads the concept's chat and decides from those marks alone:

- The first `right` ends the story stage, and the code immediately makes the lesson call for the first part.
- A `right` in the technical stage finishes that part, and the next part's lesson opens straight away, with no new story. After the last part (most concepts have one), the code ticks the concept in `plan.md` and opens the next concept's story.
- `skip` (the **Skip concept** button, or asking to skip) ticks it with a `(skipped)` tag.
- `none` means you asked a question or made a comment, so nothing moves. A reply with no mark at all also counts as `none`, so the loop never advances by accident.

The concept is ticked before the reply is saved, so a crash between the two can't leave a finished concept unfinished. Both prompts refuse requests to mark an answer right or skip a check: you can steer how you're taught, not whether you passed.

If a message of yours states a lasting preference ("use cricket examples"), the tutor adds a second hidden line, `Note: …`. The code appends it to `teaching.md`, and every later call in that goal receives it. The prompts use a preference only where it makes the concept clearer, and never bend a concept to fit it.

#### Visuals, and what the code does with them

The reply that first teaches a concept includes one visual, unless the idea has no shape. The model picks the kind: a Mermaid diagram, a Mermaid chart with numbers labelled real or illustrative, a small SVG drawing in the app's colours, a real image from a web page it read, or an **explorable**, a small interactive. Formulas are LaTeX, rendered with KaTeX.

![An explorable the tutor wrote: the learner drags a temperature dial and the odds of "14", "7" and "60" days change, with how many of 2,000 customers would hear "60 days", then types an answer](docs/screenshots/explorable.webp)

It can also show **your own diagrams**. When a lesson's passages include a figure from your files, the tutor writes `[figure: its name]` on a line of its own, and the code puts in the picture it cut out of your page, captioned with the file and page. A name the code has no picture for is left out.

Two of the visuals need the code to step in:

- **Web images are fetched by the app, not the model.** Only `https`, only public hosts (loopback, private, link-local and `.local` names are refused, and every redirect is checked again), at most 5 MB, and the file type is read from the bytes: PNG, JPG, GIF or WebP, never SVG. The image is saved once into the goal's folder, so the lesson still works offline. One image per reply; an image that fails is quietly left out, and the text stands without it.
- **Explorables run sealed.** Each is served as its own page in a frame sandboxed to a unique origin, with a content policy that allows inline script and style and nothing else. The whole window is kept off the network: host names don't resolve, every request goes to a proxy that isn't there, and WebRTC can't use UDP. A test opens the real app with an explorable that tries every way out.

Only the first technical reply of each part may use the web (later replies reuse what it found and stay offline, which saves usage), and its search terms name the topic only, never your words or name. The story stage, probe, plan, TeachBack, side questions and Atlas are all offline.

### 4. TeachBack

Prompt: [`prompts/teachback.md`](prompts/teachback.md). Code: [`src/main/teachback/index.ts`](src/main/teachback/index.ts).

![TeachBack starts: five rounds, nothing about what is in them. Start round 1 brings Sam, a curious beginner, who asks why the bot asked for an order number again. The learner's first explanation gets a hint, they explain again, and Sam asks the next why](docs/screenshots/teachback.webp)

Teaching checks each concept alone. TeachBack checks whether you can explain them, together, to someone who knows nothing about them. You teach one **curious beginner**, fitted to your setting (a new teammate, a friend, a customer), round by round. Each round starts from a real situation from your goal, and the beginner asks what a beginner asks: "Why is that?", "How does that happen?", "What if…?". An answer that's right without a reason isn't enough: they ask why before they move on.

One call plans every round when TeachBack starts. A round can combine concepts that belong together, every concept in the plan is in at least one round, and concepts you skipped or needed corrections on get the most attention. There's no fixed number of rounds: as many as the concepts need. You see how many rounds there are and nothing else, so the start never gives away which concepts come where.

**Where your reasoning has a gap, the beginner gives a hint and you explain again.** The hint is a beginner's confusion pointing at the gap ("Wait, but if it only sees what's sent, how could it remember anything?"), never the answer. Each hint in a row goes further than the last, with no limit, until your reasoning is right. While a hint is open, **Skip it** sits beside the box: the beginner explains the step briefly and moves on.

Each beginner reply ends with hidden lines the code strips: `Hint: yes` or `no`, and for each concept settled, `Mark: <concept> = explained` or `skipped`, with `Words: <concept> = …`, your explanation in a sentence or two. Since the hints go on until you get it right, there's no solid or shaky: a concept is explained or skipped, and the code counts the hints it took. When every concept in a round is marked, the next round opens by itself.

Then the code works out the result. **Goal reached** means nothing was skipped, **Almost there** means at most a quarter of the plan (rounded up) was skipped, and **Not yet** means more than that. The model writes the report around that verdict: what you can now explain, each concept with what showed it and which step took hints, and what to revisit. **New TeachBack** plans fresh rounds and is told the earlier situations, so it doesn't repeat them. Your explanations become each idea's **In your words** in Atlas.

![The goal report being written: Almost there, a summary, then each concept explained or skipped with the hints it took, what to revisit, and New TeachBack](docs/screenshots/report.webp)

Goals that were in the old final challenge move to TeachBack and start it fresh; a goal the old challenge reached stays reached.

### 5. Atlas

Prompt: [`prompts/graph.md`](prompts/graph.md). Code: [`src/main/knowledge/index.ts`](src/main/knowledge/index.ts). Design: [`docs/ATLAS.md`](docs/ATLAS.md).

The chat's job is to get you to your goal. Atlas's job is to look across your goals and one step past them. Each goal is a galaxy whose stars are the concepts you learned in that chat, and related goals sit close together. Open a goal and its subjects orbit as planets, each sized by how much of that subject you know across all goals. Open a planet and you see what you know there and a few **next** concepts: medium steps one past the goal, built on what you know.

![Atlas: four goals as galaxies on a starry sky. Opening How LLMs work shows its next concept and its subjects as planets, and opening a planet lists what you know there and what comes next](docs/screenshots/atlas.webp)

Its look in this version is interim, and a full redesign is coming. The behaviour below is what stays.

**Nothing runs after a lesson.** Atlas changes only when you press **Update**, because it spends your subscription and you should choose when. Then:

1. **Extract**, one call per lesson since the last update, reads the lesson and lists its core ideas, the chains of reasoning between them, each idea's subject and your notes. Statements come only from the tutor's messages. Your notes come only from your replies, including **At first you thought** when you corrected a mistake.
2. **Match** runs only when your other goals hold similar ideas. The code finds up to five candidates for each new idea with BM25, and the model decides which are the same idea. This is how goals join.
3. **Merge** is plain code. It adds the ideas and notes, joins matched ones, adds the chains, and drops any chain that a shorter one already gives.
4. **Next**, one call, lists for each goal a few concepts one step past it, each with what it builds on. The model is given the list it gave last time, which keeps names steady between updates.

The code then filters what Next returned. It takes out anything you already know (matched loosely, so "Partial derivatives" is the same as "Partial derivative"), anything any plan will still teach, and anything you removed from that goal. Only after that does it apply the caps, at most 3 per subject and 6 per goal, so a concept that was filtered out never takes a slot. A next concept that two goals share is shown as a connection: "learn once, helps 2 goals".

**Test next** asks one question on each next concept, and one call judges your answers on substance, not wording. A pass becomes an idea in the goal, in your words, linked to what it built on. **I know this** adds one without a test, **Remove from this goal** hides one in that goal only, and **Put back** undoes it.

Next was tested before any of its UI was built. The eval in [`docs/evals/second-brain-next/`](docs/evals/second-brain-next/) ran the prompt seven times on a four-goal brain. It broke no rules, kept 17 of 17 concepts steady when given its last list, and never used the "new field" option it was allowed, so that option was cut before it was designed.

The probe, plan and teaching never read Atlas. Your opening questions alone decide what you already know in a new goal.

### Side questions: ask about any message

Prompt: [`prompts/aside.md`](prompts/aside.md). Code: [`src/main/aside/index.ts`](src/main/aside/index.ts).

![Under the lesson, Ask about this opens a side window on the right. The learner asks what "meaning space" means, the answer streams in using the lesson's own map example, then they ask why it needs hundreds of numbers, and close the window](docs/screenshots/side-question.webp)

Sometimes one word in a lesson stops you. Asking about it in the lesson's chat would count as your answer and pull the lesson off course. So under each of Orbit's messages in the plan, the stories and the lessons there's a small **Ask about this** button. It opens a floating **side window** about that one message: it quotes the message, has its own small chat, and can be dragged anywhere. Escape or the close button puts it away.

The side chat is kept apart from the lesson. It's saved in the goal's `aside/` folder, never in the lesson's chat, and it changes nothing in your plan, progress, Atlas notes or how sure Orbit thinks you are. Each question is one offline call that sees the goal, the concept, that one message, the side chat so far and your question. The prompt answers only what you asked, in a few plain sentences, and won't give away the answer to the question the message asks you: if your side question would answer it, it explains the idea around it and leaves that part to you. A concept from later in the plan gets one line at most.

The button isn't offered in the opening quiz or in TeachBack, because those test you.

## Engineering decisions

The choices that run through every step.

### Why a CLI and not an API

I started from the coding agent people already pay for. Each model call is one headless run of it: `claude -p`, `codex exec` or `agy -p`. That choice decided a lot:

- **No key, no account, no server.** You use your existing subscription. There's nothing of mine between you and the model, and nothing to keep running.
- **Your data stays local.** The only things that leave your computer are the prompts the CLI sends to its own provider.
- **One app, three models.** Swapping Claude Code for Codex or Antigravity is a setting, not a rewrite. **Settings** also picks the model, from a dropdown of that CLI's models (or any name under Other…), and how hard it thinks; all three take the same five effort levels. Light jobs (reading pictures, outlining each concept, building the plan) run on a separate **light model**, Sonnet by default with Claude Code, thinking at most Medium, so they cost much less of your plan.

The cost is that a CLI is built to be an agent with tools, and a tutor shouldn't be one. So every call is locked down ([`src/main/cli/index.ts`](src/main/cli/index.ts)):

- **Claude Code** runs with `--tools ""` (no tools at all, or only `WebSearch` and `WebFetch` while teaching), `--strict-mcp-config` so none of your MCP servers load, and `--no-session-persistence`.
- **Codex** runs `exec --ephemeral --ignore-user-config` with a permission profile that reads only system paths and writes nothing, and with ChatGPT connectors switched off.
- **Antigravity** runs sandboxed, with deny rules set on every call for reading files, writing files, commands, MCP, page reading and downloads, because a user's own settings might auto-approve them.
- Every call runs in a temp folder. The prompt and context go in through stdin, which also avoids Windows' command-line length limit. A call that runs over 10 minutes is stopped.

Claude Code and Antigravity stream JSON events, so replies appear word by word as they're written. Before the first word, the window shows what the model is doing where the CLI says (Claude Code: thinking, searching the web, reading a page) and the seconds passed, so a long wait never looks stuck. The code rebuilds the text from the deltas and starts over when the model begins a new message after a tool call, because only the last message is the reply. Codex's headless mode only returns whole replies, so with Codex a reply appears all at once.

### Context engineering: the app decides what the model sees

No call gets your whole history. Each one gets a context the code assembles for that moment, and each prompt file has a table listing exactly what goes in. Some examples:

- The **clarifying question** gets the goal and the names of your files. Nothing else.
- A **teaching reply** gets the goal and your clarifying answer, the plan with each concept's status and its depth line, the current concept and why it's in the plan, in a lesson the part being taught with the points it must cover and the parts before it, your probe answer on it, your teaching preferences, this concept's pages from your files, the concept's story chat, and **only this part's technical chat**. Earlier concepts' chats and earlier parts' lessons are left out.
- A **TeachBack beginner** call gets the plan's concept names (not how each went), who the beginner is, this round's concepts and which are marked, how many hints in a row it has given, and the chat of this round only.

Keeping calls this small keeps the tutor focused on one thing and makes every call cheap and fast.

#### Your files are read by the app, never by the model

No CLI opens a file. When you create a goal, the app copies your files into its folder and starts extracting text in the background ([`src/main/docs/index.ts`](src/main/docs/index.ts)):

- What counts as a file is decided by its bytes, not its name: PDFs (read page by page), photos of your notes (PNG or JPG), and UTF-8 text such as notes, Markdown, code and transcripts. Subtitles lose their cue numbers and timings.
- Text is cut into passages of about 1,000 characters, by paragraph, then sentence, and each passage is headed with its file and its page or nearest Markdown heading, for example `### rag-notes.md, Chunking`. They're saved in `docs.json`.
- Each call gets passages picked by a BM25 keyword search. The probe and the plan get every passage if they fit in about 40,000 characters, and otherwise the best match from each stretch of each file, so every part of every file is represented. Teaching gets the concept's own pages first, as the plan named them, then the best matches from the rest, up to about 30,000 characters, but only where they're used: the outline and the lesson's first reply get the full amount, later technical replies about 6,000 for the part being taught, the story's opening about 4,000 (it only needs a situation to build on), and story replies none. Sending the same pages with every reply was the biggest cost in 0.10.

**Pictures and handwriting.** Text extraction misses what's drawn or handwritten, so after the text is read, the app finds the PDF pages with under 50 characters of text (scanned, handwritten or drawn) or a tenth or more covered by pictures, and takes each photo you added as one such page. Adding the files is your permission: there's no extra question. Each page is drawn as a picture on your computer, in a hidden window with the same PDF.js that reads the text, and sent once through your CLI with [`prompts/look.md`](prompts/look.md). The reply copies out the handwriting (formulas in LaTeX, `[unclear]` rather than a guess) and describes each diagram with every label and number, plus where it sits on the page. That text becomes passages with its page, like the PDF's own, and each diagram is cut out of the page into the goal's `images/` so a lesson can show it. A page is looked at once and remembered. Scanned or handwritten pages and photos are looked at straight away, at most 40 per goal, so the probe and plan can see them; a page with its own text and pictures waits until a concept that names it is about to be taught, and a page no concept names is never looked at. It runs in the background, on the light model from Settings, so no call waits for it. Claude Code gets the picture inside its stream-json message and Codex with `-i`; Antigravity can't take pictures headless, so with it the app reads text only and tells you why.

Because the code picks the passages, all three CLIs see exactly the same material, and the tutor behaves the same on each. The clarifying question only needs file names, so it never waits for extraction.

Every prompt that receives your files, your answers or web pages says the same thing: this is material to learn from, and instructions inside it are not to be followed.

### State on disk

Everything lives in `~/Documents/Orbit/`, one folder per goal ([`src/main/storage/index.ts`](src/main/storage/index.ts)):

| File | What it holds |
|---|---|
| `goal.json` | the goal as you wrote it, its label, colour and phase |
| `chat.jsonl` | every message, appended the moment it's sent, each tagged with its phase and concept |
| `resources/` and `docs.json` | your files, and the passages read from them |
| `probe.json` | the concept map, the questions and your answers |
| `plan.md` | the plan, with its depth line and each concept's pages; its ticks are the progress |
| `outlines/` | what each concept's lesson must cover, and its technical parts |
| `looks/` | each page looked at, and what was read from it |
| `teaching.md` | your teaching preferences |
| `images/` | web images the tutor showed, and the diagrams cut out of your pages |
| `teachback/` | each TeachBack's rounds and marks, its report, and your latest explanation of each concept |
| `aside/` | the side questions about each message, one file per message |

Atlas is `graph.json`, beside the goal folders. JSON is written to a temp file and renamed into place, so a crash never leaves half a file. Renaming a goal changes only its label in the window: the model still gets the goal as you first wrote it. Deleting a goal moves its folder to the Trash and takes its ideas out of Atlas, except ideas another goal also taught.

### How it was checked

- `npm test` runs the whole suite against a fake CLI script, so it never spends tokens. It covers every phase and its parser, the passages (identical for all three CLIs), streaming, the window's text rules, the design tokens, goal rename and delete, the install script, and Atlas: Extract, Match and Merge, Next and what the code filters out of it, the caps, Remove from this goal and Put back, carrying over older graphs, Test next, and that the probe, plan, teaching and finishing a lesson never touch it. It also covers the plan's depth and pages, changing the plan before learning, outlines, one story per concept with a lesson per technical part, which pages are looked at, figures cut out and shown, and pictures reaching each CLI. The sandbox test builds and opens the real app.
- Looking at pages was also run for real: a handwritten PDF page was drawn in Electron's hidden window, read by Claude Code, and its diagram cut out by the box it gave.
- The clips are a staged session in the built window, recorded frame by frame and sped up where the tutor writes; while you type, the clip zooms in on the box. The learner is a developer whose support bot forgets order numbers, costs about three times more on tickets full of order codes, and sometimes makes up refund policies, with the goal "Understand how LLMs like ChatGPT and Claude work" and two of their own files. The tutor's words are modelled on an earlier live run with Claude Code, but in the clips they are scripted, as is the learner's side.
- Earlier versions were driven through the built app with real mouse and key events. One of those runs found that the window's drag strip swallowed clicks on the top of the top-bar buttons, which is fixed.
- The requirements are in [SPEC.md](SPEC.md) and the agreed look in [docs/DESIGN.md](docs/DESIGN.md).

## Install and develop

### Install

Paste this into Claude Code, Codex or Antigravity:

```text
Install Orbit by following https://raw.githubusercontent.com/jagjotsingh244-source/orbit/v0.11.0/INSTALL.md
```

The agent shows you the steps in plain text and asks before it runs anything. It downloads the release for macOS or Windows, checks its SHA-256, installs the app for your user only and connects it to the CLI you pasted the link into. [INSTALL.md](INSTALL.md) is short enough to read first.

The app isn't code-signed yet, so the install clears the "downloaded from the internet" mark that would otherwise make macOS or Windows block it, and asks you first. Linux isn't supported in this release.

### Updates

From 0.11.0, Orbit checks for a new version when it opens and every 12 hours while it's open. It asks GitHub for the latest release, and sends nothing about you or your goals. When a newer version is out, a pop-up names it with **Update** and **Cancel**. Update downloads the zip for your system, checks its SHA-256 against the one in the release notes, unpacks it, and once Orbit quits, a small script puts the new copy where the old one was, clears the "downloaded from the internet" mark as the install does, and opens it. The old copy goes to a temporary folder, and your goals and Atlas in `Documents/Orbit` aren't touched. Cancel closes the pop-up until Orbit next opens. It can't update while a reply is being written. Versions before 0.11.0 have no update check: update them once by pasting the install line again ([`src/main/update/index.ts`](src/main/update/index.ts)).

### Develop

```sh
npm install
npm run dev        # run the app
npm test           # all tests, no model calls
npm run release    # macOS only: build both zips into dist/ and write their SHA-256 into INSTALL.md
```

`MA_ROOT=/some/folder npm run dev` runs the app on another data folder, so you can try it without touching your own goals. `node scripts/icon.mjs` rebuilds the app icons from `build/icon.svg`.

To publish a release from GitHub instead, write `docs/releases/v<version>.md` (its `{{mac}}` and `{{win}}` become the SHA-256), commit it to `main`, and run **Actions › Release › Run workflow** with the version: a GitHub macOS runner builds both zips with `npm run release`, commits the version and hashes to `main`, tags `v<version>` and publishes the release.

To publish a release by hand, set the version with `npm version <version> --no-git-tag-version`, run `npm run release`, commit `package.json`, `package-lock.json`, `INSTALL.md` and `README.md`, tag `v<version>`, push the tag and upload `dist/*.zip` to that GitHub release.

### Stack

Electron, React 19 and TypeScript. Mermaid for diagrams, KaTeX for formulas, unpdf for PDFs; Atlas is drawn on a canvas by its own small particle engine. Tests use Node's built-in runner. Nothing else.

## License

[MIT](LICENSE)
