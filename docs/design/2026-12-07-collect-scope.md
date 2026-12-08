---
title: What a collected phrase keeps is what the learner highlighted
type: [bug, ux]
status: wip
---

# What a collected phrase keeps is what the learner highlighted

## Problem

Collecting on `/collect`, the learner highlights words and the explain call (`server/notebook/collect.ts`) writes the
phrase the notebook keeps. Its rule told the model to extend a highlight "to the whole natural unit … the verb with its
usual object or preposition", and it did so with whatever the passage had around it: "the backlash" became "respond to
the backlash", "cringe" "make someone cringe", "free pass" "give someone a free pass". The learner meant the word. The
entry was then wrong twice over: its title, and its example's `<m>` span, which is what review blanks.

In production (the readings of learners who help improve Libiamo), every entry the learner deleted again was such an
extension.

## Probe

`cases/collect-probe/probe.ts` (git-ignored; the production readings it read are not in the repository) runs the explain
prompt on the recommended setup (`~anthropic/claude-haiku-latest`, effort low), three samples each, over the production
highlights and made-up ones in three groups. Judged by hand:

| | current rule | scoped rule |
|---|---|---|
| a word that stands on its own beside a collocate (18) | ≈ 8/54 | 54/54 |
| a piece of an idiom or phrasal verb ("the choir", "fell", "pisses", "straw") (18) | 51/54 | 53/54 |
| the whole collocation highlighted, not to be cut down (5) | 15/15 | 14/15 |

The scoped rule's examples avoid the probe's words. Without its "made me shiver" example, "cringe" slipped back to
"make someone cringe" once in three, so the example stays: it teaches the causative pattern, not an answer. The
collocations still reach the learner, in the example ("The company faced a backlash…").

## Decision

1. **The rule.** The phrase is the highlight in its dictionary form. It is extended only where the highlighted words do not
   carry their meaning on their own, to the rest of the idiom or phrasal verb. Words that merely go well with it are
   never added.
2. **Other ways to keep it.** The same call returns `scopes`: up to three other ways to note it down (the pattern it is
   used in, the longer unit, the highlight alone). They are kept in `note.scopes`, so a reading opened again still
   offers them, and the ↻ menu on each card of `/collect` lists them under the phrase kept. "Explain again" keeps the
   phrase and asks for a fresh reply.
3. **Filled in again where it is.** A choice sends the highlight with its entry's id and `keep`. The explain endpoint
   fills that entry in again (`refileCollected`): what it says changes; where it was read, its review card and its marks
   stay. The way it was kept before joins the ones offered, so a choice can be undone. If that fails, the card keeps
   what it said.

Highlights in a scenario's text have no card to show choices on. They get the rule and their scopes are stored.

Left out: typing a way of one's own (the notebook's editor does that), and a separate "pattern" line on the card.
