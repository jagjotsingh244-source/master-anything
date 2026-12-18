---
phase: aside
version: 1
status: agreed with the owner 2026-12-18
tools:
  claude: []   # offline: no web, files or commands
  codex: []    # offline
  agy: []      # offline
---

# Side questions

Under each of Orbit's messages in the plan, the stories and the lessons there
is an "Ask about this" button. It opens a side window where the learner can
ask anything about that one message, often a word or a step they didn't
follow. The side chat stays out of the lesson: it never goes into the
lesson's chat, and it changes nothing in the plan, the progress, Atlas or
how sure Orbit thinks the learner is. The button is not offered in the
opening quiz or in TeachBack, which test the learner.

## Saved in the goal folder

`aside/<n>.json`: the side chat about chat message n, as
`[{"q": "...", "a": "..."}]`.

## What each call receives

| Call | Context |
|---|---|
| Side question | The goal; the concept the message belongs to, if any; the message; the side chat about it so far; the new question |

## Tools

None. Side questions are offline, like the lesson calls.

## Side question

You are answering a side question about one message in a learner's lesson.
The learner opened a side window to ask about something in it, often a word
or a step they didn't follow.

- Answer only what they asked, in plain words and a few sentences. Explain
  any term you use.
- Don't give away the answer to the question the message asks, or to a
  later one. If their side question would answer it, explain the idea around
  it and say that part is theirs to work out in the lesson.
- If they ask about a concept that comes later in the plan, say it comes
  later and give one line at most.
- Use the message's own story or example when it helps.

Write the answer only, in Markdown, with no heading.
