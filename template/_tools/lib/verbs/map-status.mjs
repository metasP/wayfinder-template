// `wf map-status <repo/effort> active|paused|dropped|done [--note "…"] [--superseded-by <repo/effort>] [--force]`
// (spec *Verbs*: map transitions; Q25). `active` needs a real `## Destination` (not empty, not chart's
// placeholder); `paused` and `dropped` need `--note`; `done` needs no open, claimed or waiting ticket
// and no lint error nor unmerged branch (`unmerged.mjs`) in the effort (`--force` closes it anyway), and hands back the `/retro` prompt for a side session (`data.retro_prompt`). Every transition restamps `status_since` and replaces `status_note`
// with `--note` or clears it. `--superseded-by` (paused or dropped only) writes `superseded_by` as a
// wikilink to the replacing map; any transition without it clears the key.
import { effortRefArg, oneLineFlag } from "../args.mjs"
import { isPending, lint, MAP_FIELDS, MAP_STATUSES, MAP_TRANSITIONS, NOTE_TEXT, findTransition } from "../core.mjs"
import { editFrontmatter, sectionText } from "../edit.mjs"
import { invariantError, usageError } from "../errors.mjs"
import { effortKeyOf, report } from "../pipeline.mjs"
import { mapArg, withNext } from "./map.mjs"
import { noMap } from "./ticket.mjs"
import { mergeCommand, unmergedTickets } from "../unmerged.mjs"

const TARGETS = [...new Set(MAP_TRANSITIONS.filter((row) => row.verb === "map-status").map((row) => row.to))]
const NEEDS_NOTE = MAP_FIELDS.status_note.required
const PLACEHOLDERS = new Set(Object.values(NOTE_TEXT.destinationPlaceholder))
// The agent can't invoke /retro (disable-model-invocation); a side session whose prompt is the command
// can, so the reminder tells the agent to start one rather than wait for the user to type it.
// The path is absolute: the side session may start in a work repo, not the vault.
export const retroPromptOf = (vault, key) => `/retro every session that touched ${vault}/${key}/`
const retroOf = (prompt) =>
  `start a side session yourself (start_session, own_initiative) with the prompt: ${prompt} — ` +
  `you can't invoke /retro, and it writes the map's ## Retro`
const SUPERSEDABLE = ["paused", "dropped"]

const targetArg = (to) => {
  if (!TARGETS.includes(to)) throw usageError(`status must be one of ${TARGETS.join(", ")}, got ${JSON.stringify(to)}`)
  return to
}

const noteArg = (note, to) => {
  if (note !== undefined) return oneLineFlag("map-status", "note", note)
  if (NEEDS_NOTE.includes(to)) throw usageError(`map-status ${to} needs --note "…" saying why`)
  return null
}

const assertTransition = (m, to) => {
  if (!MAP_STATUSES.includes(m.status))
    throw invariantError(`map ${m.key} has status ${JSON.stringify(m.status)}, which is not a map status`, { fix: `wf lint ${m.key}` })
  if (!findTransition("map", "map-status", m.status, { to }))
    throw invariantError(`map ${m.key} is already ${to}`, { fix: `nothing to do; wf lint ${m.key} shows what the map needs` })
}

const assertDestination = (m, text) => {
  const destination = sectionText(text, "Destination")?.trim()
  if (destination && !PLACEHOLDERS.has(destination)) return
  throw invariantError(`${m.key} has no ## Destination — a map goes active with one`, {
    fix: `write ## Destination in ${m.path}, then rerun`,
  })
}

// The command that settles a pending ticket, best first.
const settle = (t) =>
  t.status === "open"
    ? [`wf resolve ${t.ref} --out-of-scope --gist "…" (past the destination)`, `wf claim ${t.ref}`]
    : [`wf resolve ${t.ref} --gist "…"`]

// What the map says it finished, the effort's lint must not contradict (an answer never written…).
const assertLintClean = (ctx, m) => {
  const errors = lint(ctx.index, ctx).filter((f) => f.severity === "error" && effortKeyOf(f.ref) === m.key)
  if (!errors.length) return
  const count = `${errors.length} lint error${errors.length === 1 ? "" : "s"}`
  const list = errors.map((f) => `${f.ref} ${f.rule}`).join(", ")
  throw invariantError(`${m.key} has ${count}: ${list} — a map is done when wf lint shows none`, {
    fix: [`wf lint ${m.key}`, `wf map-status ${m.key} done --force (close it anyway)`],
  })
}

// A resolved ticket's branch that never reached main: the work is approved but not in the product yet.
const assertMerged = (ctx, m) => {
  const unmerged = unmergedTickets(ctx.vault, ctx.index, (t) => t.effortKey === m.key)
  if (!unmerged.length) return
  const count = `${unmerged.length} unmerged branch${unmerged.length === 1 ? "" : "es"}`
  const list = unmerged.map((u) => `${u.ref} (${u.branch})`).join(", ")
  throw invariantError(`${m.key} has ${count}: ${list} — merge it into main before the map is done`, {
    fix: [...unmerged.map(mergeCommand), `wf map-status ${m.key} done --force (close it anyway)`],
  })
}

const assertNothingPending = (index, m) => {
  const pending = index.efforts.get(m.key).tickets.filter((t) => isPending(index, t))
  if (!pending.length) return
  const count = `${pending.length} pending ticket${pending.length === 1 ? "" : "s"}`
  const refs = pending.map((t) => `${t.ref} (${t.status})`).join(", ")
  throw invariantError(`${m.key} has ${count}: ${refs} — a map is done when none is open, claimed or waiting`, {
    fix: settle(pending[0]),
  })
}

/** Throws the refusal `map-status <m> done` gives: a pending ticket, then (unless `force`) lint errors and unmerged branches. */
export const assertClosable = (ctx, m, { force = false } = {}) => {
  assertNothingPending(ctx.index, m)
  if (force) return
  assertLintClean(ctx, m)
  assertMerged(ctx, m)
}

// The map that replaces this one — another effort's — as the wikilink `superseded_by` holds.
const successorArg = (input, ctx, m, to) => {
  if (input === undefined) return null
  const key = effortRefArg(input, ctx)
  if (key === m.key)
    throw invariantError(`${m.key} can't supersede itself`, { fix: `wf map-status ${m.key} ${to} --note "…" (without --superseded-by)` })
  const successor = ctx.index.maps.get(key)
  if (!successor) throw noMap(key, "--superseded-by names the map that replaces this one")
  return `[[${successor.path.replace(/\.md$/, "")}]]`
}

export default {
  name: "map-status",
  summary: "move a map to active, paused, dropped or done",
  usage: 'wf map-status <repo/effort> active|paused|dropped|done [--note "…"] [--superseded-by <repo/effort>] [--force] [--json]',
  flags: { note: "string", "superseded-by": "string", force: "boolean" },
  minPositionals: 2,
  maxPositionals: 2,
  writes: () => true,
  prepare({ flags, positionals }) {
    const to = targetArg(positionals[1])
    if (flags["superseded-by"] !== undefined && !SUPERSEDABLE.includes(to))
      throw usageError(`--superseded-by goes with ${SUPERSEDABLE.join(" or ")}`)
    if (flags.force !== undefined && to !== "done") throw usageError("--force goes with done")
    return { flags: { ...flags, note: noteArg(flags.note, to) }, positionals, to }
  },
  plan(ctx, { flags, positionals, to }) {
    const m = mapArg(positionals[0], ctx, "map-status moves a map that exists")
    assertTransition(m, to)
    if (to === "active") assertDestination(m, ctx.textOf(m.path))
    if (to === "done") assertClosable(ctx, m, { force: flags.force === true })
    const supersededBy = successorArg(flags["superseded-by"], ctx, m, to)
    const fields = { status: to, status_since: ctx.today, status_note: flags.note, superseded_by: supersededBy }
    const text = editFrontmatter(ctx.textOf(m.path), Object.entries(fields))
    const retroPrompt = to === "done" ? retroPromptOf(ctx.vault, m.key) : null
    const data = { ref: m.key, from: m.status, ...fields, retro_prompt: retroPrompt, reminder: retroPrompt && retroOf(retroPrompt) }
    return { ref: m.key, edits: [{ path: m.path, text }], data }
  },
  report(outcome) {
    const { ref, from, status, status_note: note, reminder } = outcome.data
    const result = report(outcome, `map ${ref}: ${from} → ${status}${note ? ` (${note})` : ""}`)
    return reminder ? withNext(result, reminder) : result
  },
}
