---
name: wayfinder-next
description: Start the next wayfinder session(s) — one `start_session` chip per ticket, each in its own worktree — from the active map's frontier, or for the ticket numbers given (`02` or `01, 02, 04`). Use when a wayfinder session or ticket is done and the next ticket(s) should be queued as chips, or when the user says "create wayfinder chip", "next wayfinder session", "chip for next ticket", "wayfinder chip".
---

# Wayfinder Next-Session Chip

Start one session ("chip") per ticket with `start_session`; each chip claims and works its ticket. This session only starts them.

Files beside this one, each read **only when a step names it**:

| file | read it when |
|---|---|
| `chip-prompt.md` + `chip-prompt.en.md` or `chip-prompt.th.md` | building a prompt (step 6) |
| `flags.md` | a ticket is not clean, the map is serial, or it has `claimed` / `waiting` tickets (step 4) |
| `empty-frontier.md` | the frontier has no row for this map (step 3) |

`wf` below is `node __VAULT__/_tools/wf.mjs`, always run by that absolute path with `--json`: `{ ok, data, error }`. Exit `1` is a refused invariant, `2` a usage or environment error (`EPERM`/`EACCES`: the vault is outside the sandbox's writable paths). On either, report `error.message` and `error.details` and stop.

## Arguments

| typed | do |
|---|---|
| nothing | round 1 of the map's frontier: 1–3 chips |
| `02` · `01, 02, 04` · `1 2 4` | those tickets, one chip each, ascending; never substitute others |
| `after <NN>` | run `wf next-after <repo/effort>#<NN>` and do its `next:` action; nothing else here applies |

Anything else names a ticket: find it in the map's `## Tickets`; ask if it is ambiguous. NN always comes from `wf`; never pick or renumber one yourself.

## Workflow

1. **Find the map**: `__VAULT__/<repo>/<effort>/map.md`. Use the one this conversation is on; else list `__VAULT__/*/*/map.md` and ask if ambiguous. Keep its `## Decisions so far` lines, `## Notes` and `## Tickets` block. Read `language:` from the frontmatter of `__VAULT__/Wayfinder Config.md` (missing or blank → `en`): short titles, prompts, `background`, questions and reports are written in it. Fixed tokens (`#RR-LNN-`, `/wayfinder work through the map`, `Map:`, paths, `## Answer`, refs, commands) stay as they are.

2. **Get the frontier**, also when numbers were given:

   ```
   node __VAULT__/_tools/wf.mjs frontier --effort <repo/effort> --json
   ```

   `data.tickets` is already in pick order and dealt into rounds. `round: 1` can start now; a later round waits for the tickets in `collides_with`, and `collisions` gives each one with its `reason`.

3. **Pick.** Numbers given → those. None → **The batch is the first 3 rows with `round: 1`**, in the order given; one is a fine batch, and no question is asked. Rows but none in round 1 → spawn nothing, report what holds each. No row at all → `empty-frontier.md`.

4. **Validate.** A ticket is **clean** when its `ref` is a frontier row. Open `flags.md` when a requested ticket is not a row, when a ticket's text or the map's `## Notes` names a pull request it builds on, when the map is `serial` and more than one of its tickets would be in flight, or when the map has a `claimed` or `waiting` ticket of the same repo. All clean and none of these → go on without asking.

5. **Read each ticket and allocate run numbers**, one call for the batch, right before spawning:

   ```
   node __VAULT__/_tools/wf.mjs bump-runs <repo/effort> --count <k> --json
   ```

   The chips take `data.from … data.to` in ascending ticket order. Gaps are fine; `bump-runs` is the only writer of the counter.

6. **Start one session per ticket** with `mcp__ccd_session__start_session` (load it with `ToolSearch` when deferred). Build the prompt from `chip-prompt.md`, then pass:
   - `initiation`: **`"user_asked"`** — running this skill is the request. Never `"offer"`: its **Do it here** button turns this session into the ticket's.
   - `context`: `"fresh"` · `use_worktree`: `true` (`false` for a [vault-only ticket](#vault-only-ticket))
   - `model`: **always pass it**; left out, the session may start on a cheaper model than this one. Default: this session's own model id. A Sonnet id only for a ticket that is mechanical or read-only. Never lower for payments, auth, migrations, order-paid or design. A higher model than this session's is ignored: when a ticket needs one, say so in the report.
   - `title`: `#RR-LNN-<short title>`, at most 60 characters ([Title](#title))
   - `branch_name`: **`<effort>-<NN>`**, e.g. `checkout-redesign-07`. It names the branch only: the app picks the folder itself and may recycle an old one.
   - `name`: first letter of each word of the effort, then `-<NN>` (`cr-07`), at most 24 characters
   - `background`: one or two lines, at least 80 characters: what the session does, the map's Destination in a clause, and that it claims the ticket itself
   - `cwd`: `data.path` of `wf repo-path <repo>` for the repo the ticket changes (its `target_repo`, else the `<repo>` of its ref). Never build the path from the repo's name; when `repo-path` refuses, ask the user for the path and add it as its `fix:` says. Leave `cwd` out when it is the project this session runs in.

   Refused because this turn was not started by the user → call again with `"own_initiative"` (a card the user starts). It takes no `cwd`: for a ticket of another repo, or a vault-only one when this session is not in the vault's main checkout, start nothing and ask the user to run `/wayfinder-next <NN>` themselves. Any other failure → report it with the ticket; never do the ticket here.

7. **Check where each session landed.** Call `mcp__ccd_session_mgmt__list_sessions` `{"linked": true}` once. **Warn** in the report, with the session link, when a branch does not contain `<effort>-<NN>` (a retro then finds it by the claim's `Session:` / `Branch:` trailers), when a folder is not in the ticket's repo, or when a vault-only chip is not in `__VAULT__` itself. A random or recycled folder name of the right repo is expected: leave it. Don't stop or restart a session for any of these. One still starting has nothing to check.

8. **Report** one line per session (`#RR-LNN-title` with its link), one per ticket skipped and why, and with no argument the rows left out with their `round` and `collisions` reasons. For a row held only because a ticket has no `touches:`, give the command that settles it: `wf touches <ref> <glob>…`. Close with, in `language`:
   - `en`: `Answer check gates and approve each ticket in that chip itself — an approval relayed from here can't merge`
   - `th`: `ตอบด่านตรวจ/ผ่าน ใน chip นั้นเอง — คำผ่านที่ส่งต่อจากที่นี่ใช้ merge ไม่ได้`

## Title

`#12-G09-Per-gate lock wording`: `RR` the run number (two digits, then grows), `L` the type letter (`T`ask · `G`rilling · `R`esearch · `P`rototype), `NN` the ticket number, then a short title of at most 52 characters. Make it from the bold line under `## Question`, without the scaffolding ("Decide whether…", "Fix…" · "ตัดสินใจว่า…", "แก้…"), in `language`; never the file's slug.

## Vault-only ticket

The repo it changes is the vault itself: that repo's name is the last folder of `__VAULT__` (a ticket of another repo's map says so with `wf new … --target-repo <that name>`). A ticket that merely has no `target_repo` changes its map's repo and is not vault-only. Its chip runs in the vault's main checkout, where `wf` and the autocommit hook commit: `use_worktree: false`, `cwd: __VAULT__` always, no `branch_name`. Two such chips share one folder; say so in the report.

## Rules

- **A ticket first, then its chip.** Work without a ticket gets one with `wf new` (it refuses a title the map already has; `--force` when a second one is meant), then its chip through this skill; never a bare `start_session`, whose chip has no `#RR-LNN` title and no `<effort>-<NN>` branch.
- **One chip = one ticket.** Several tickets are several chips.
- **This session never works the ticket**: it never runs `wf claim` for one it starts, edits its files or answers its `## Question`. If a **Do it here** / **New session** card appears, the answer is **New session**.
- **Then end your turn; don't watch the chips.** The map holds their state, and every wake-up re-reads this session's whole context.
- **Report changes only.** When a chip's note says *done* or *blocked*, report what changed since your last report, a line each. Any other note: one line, no tool calls, never "still waiting". Offer no next chips from a note: the ticket's own session does that and closes the map.
- **Approval happens in the chip.** When a chip waits for approval, point the user to it with its link; never relay an approval by `SendMessage` (auto mode refuses the push and merge).
