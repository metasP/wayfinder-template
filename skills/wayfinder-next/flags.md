# Tickets that are not clean, serial maps, siblings in flight

Read by `SKILL.md` step 4. Collect everything first, then ask **once** for the whole batch.

## Flags

A requested ticket that is no frontier row has a line in the map's `## Tickets` block, `- [[NN-slug]] · <type> · <status> · <title>`, that says why:

| flag | sign | why it matters |
|---|---|---|
| **blocked** | the line ends in ⛔ (`blockers:` names which) | the session would guess an answer it doesn't have; a blocker that is `waiting` still blocks |
| **claimed** | status `claimed` | two sessions would write one `## Answer` |
| **waiting** | status `waiting` | it is parked on something outside (`status_note`) |
| **resolved** | status `resolved` | it re-opens settled work |
| **map not active** | `open`, no ⛔, no frontier row | the map was paused, dropped or never charted on purpose |
| **PR not merged** | the ticket or the map's `## Notes` names a pull request it builds on and `gh pr view NN --json state` says `OPEN` | the session builds on code main doesn't have. `MERGED`, `CLOSED` or a `gh` that can't answer is no flag; say which in the report |
| **sibling without a PR** | it shares files with a `claimed` ticket of its repo ([Siblings](#siblings-in-flight)) | both rewrite the same files and there is no PR to stack on yet |
| **no file** | no line for NN | always dropped, never offered: a new ticket comes from `wf new` |

A line that contradicts the frontier has drifted: `wf lint --fix <repo/effort>` regenerates the block.

Print a table (ticket, flag, the specific reason), then `AskUserQuestion`:

| when | `en` | `th` |
|---|---|---|
| some are clean | **Skip flagged, spawn the ready ones** (recommended) · **Spawn all anyway** · **Cancel** | **ข้ามใบที่มีปัญหา สร้างเฉพาะใบที่พร้อม** (recommended) · **สร้างทั้งหมดอยู่ดี** · **ยกเลิก** |
| all are flagged | **Spawn all anyway** · **Use a frontier ticket instead** (name it) · **Cancel** | **สร้างทั้งหมดอยู่ดี** · **เปลี่ยนไปใช้ใบ frontier แทน** (name it) · **ยกเลิก** |

Take the answer literally. A flagged ticket spawned anyway gets its line in the prompt, after the start check:

- `en`: `⚠️ This ticket is blocked by 05, which is not resolved — if it is still open when you start, stop and report; don't guess 05's answer`
- `th`: `⚠️ ใบนี้ถูก block ด้วย 05 ที่ยังไม่ปิด — ถ้ายังไม่ปิดตอนเริ่ม ให้หยุดแล้วรายงาน อย่าเดาคำตอบของ 05`
- `en`: `⚠️ This ticket builds on PR #73, which is not merged — merge #73 first (or stop and report); never copy its files into the vault or the installed skills by hand`
- `th`: `⚠️ ใบนี้ต่อยอดบน PR #73 ที่ยังไม่ merge — merge #73 ก่อน (หรือหยุดแล้วรายงาน) · ห้ามก็อบไฟล์ของ PR ลง vault หรือสกิลที่ติดตั้งเอง`

For the PR flag, when the map's `## Notes` doesn't say it yet, add the line `- ใบ <NN> ต่อยอดบน PR #<N> — merge #<N> ก่อน` there (Write/Edit, below the frontmatter).

## Serial map, more than one ticket in flight

A serial map takes one claimed ticket at a time: `wf claim` refuses the second. When the batch would put two or more of its tickets in flight (two chips, or one while another is `claimed`), ask in the same question:

| `en` | `th` |
|---|---|
| **One at a time** — spawn only the first; its session offers the next (recommended) · **Turn serial off** — run `wf serial <repo/effort> off`, then spawn all · **Cancel** | **ทีละใบ** — สร้างแค่ใบแรก session ของใบนั้นเสนอใบถัดไปเอง (recommended) · **ปิด serial** — รัน `wf serial <repo/effort> off` แล้วสร้างทั้งหมด · **ยกเลิก** |

Never put `claim --force` in a chip to get around it.

## Siblings in flight

`wf frontier` holds back a ticket that overlaps a `claimed` one; it does not look at `waiting` tickets, whose branch may not be merged yet. Compare each ticket of the batch with every `claimed` and `waiting` ticket of the **same repo** by `touches:` (else their `## Question`). A shared registry (a README table, a verb list, a test index, one section of a skill) counts as the same file.

| sibling | same files | same repo, other files |
|---|---|---|
| `waiting`, its note names a PR | add the **stack** line to the prompt | add the **sibling** line |
| `claimed` | not in round 1; asked for by number → flag **sibling without a PR** | add the **sibling** line |

The lines are in `chip-prompt.en.md` / `chip-prompt.th.md`. They name sibling **tickets**, never branches or SHAs, which are stale by the time the chip runs. Name those chips in the report, and when two or more tickets of the map share files and it is not serial, propose `wf serial <repo/effort> on` in one line; the user decides.
