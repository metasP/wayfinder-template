// `wf next-after <ref>` — what follows a ticket on its map, read-only: the round-1 tickets to offer, what
// holds the others, whether the map can close, and the one next action. A chip runs it right after
// `wf resolve`, so the wayfinder-next skill is loaded only when the user clicks. It starts no session, takes
// no run number and writes nothing.
import { ticketArg } from "../args.mjs"
import { frontier, isPending, openBlockers, ticketState } from "../core.mjs"
import { sectionText } from "../edit.mjs"
import { WfError } from "../errors.mjs"
import { frontierRows } from "./frontier.mjs"
import { assertClosable, retroPromptOf } from "./map-status.mjs"
import { noMap } from "./ticket.mjs"

const OFFER_MAX = 3
// The text form stays short: this many holders, and the first collision of a held one. `--json` has them all.
const HOLDERS_SHOWN = 8
const COMMENT_RE = /<!--[\s\S]*?-->/g
// A ticket's branch when it is a feature branch: `target_branch:`, or a `**Target branch:** feat/…` body line.
const TARGET_LINE_RE = /^\*\*Target branch:\*\*\s*`?(feat\/[^\s`]+)/m
const INTEGRATE_RE = /\bintegrate\b/i
const FEAT_RE = /\bfeat\/[\w./-]+/g
// Vault text that may go into a printed command: nothing a shell would expand, split or read as a flag.
const SHELL_SAFE_RE = /^[A-Za-z0-9_][\w./-]*$/

const holderOf = (index, t, row) => {
  const state = ticketState(index, t) ?? t.status
  const why = {
    claimed: () => `claimed by ${t.claimedBy ?? "?"}`,
    waiting: () => t.statusNote ?? "waiting",
    blocked: () => `blocked by ${openBlockers(index, t).map((b) => b ?? "a blocker that does not exist").join(", ")}`,
    ready: () => (row ? row.collisions.map((c) => `${c.ref}: ${c.reason}`).join("; ") : "the map is not active"),
  }[state]
  return { ref: t.ref, state: state === "ready" ? "held" : state, type: t.type, title: t.title, why: why ? why() : `status ${t.status}` }
}

// Feature branches the map's tickets landed in that no ticket titled "integrate …" of the same repo covers.
// A title that names feature branches covers only those (one repo may have several); any other covers them all.
const unintegrated = (ctx, tickets) => {
  const repoOf = (t) => t.targetRepo ?? t.repo
  const integrates = tickets
    .filter((t) => INTEGRATE_RE.test(t.title ?? ""))
    .map((t) => ({ repo: repoOf(t), named: t.title.match(FEAT_RE) }))
  const isCovered = (repo, branch) => integrates.some((i) => i.repo === repo && (!i.named || i.named.includes(branch)))
  const branches = new Map()
  for (const t of tickets) {
    const declared = String(t.frontmatter.target_branch ?? "")
    const branch = declared ? declared.match(/^feat\/\S+/)?.[0] : ctx.textOf(t.path)?.match(TARGET_LINE_RE)?.[1]
    if (branch && !isCovered(repoOf(t), branch)) branches.set(`${repoOf(t)} ${branch}`, { repo: repoOf(t), branch })
  }
  return [...branches.values()]
}

const refusalOf = (ctx, m) => {
  try {
    assertClosable(ctx, m)
    return null
  } catch (e) {
    if (e instanceof WfError) return { message: e.message, details: e.details }
    throw e
  }
}

const numbers = (rows) => rows.map((r) => r.ref.split("#")[1]).join(", ")

// The one next action: `{ kind, text }`.
const actionOf = ({ m, offer, holders, integrate, fog, refusal }) => {
  if (m.status !== "active") return { kind: "inactive", text: `the map is ${m.status}: offer nothing; report its status` }
  if (offer.length)
    return {
      kind: "offer",
      text:
        `drop each ticket that already has a session (list_sessions {"linked": true}: branch <effort>-<NN>), then offer the rest ` +
        `(${numbers(offer)}) as one button in your wrap_up, or say they all have sessions when none is left; start nothing — on the click, run wayfinder-next with those numbers`,
    }
  if (holders.length) return { kind: "wait", text: "nothing to offer: name the tickets above that hold the map in your recap" }
  if (integrate.length) {
    const unsafe = [m.key, ...integrate.flatMap(({ repo, branch }) => [repo, branch])].filter((name) => !SHELL_SAFE_RE.test(name))
    if (unsafe.length)
      return {
        kind: "fix",
        text: `a feature branch has no integrate ticket, and these names are not plain repo or branch names, so no command is printed: ${[...new Set(unsafe)].map((n) => JSON.stringify(n)).join(", ")}. Tell the user; run nothing that contains them`,
      }
    const news = integrate.map(
      ({ repo, branch }) =>
        `wf new ${m.key} --type task --title "integrate ${repo}: ${branch} → <base branch>"${repo === m.repo ? "" : ` --target-repo ${repo}`} --question "**…**"`,
    )
    return { kind: "integrate", text: `no integrate ticket for the feature branch: offer to open it, and only on the click run ${news.join(" · ")}` }
  }
  if (refusal) return { kind: "fix", text: `the map can't close yet: ${refusal.message}${refusal.details.map((d) => `\n  ${d}`).join("")}` }
  const close =
    `run wf map-status ${m.key} done without asking, then start_session with initiation "own_initiative", context "fresh", use_worktree false, model your own id, ` +
    `title "Retro: ${m.key}", a background of 80+ characters (the closed map and its Destination) and its data.retro_prompt as the whole prompt`
  if (fog) return { kind: "fog", text: `read "Not yet specified" above: if it still names work, offer to open that ticket (wf new only on the click); if not, ${close}` }
  return { kind: "close", text: close }
}

const holderLine = (h) => {
  const [first, ...rest] = h.why.split("; ")
  const why = h.state === "held" && rest.length ? `${first}; +${rest.length} more` : h.why
  return `${h.ref}  ${h.state}  ${h.title ?? ""}  (${why})`
}
const holderLines = (holders) => [
  ...holders.slice(0, HOLDERS_SHOWN).map(holderLine),
  ...(holders.length > HOLDERS_SHOWN ? [`+${holders.length - HOLDERS_SHOWN} more (--json lists them)`] : []),
]

const section = (name, lines) => (lines.length ? [name, ...lines.map((l) => `  ${l}`)] : [])

const textOf = (d) =>
  [
    `${d.map} (${d.map_status}) after ${d.ref}`,
    ...section("start now", d.offer.map((r) => `${r.ref}  ${r.type}  ${r.title ?? ""}`)),
    ...section("holding the map", holderLines(d.holders)),
    ...section("Not yet specified", d.not_yet_specified?.split("\n") ?? []),
    `map can close: ${d.can_close ? "yes" : "no"}`,
    `next: ${d.action.text}`,
  ].join("\n")

export default {
  name: "next-after",
  summary: "what follows a ticket on its map: up to 3 tickets to offer, what holds the rest, whether the map can close, and the next action (read-only)",
  usage: "wf next-after <ref> [--json]",
  flags: {},
  minPositionals: 1,
  maxPositionals: 1,
  run(ctx, { positionals }) {
    const { index, sort } = ctx
    const t = ticketArg(positionals[0], ctx)
    const m = index.maps.get(t.effortKey)
    if (!m) throw noMap(t.effortKey, "next-after reads the ticket's map")
    const { tickets } = index.efforts.get(m.key)
    const rows = frontierRows(index, frontier(index, { from: m.key, sort }).filter((x) => x.effortKey === m.key))
    const offer = rows.filter((r) => r.round === 1).slice(0, OFFER_MAX).map(({ ref, type, title }) => ({ ref, type, title }))
    const ready = new Set(rows.filter((r) => r.round === 1).map((r) => r.ref))
    const pending = tickets.filter((x) => isPending(index, x))
    const holders = pending.filter((x) => !ready.has(x.ref)).map((x) => holderOf(index, x, rows.find((r) => r.ref === x.ref)))
    const refusal = refusalOf(ctx, m)
    const integrate = pending.length ? [] : unintegrated(ctx, tickets)
    const fog = (sectionText(ctx.textOf(m.path), "Not yet specified") ?? "").replace(COMMENT_RE, "").trim() || null
    const data = {
      ref: t.ref,
      map: m.key,
      map_status: m.status,
      offer,
      holders,
      not_yet_specified: pending.length ? null : fog,
      can_close: m.status === "active" && !refusal && !integrate.length,
      close_refusal: refusal,
      retro_prompt: retroPromptOf(ctx.vault, m.key),
      action: actionOf({ m, offer, holders, integrate, fog, refusal }),
    }
    return { data, text: textOf(data) }
  },
}
