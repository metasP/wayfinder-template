# The frontier has no row for this map

Read by `SKILL.md` step 3. Read the map's `## Tickets` block.

1. Any line `waiting` → [Waiting on a PR](#waiting-on-a-pr).
2. Any line still not `resolved`, or the map's `status:` is not `active` → report what holds each ticket (blocked, claimed, waiting) or the map's status, and stop.
3. Every line `resolved` and `## Not yet specified` or the scope still names work → [Fog ticket](#fog-ticket).
4. Nothing left to name → [Complete map](#complete-map).

## Waiting on a PR

A ticket parked on a pull request stays off the frontier after the PR merges, until someone resolves it. Read each `waiting` line's `data.frontmatter.status_note`:

```
node __VAULT__/_tools/wf.mjs show <ref> --json
```

A note with a pull request URL → read that PR (`gh pr view <url> --json merged,mergeCommit,baseRefName`, or `GET /repos/<owner>/<repo>/pulls/<n>`).

- **Merged** → offer to resolve it here, one question for all of them: **Resolve here** · **Leave it** (`th`: **resolve ที่นี่** · **ปล่อยไว้**). This bookkeeping on finished work is the one exception to "this session never works the ticket". The answer file holds the PR link, its base branch and merge commit, and the ticket's `## Answer` text if it has one:

  ```
  node __VAULT__/_tools/wf.mjs resolve <ref> --answer-file <file> --gist "…"
  ```

  Merged into a branch nobody uses yet (a feature branch) has not landed: name it and leave the ticket waiting.
- **Not merged**, or no PR in the note → leave it; report it with its note.

After any resolve, get the frontier again. Report what you checked either way.

## Fog ticket

Commission **one** ticket and spawn its chip like any other. Pick its type, a one-line title and a one-line question from `## Not yet specified` or the scope, in `language`. Can't decide the type → the work isn't shaped enough; chart it first. For a task or prototype whose files you know, add one `--touches <glob>` per path.

```
node __VAULT__/_tools/wf.mjs new <repo/effort> --type <type> --title "<title>" --question "**<question>**" --json
```

`wf new` takes the number under the vault lock, writes the file and commits it. **NN** is the number after `#` in `data.ref`; the file is `data.path`. Escape `"`, `$`, `` ` `` and `\` inside the quotes, or leave out `--question` and pipe it on stdin. Never write a file under `issues/` yourself. The new ticket is clean; go on with step 5. If it was made but the spawn failed, report it: it waits on the frontier.

## Complete map

**Close it**, then leave the retro as a card (you can't run `/retro` yourself):

```
node __VAULT__/_tools/wf.mjs map-status <repo/effort> done --json
```

- Refused (a pending ticket, a lint error, a branch that never reached main) → report `error.message` and its fix, and stop; never add `--force` on your own.
- Done → `mcp__ccd_session__start_session` once: `initiation` `"own_initiative"`, `context` `"fresh"`, `use_worktree` `false`, `model` this session's own id, `title` `Retro: <repo>/<effort>`, `background` at least 80 characters (the closed map and its Destination), `prompt` **exactly** `data.retro_prompt`. Report the closed map and the card; start no chip.
