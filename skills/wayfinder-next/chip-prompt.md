# Building a chip prompt

Read by `SKILL.md` step 6, with the template of the vault's `language`: `chip-prompt.en.md` or `chip-prompt.th.md` (another language → translate the `en` one, keeping commands, paths and fixed tokens).

Copy the template's **Prompt** block and fill it. Each `<… line>` takes one of the lines below it in the same file, or goes away, line and all.

| placeholder | value |
|---|---|
| `<ref>` | the ticket's `data.ref` as `wf` prints it (`acme-web/checkout-redesign#07`), in every command |
| `<target repo>` / `<main checkout>` | the repo the ticket changes (its `target_repo`, else the `<repo>` of its ref) and `data.path` of `wf repo-path <target repo> --json`, written even when `cwd` was left out |
| `<question>` | the ticket's `## Question` section, verbatim, heading excluded |
| `<decisions>` | every line under the map's `## Decisions so far`, verbatim; none → `(none yet)` / `(ยังไม่มี)` |
| `<start check line>` | **repo**, or **vault-only** for a vault-only ticket |
| `<merge line>` | `git -C <main checkout> remote` prints a remote → **PR**; prints nothing → **no remote**; a vault-only ticket → none |
| `<merge script line>` | only with **no remote**, when `<main checkout>/scripts/tools/merge_ticket.sh` exists |
| `<sibling line>` | **stack** or **sibling**, when `flags.md` gave the ticket one |
| `<flag line>` | the ⚠️ line from `flags.md`, for a flagged ticket spawned anyway |
| `<vault lines>` | see below |

## Lines of this vault

If `__VAULT__/_local/chip-lines.md` exists, read it and apply it to every prompt; it belongs to the vault, and a template update never touches it. Each `##` heading says where its line goes, and the line under it is given once per language:

- `## Every chip` → at `<vault lines>`.
- `## When <condition>` → at `<vault lines>`, only for a ticket the condition is true of.
- `## Instead of <merge line>` (or another `<… line>`) → in place of that line, whichever variant was picked.

Fill placeholders in those lines from the ticket and its map. No such file → leave `<vault lines>` out.
