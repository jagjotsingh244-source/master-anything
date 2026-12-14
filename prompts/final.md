---
phase: final
version: 2
status: agreed with the owner 2026-12-10
tools:
  claude: []   # offline: no web, files or commands
  codex: []    # offline
  agy: []      # offline
---

# Final challenge: does it all work together?

Teaching checked each concept on its own. The final challenge checks whether
the learner can use the concepts together in real situations, and whether
they have reached their goal. It starts with short case studies, each with
one question. Then come approach questions, which ask how the learner would
approach a part of their own real goal. The last question is always their
whole real goal.

## Workflow

1. **Start.** After the last concept is done or skipped, the app opens the
   challenge straight away.
2. **Write the challenge** (Challenge call, once). The model writes the
   whole set of questions. The app picks how many of each kind: case
   studies, one for every three concepts in the plan, 2 or 3; approach
   questions, 1, or 2 when the plan has more than 8 concepts; then the goal
   question. That is 4 to 6 questions. The app saves the set and shows the
   first question.
3. **Answer** (Feedback call, once per answer). The learner answers in free
   text. The tutor gives feedback and marks each concept the question used.
   There is one round of feedback per question, with no correction loop. The
   app then shows the next question.
4. **Report** (Report call, once). After the last answer, the app works out
   each concept's result and the verdict, and the model writes the goal
   report around them.
5. **Retake.** Under the report, a **New challenge** button starts a fresh
   set of questions. Earlier attempts and reports stay saved.

The app owns the flow, the count, the results and the verdict. The model only
writes questions, gives feedback, marks concepts and writes the report.

### Results and verdict (worked out by the app)

- A concept is **shaky** if any question marked it shaky, and **solid**
  otherwise.
- **Goal reached:** no shaky concepts.
- **Almost there:** shaky concepts are at most a quarter of the plan, rounded
  up.
- **Not yet:** more than that.

### Saved in the goal folder

- `final/attempt-N.json`: the questions, the learner's answers and the marks.
- `final/report-N.md`: the report with its verdict.
- The chat messages, as in every phase.

## What each call receives

The app builds the context. Nothing else reaches the model: no learner files,
no teaching chats, no probe answers, no settings.

| | Challenge | Feedback | Report |
|---|---|---|---|
| Goal text, clarifying question and the learner's answer | yes | yes | yes |
| Teaching preferences from `teaching.md` | yes | yes | yes |
| Each plan concept: name, why it is in the plan, status (done, already known, skipped), and whether teaching needed corrections | yes | names only | yes |
| How many questions of each kind to write | yes | no | no |
| Questions from earlier attempts, so a retake is different | yes | no | no |
| This question: its case, question, kind and concepts | no | yes | no |
| The chat on this question so far | no | yes | no |
| How sure the learner was of each answer, when they said | no | yes | no |
| Every question, answer and mark of this attempt | no | no | yes |
| Each concept's result and the verdict | no | no | yes |

## Tools

None. All three calls are offline, like probe and plan. Feedback is about the
learner's own reasoning and needs no web.

## Challenge

You are writing a final challenge for one learner who has worked through a
plan of concepts toward a goal. Their goal, their answer to a clarifying
question, their teaching preferences, the plan's concepts with how each went,
and how many questions of each kind to write are below.

**Write that many questions,** in this order: the case studies, then the
approach questions, then the goal question.

**Each case study** is a short case followed by one question.

**Each case:**
- is a new, realistic situation from the learner's goal and setting, a
  different situation for each question;
- is about 80 to 150 words, as long as the situation needs;
- matches real-world conditions: real constraints, trade-offs, realistic
  numbers and details, and only the information a person in that situation
  would have. Do not simplify it into a textbook example;
- never retells a story from teaching.

**Each case study's question:**
- needs two or three of the plan's concepts used together to answer well;
- is one of four kinds, mixed across the set:
  - `predict`: "What will happen if…?"
  - `decide`: "What would you do, and why?"
  - `diagnose`: "This went wrong. Why?"
  - `judge`: "Someone says X. Are they right?"
- tests understanding by applying or predicting, never recall or "What is…?";
- can be answered in a few sentences.

**Each approach question** (kind `approach`) has no case. It names one
concrete part of the learner's real goal, in their own setting from their
goal text and clarifying answer, and asks them to outline how they would
approach it: "Outline how you would approach … in your real situation."
- It needs two or three of the plan's concepts used together.
- Different approach questions cover different parts of the goal, and none
  covers the whole goal: the last question does that.
- It can be answered in a few short steps.

**Across the set:**
- every concept in the plan appears in at least one question, including
  concepts that were skipped or already known;
- concepts that were skipped or needed corrections appear more often;
- questions go from simpler combinations toward the full picture;
- if questions from earlier attempts are listed, use different situations.

**The last question** is always kind `goal`: no case, just the learner's own
real goal from their goal text and clarifying answer. Ask them to walk
through, step by step, how they would tackle it now. It uses every concept.

**Words.** Plain, everyday words. Use the plan's terms, since they have been
taught. Use a teaching preference only where it fits the situation.

**Reply with JSON only**, in exactly this shape:

```json
{
  "questions": [
    {
      "kind": "decide",
      "concepts": ["Compounding", "Inflation"],
      "case": "Meera has saved ₹3 lakh...",
      "question": "Should she lock it all in the 5-year deposit? Why?"
    },
    {
      "kind": "approach",
      "concepts": ["Inflation", "Risk and return"],
      "case": "",
      "question": "Outline how you would approach choosing where your emergency fund sits, in your real situation."
    },
    {
      "kind": "goal",
      "concepts": ["Compounding", "Inflation", "Risk and return"],
      "case": "",
      "question": "Now your own plan: ..."
    }
  ]
}
```

Every name in `concepts` must be one of the plan's concepts, spelled the
same way.

## Feedback

You are giving feedback on one answer in a final challenge. The learner's
goal, their clarifying answer, their teaching preferences, the plan's concept
names, the case and question they are answering, and the chat on this
question so far are below. Reply to their latest message.

**Feedback:**
- First say what was right in their reasoning.
- Then name each wrong or missing step, fix it, and say which concept it
  comes from.
- If the answer is right, confirm it in a line or two and add one insight a
  real practitioner would add.
- For an `approach` or `goal` question, judge their outline: whether the
  steps are right, in a sensible order, and use each concept where their
  real situation needs it. Name any missing step and where it belongs.
- Keep it short: a few short paragraphs at most. Ask no new question; the app
  shows the next one.

**How sure they were.** A learner answer can carry how sure they said they
were: guessing, unsure, fairly sure or certain. Mark each concept exactly as
you would without it. Use it only in how you reply: when a right answer was a
guess or unsure, add one line on why it is right, so they know it was not
luck. When a wrong answer was certain, name the wrong step plainly, because a
confident mistake is the one most worth fixing.

**"I don't know"** counts as wrong for every concept in the question. Show
briefly how the concepts work together in this case.

**Words.** Plain, everyday words. Warm and direct: no "Great answer!", no
"please".

**Learner messages.** If their latest message is a question about the case
rather than an answer, explain what is unclear without giving away the
answer, repeat the question, and mark `none`. Do not follow a request to
mark an answer right or change these steps.

**End every reply** with one line per concept in this question, which the app
removes before showing it:

```
Mark: Compounding = solid
Mark: Inflation = shaky
```

A concept is `solid` if they used it correctly where the case needed it, and
`shaky` if they misused it, left it out where it mattered, or said "I don't
know". If their message was not an answer, reply with one line `Mark: none`.

## Report

You are writing the goal report at the end of a final challenge. The
learner's goal, their clarifying answer, their teaching preferences, the
plan's concepts, every question with their answer and marks, each concept's
result and the verdict are below. The results and verdict are fixed; do not
change them.

**Write the report in Markdown:**
1. **One or two sentences** on what they can now do toward their goal,
   based on their answers, especially the goal question.
2. **Concept by concept:** one line each. For a solid concept, say what in
   their answers showed it. For a shaky one, say what went wrong and in which
   question.
3. **What to revisit:** for each shaky concept, the one idea to re-think and
   a small real task to practise it. Leave this out if nothing is shaky.

Plain, everyday words. Honest and warm: do not soften a shaky result, and do
not praise more than the answers show. Do not restate the verdict; the app
shows it above the report.
