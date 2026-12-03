// What the ticket verbs share (spec *Verbs*: ticket transitions): reading the ticket a ref names, the
// transition-table check, and the invariants `claim` adds — each refusal states the invariant and the
// command that fixes it.
import { findTransition, openBlockers, TICKET_STATUSES, TICKET_TRANSITIONS } from "../core.mjs"
import { ticketRefArg } from "../args.mjs"
import { invariantError, usageError } from "../errors.mjs"
import { editFrontmatter } from "../edit.mjs"
import { UNKNOWN_CLAIMANT } from "../migrate.mjs"
import { linkedWorktreeBranch } from "../repo.mjs"

// The command that gets a ticket out of `status` when `verb` refuses it there.
const FIX_FROM = {
  open: (t, verb) =>
    verb === "release"
      ? "nothing to release; wf frontier lists open tickets"
      : verb === "resolve"
        ? [`wf claim ${t.ref}`, `wf resolve ${t.ref} --out-of-scope --gist "…" (past the destination)`]
        : `wf claim ${t.ref}`,
  claimed: (t, verb) => releaseOrTakeOver(t, verb),
  waiting: (t, verb) =>
    verb === "claim"
      ? [
          `wf resolve ${t.ref} --gist "…" (a waiting ticket resolves as it is — no release, no claim)`,
          `wf claim ${t.ref} --take-over (to work on it yourself)`,
          `wf release ${t.ref} (to give it up instead)`,
        ]
      : `wf release ${t.ref}`,
  resolved: (t) => `wf new ${t.effortKey} --type ${t.type ?? "<type>"} --title <title> (a resolved ticket stays resolved; open a follow-up)`,
}

// A held ticket: a claim takes it over in one commit (its holder may be an archived session); any
// other verb hands it back first.
const releaseOrTakeOver = (t, verb) =>
  verb === "claim"
    ? [`wf claim ${t.ref} --take-over (take it from ${t.claimedBy ?? "nobody"})`, `wf release ${t.ref}`]
    : `wf release ${t.ref}`

const describe = (t) => {
  if (t.status === "claimed") return `claimed by ${t.claimedBy ?? "nobody"}`
  if (t.status === "waiting") return `waiting (${t.statusNote ?? "no note"})`
  return String(t.status)
}

/**
 * Refuse `verb` (with its variant `flag`, e.g. `--out-of-scope`) on ticket `t` unless the transition
 * table allows it from `t.status`.
 */
export function assertTransition(t, verb, { flag } = {}) {
  if (findTransition("ticket", verb, t.status, { flag })) return
  if (!TICKET_STATUSES.includes(t.status))
    throw invariantError(`${t.ref} has status ${JSON.stringify(t.status)}, which is not a ticket status`, { fix: `wf lint ${t.effortKey}` })
  const from = TICKET_TRANSITIONS.find((row) => row.verb === verb && (row.flag ?? null) === (flag ?? null)).from
  const named = flag ? `${verb} ${flag}` : verb
  throw invariantError(`${t.ref} is ${describe(t)} — ${named} needs a ticket that is ${from.join(" or ")}`, {
    fix: FIX_FROM[t.status](t, verb),
  })
}

/** Refuse a ticket whose blockers aren't all resolved (a blocker that resolves nowhere blocks). */
export function assertUnblocked(index, t) {
  const open = openBlockers(index, t)
  if (!open.length) return
  const named = t.blockers.map((ref, i) => [ref, t.rawBlockers[i]]).filter(([ref]) => open.includes(ref))
  const what = named.map(([ref, raw]) => (ref ? `${ref} (${index.tickets.get(ref).status})` : `${raw} (resolves to no ticket)`))
  const firstOpen = named.find(([ref]) => ref)?.[0]
  const fix = named.some(([ref]) => !ref)
    ? [`wf lint ${t.effortKey} (fix the blocker link)`]
    : [`wf claim ${firstOpen} (work the blocker first)`, `wf block ${t.ref} ${firstOpen} --remove`]
  throw invariantError(`${t.ref} is blocked by ${what.join(", ")} — a blocked ticket can't be claimed`, { fix })
}

/** An effort with no map, refused because `why`. */
export const noMap = (effortKey, why) =>
  invariantError(`${effortKey} has no map — ${why}`, { fix: `wf chart ${effortKey} --title <title>` })

const SESSION_ID_CHARS = 8

/** `session:<first 8 chars>` of the Claude Code session id, or null when the variable isn't set. */
function sessionName() {
  const session = process.env.CLAUDE_CODE_SESSION_ID?.trim()
  return session ? `session:${session.slice(0, SESSION_ID_CHARS)}` : null
}

/**
 * Who is calling (spec *`claimed_by` value*): `--by`, else the Claude Code session id, else the branch of a
 * linked worktree the caller runs in; null when none applies. The session id comes first because it lasts the
 * whole session, while a branch gets renamed or re-cut from `origin/<target>` mid-ticket. A main checkout's
 * branch names no session, so it is never used.
 */
export function callerName(by) {
  if (by !== undefined) return by
  return sessionName() ?? linkedWorktreeBranch(process.cwd())
}

/**
 * Every name the caller answers to: `--by` alone when given, else the session id and the linked worktree's
 * branch — a claim stamped with the branch (before the session id came first) still belongs to its session.
 */
function callerNames(by) {
  if (by !== undefined) return [by]
  return [sessionName(), linkedWorktreeBranch(process.cwd())].filter((name) => name !== null)
}

/** Who is claiming: `callerName`, or exit 2 when it can't tell. */
export function claimant(by) {
  const name = callerName(by)
  if (name === null) throw usageError("cannot tell who is claiming — pass `--by <name>`")
  return name
}

/**
 * Refuse `verb` on a ticket another session holds (Q13): its `claimed_by` names someone other than the
 * caller (`--by`, or any of `callerNames`). `--force` takes it anyway; an unclaimed ticket, or one
 * `wf migrate` marked as claimed before `wf`, is anyone's.
 */
export function assertHolder(t, verb, { by, force }) {
  const holder = t.claimedBy
  if (force || !holder || holder === UNKNOWN_CLAIMANT) return
  if (callerNames(by).includes(holder)) return
  const caller = callerName(by)
  const who = caller === null ? "wf can't tell who you are" : `you are ${caller}`
  const retry = verb === "wait" ? `wf wait ${t.ref} --note "…"` : `wf ${verb} ${t.ref}`
  throw invariantError(`${t.ref} is held by ${holder} and ${who} — ${verb} acts only on a claim you hold`, {
    fix: [`${retry} --by ${shellWord(holder)} (when that is you: the claim was stamped under another name)`, `${retry} --force (take it from ${holder})`],
  })
}

// A value as one shell word: as is when it is plain, else single-quoted.
const shellWord = (value) => (/^[\w./:@%+=-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`)

/** Refuse a ticket whose effort has no map, or a map that isn't `active`. */
export function assertMapActive(index, t) {
  const m = index.efforts.get(t.effortKey)?.map
  if (!m) throw noMap(t.effortKey, "tickets are claimed on an active map")
  if (m.status !== "active")
    throw invariantError(`map ${m.key} is ${m.status}, not active — tickets are claimed on an active map`, {
      fix: `wf map-status ${m.key} active`,
    })
}

/** The plan for a frontmatter-only ticket transition: the new text and the fields it set. */
export function transition(ctx, t, changes, data) {
  const text = editFrontmatter(ctx.textOf(t.path), changes)
  return { ref: t.ref, edits: [{ path: t.path, text }], data: { ref: t.ref, ...data } }
}

/**
 * The ticket a blocker argument names (a bare `[[NN-slug]]` is in `home`'s effort). A blocker that
 * resolves to no ticket is refused: a dangling blocker blocks forever.
 */
export function blockerArg(input, ctx, home) {
  const ref = ticketRefArg(input, ctx, { home })
  const b = ctx.index.tickets.get(ref)
  if (b) return b
  const effortKey = ref.split("#")[0]
  const fix = ctx.index.maps.has(effortKey)
    ? `wf new ${effortKey} --type <type> --title <title> (create the blocker first)`
    : `wf chart ${effortKey} --title <title>`
  throw invariantError(`blocker ${ref} resolves to no ticket — a blocker must be a ticket that exists`, { fix })
}

/** How a ticket in effort `homeKey` links blocker `b`: a bare wikilink within an effort, a full path across. */
export const blockerLink = (homeKey, b) => `[[${b.effortKey === homeKey ? b.name : b.path.replace(/\.md$/, "")}]]`

/**
 * Refuse a claim on a serial map (`serial: true`) while another of its tickets is `claimed` — its
 * tickets are worked one at a time. `--force` claims anyway.
 */
export function assertSerialFree(index, t, { force }) {
  const m = index.efforts.get(t.effortKey)?.map
  if (force || !m?.serial) return
  const held = index.efforts.get(t.effortKey).tickets.filter((o) => o.ref !== t.ref && o.status === "claimed")
  if (!held.length) return
  const what = held.map((o) => `${o.ref} (claimed by ${o.claimedBy ?? "nobody"})`).join(", ")
  throw invariantError(`map ${m.key} is serial and ${what} is in progress — its tickets are claimed one at a time`, {
    fix: [`wf resolve ${held[0].ref} --gist "…" (finish it first)`, `wf claim ${t.ref} --force (work them in parallel anyway)`],
  })
}
