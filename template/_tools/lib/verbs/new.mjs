// `wf new <repo/effort> --type research|prototype|grilling|task|R|P|G|T --title "…" [--question "…" | stdin] [--blocker ref]… [--target-repo R] [--touches glob]… [--card url] [--force] [--ref-only]`
// — — → open (spec *Verbs*: ticket transitions). NN is the effort's highest + 1, taken under the lock
// and written with an exclusive create, so two sessions never get the same number. The note gets the
// `## Question` / `## Answer` skeleton; the placeholder follows `language:` (Q36). `--card` names the
// work repo's card this ticket builds: the map's `## Build board` gets `- [ ] [#N](url) ↔ NN — title`
// in the same commit — the line `wf resolve` ticks (retro of dashboard-navigation, C). A title the
// effort already has is refused unless `--force`: a retried `wf new` (its output misread as a failure)
// made a second ticket (puff-mochi-ep01-v2 #19/#20). `--ref-only` prints just the new ref, for a script.
import { readFileSync } from "node:fs"
import { isatty } from "node:tty"
import { effortRefArg, oneLineFlag, touchesArg } from "../args.mjs"
import { formatRef, noteText, TICKET_TYPE_LETTERS, TICKET_TYPES } from "../core.mjs"
import { invariantError, usageError } from "../errors.mjs"
import { appendBoardLine, editFrontmatter } from "../edit.mjs"
import { report } from "../pipeline.mjs"
import { blockerArg, blockerLink, noMap } from "./ticket.mjs"

const SLUG_MAX = 60
const STDIN = 0
const CLOSED_MAP = ["done", "dropped"]

// A file-name slug from the title: letters, marks and digits of any script, joined by `-`.
// A long slug is cut to SLUG_MAX characters (code points), at a word boundary when it has one.
const slugOf = (title) => {
  const words = title.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")
  const chars = [...words]
  if (chars.length <= SLUG_MAX) return words || "ticket"
  const cut = chars.slice(0, SLUG_MAX).join("")
  const atBoundary = chars[SLUG_MAX] === "-" ? cut : cut.replace(/-[^-]*$/, "")
  return atBoundary.replace(/-+$/, "") || cut
}

const oneLine = (name, value) => oneLineFlag("new", name, value)

const NO_QUESTION = 'new needs the question: --question "…" or on stdin'

// Whatever is piped to stdin, read to its end (never a terminal — it would wait for typing). `isatty`
// leaves fd 0 blocking; touching `process.stdin` would make a slow pipe fail with EAGAIN.
const stdinText = () => {
  if (isatty(STDIN)) return ""
  try {
    return readFileSync(STDIN, "utf8")
  } catch (e) {
    throw usageError(`cannot read the question from stdin: ${e.message} — pass --question "…"`)
  }
}

// The question: `--question`, else stdin; line endings as the skeleton's.
const questionOf = (question) => {
  const text = (question ?? stdinText()).replace(/\r\n?/g, "\n").trim()
  if (!text) throw usageError(NO_QUESTION)
  return text
}

// The type a `--type` names: the full word, or its letter (`T`, `t`) as a chip title writes it.
const TYPE_HINT = `${TICKET_TYPES.join(", ")} (or ${Object.keys(TICKET_TYPE_LETTERS).join("/")})`
const typeOf = (type) => {
  if (TICKET_TYPES.includes(type)) return type
  const full = typeof type === "string" ? TICKET_TYPE_LETTERS[type.toUpperCase()] : undefined
  if (!full) throw usageError(`--type must be one of ${TYPE_HINT}, got ${JSON.stringify(type ?? "")}`)
  return full
}

// The effort a new ticket goes in: it must have a map that isn't closed. `draft` (charting), `active`
// and `paused` (planning onto a parked map) take new tickets; a missing or unknown status is lint's to report.
const effortOf = (input, ctx) => {
  const key = effortRefArg(input, ctx)
  const m = ctx.index.maps.get(key)
  if (!m) throw noMap(key, "a ticket goes in an effort that has one")
  if (CLOSED_MAP.includes(m.status))
    throw invariantError(`map ${key} is ${m.status} — a ticket can't be added to a done or dropped map`, { fix: `wf map-status ${key} active` })
  return { repo: m.repo, effort: m.effort, key }
}

// The next NN in the effort, counting every ticket file, duplicates included.
const nextNn = (index, key) => {
  const tickets = (index.efforts.get(key)?.tickets ?? []).map((t) => t.nn)
  const duplicates = index.duplicates.filter((d) => d.ref.startsWith(`${key}#`)).map((d) => Number(d.ref.split("#").pop()))
  return Math.max(0, ...tickets, ...duplicates) + 1
}

// The effort's ticket that already has this title (case and spacing aside), or undefined.
const sameTitle = (a, b) => a.toLowerCase().replace(/\s+/g, " ") === b.toLowerCase().replace(/\s+/g, " ")
const titleTaken = (index, key, title) => (index.efforts.get(key)?.tickets ?? []).find((t) => t.title && sameTitle(t.title, title))

const assertNewTitle = (ctx, key, title, force) => {
  const taken = force ? undefined : titleTaken(ctx.index, key, title)
  if (!taken) return
  throw invariantError(`${taken.ref} (${taken.status}) already has the title ${JSON.stringify(title)} — wf new would make a second ticket`, {
    fix: [`wf show ${taken.ref}`, "the same wf new with --force, when a second ticket is meant"],
  })
}

// A card's link text: `#N` from an issue or PR URL's trailing number, else the URL itself.
const CARD_NUMBER_RE = /\/(\d+)\/?(?:[?#].*)?$/
const cardArg = (card) => {
  const url = oneLine("card", card)
  if (!/^https?:\/\/\S+$/.test(url)) throw usageError(`--card must be the card's URL (http… or https…), got ${JSON.stringify(url)}`)
  return url
}
const boardLine = (url, nn, title) => {
  const number = CARD_NUMBER_RE.exec(url)?.[1]
  return `- [ ] [${number ? `#${number}` : url}](${url}) ↔ ${nn} — ${title}`
}

// The map's edit that adds the card's Build board line, or none without `--card`.
const boardEdit = (ctx, key, card, nn, title) => {
  if (card === null) return []
  const mapPath = ctx.index.maps.get(key).path
  return [{ path: mapPath, text: appendBoardLine(ctx.textOf(mapPath), boardLine(card, nn, title)) }]
}

const skeleton = (fields, question, language) =>
  editFrontmatter("---\n---\n", Object.entries(fields)) +
  ["", "## Question", "", question, "", "## Answer", "", noteText("answerPlaceholder", language), ""].join("\n")

export default {
  name: "new",
  summary: "— → open: a new ticket with the next NN",
  usage: 'wf new <repo/effort> --type research|prototype|grilling|task|R|P|G|T --title "…" [--question "…" | stdin] [--blocker ref]… [--target-repo R] [--touches glob]… [--card url] [--force] [--ref-only] [--json]',
  flags: { type: "string", title: "string", question: "string", blocker: "strings", "target-repo": "string", touches: "strings", card: "string", force: "boolean", "ref-only": "boolean" },
  minPositionals: 1,
  maxPositionals: 1,
  writes: () => true,
  prepare({ flags, positionals }) {
    const targetRepo = flags["target-repo"] === undefined ? null : oneLine("target-repo", flags["target-repo"])
    const title = oneLine("title", flags.title)
    const touches = flags.touches === undefined ? null : touchesArg("new", flags.touches)
    const card = flags.card === undefined ? null : cardArg(flags.card)
    return { flags: { ...flags, type: typeOf(flags.type), title, targetRepo, touches, card, question: questionOf(flags.question) }, positionals }
  },
  plan(ctx, { flags, positionals }) {
    const home = effortOf(positionals[0], ctx)
    assertNewTitle(ctx, home.key, flags.title, flags.force === true)
    const blockers = (flags.blocker ?? []).map((input) => blockerArg(input, ctx, home))
    const ref = formatRef({ ...home, nn: nextNn(ctx.index, home.key) })
    const nn = ref.split("#").pop()
    const path = `${home.key}/issues/${nn}-${slugOf(flags.title)}.md`
    // A new ticket has no inlinks yet, so its blockers can't close a cycle.
    const links = [...new Set(blockers.map((b) => blockerLink(home.key, b)))]
    const fields = { type: flags.type, status: "open", status_since: ctx.today, title: flags.title, blockers: links }
    const optional = { target_repo: flags.targetRepo, touches: flags.touches }
    const written = { ...fields, ...Object.fromEntries(Object.entries(optional).filter(([, v]) => v !== null)) }
    const text = skeleton(written, flags.question, ctx.config.language)
    const edits = [{ path, text, create: true }, ...boardEdit(ctx, home.key, flags.card, nn, flags.title)]
    const board = flags.card === null ? {} : { card: flags.card }
    return { ref, edits, data: { ref, path, ...fields, ...optional, ...board } }
  },
  report: (outcome, { flags }) => {
    const said = report(outcome, `created ${outcome.ref} at ${outcome.data.path}${outcome.data.card ? " · added its ## Build board line" : ""}`)
    return flags["ref-only"] ? { ...said, text: outcome.ref } : said
  },
}
