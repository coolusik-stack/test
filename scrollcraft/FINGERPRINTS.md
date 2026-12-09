# Fingerprints

Every site you build with **scroll-craft** gets one row here, appended after it
ships. The registry exists so your next build can prove it is a different page
rather than a re-skin of one you already made.

This file is **yours**. It starts empty on purpose: the gate is about not
repeating *yourself*, so it has nothing to say until you have built something.

The rules and the gate live in the skill's
`references/uniqueness.md`. Short version:

**A new build must differ from EVERY row below on at least 4 of the 6
dimensions.** Four against each row individually, not four on average across the
table. If a planned build fails, change the plan. Never edit a row to make room
for it.

The six dimensions are: **grammar**, **nav treatment**, **hero device**,
**act-sequence shape**, **close pattern**, **signature move**.

Dimension 6 is free, because a signature move is unique by definition. So the
gate really asks for three more out of the remaining five, and a build that
changes only grammar and world will fail it.

---

## The registry

| Build | Grammar | Nav treatment | Hero device | Act-sequence shape | Close pattern | Signature move | World | Port |
|---|---|---|---|---|---|---|---|---|
| bool (boolkorea.com redesign) | Split stage | Vertical spine on the divider: 담배 / BOOL tags, 목차 menu, running BOOL clock | 50/50 split, layered: smoke plate, cigarette on the line, tin and wordmark planes, countdown 5:00 to 0:00 then the line is shoved left | 10 acts, 3 pinned (hero 3.2, numbers 2.6, close 2.3) with 7 paired flow sections between, about 12vh desktop | Collapse: cigarette column returns to half, is pushed off, BOOL holds full screen at 60:00 with phone number | The divider is a photographic cigarette that burns down with scroll while a BOOL clock runs 00:00 to 60:00 over the whole page | Photographic, dark premium: brown smoke ground against navy | 4517 |


---

## What is taken

Add a bullet here whenever a build claims something a later build should avoid
reusing: a grammar, a nav treatment, a close pattern, a signature move, an
act-count-and-length band. The shared columns are what the next build inherits
as a constraint, so writing them down is the whole point.

- **bool**: split stage with the divider as chrome; a divider object consumed by scroll; a page-long running clock; collapse close; 10 acts with three pins at about 12vh.

---

## Appending a row

After shipping, add one line to the table and one bullet to **What is taken** if
the build claimed something new. Fill every column. Say what the build shares
with existing rows.

Rows are append-only. A build that has been superseded stays in the table,
because the space it occupies is still occupied.

---

## Worked example

The skill's author kept a registry of twelve builds across eight page grammars.
If you want to see what a filled-in table looks like, and which shapes tend to
collide, read `EXAMPLES.md` in the scroll-craft repository. Treat it as
illustration only: those rows are somebody else's builds and they do **not**
constrain yours.
