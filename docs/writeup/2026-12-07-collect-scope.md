---
title: Collected phrases keep what was highlighted, with other ways to keep them under ↻
related-design: docs/design/2026-12-07-collect-scope.md
---

# Collected phrases keep what was highlighted

Collecting used to stretch a highlight with whatever the passage had around it: "the backlash" was kept as "respond to
the backlash", "cringe" as "make someone cringe". Now the phrase is the highlight in its dictionary form. It grows only
to finish an idiom or phrasal verb the highlight is part of ("the choir" → "preach to the choir", "fell" → "fall through").
Run on the recommended model over production highlights and made-up ones, three samples each, the new rule kept every
standalone word as highlighted (54/54, from about 8/54) and still finished 53 of 54 idiom pieces (51/54 before).

The explain call now also returns `scopes`: a few other ways to note the phrase down, such as the pattern it is used in
or the longer unit. They are stored in `note.scopes` (migration `0002_collect_scopes`). On `/collect`, each card's ↻ menu
lists them under the phrase kept, with "Explain again" below. A choice fills the same entry in again on the explain
endpoint (`refileCollected`). Its marks in the passage and its review card stay, and the way it was kept before is
offered in turn. If the call fails, the card keeps what it said.

Also: `.menu-sep` moved from the sidebar's styles to the shared menu styles, so a menu on a focused page, where the
sidebar is not mounted, gets its separator line.
