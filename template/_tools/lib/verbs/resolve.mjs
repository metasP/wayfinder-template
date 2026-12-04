// `wf resolve <ref> [--gist "…"]` — claimed/waiting → resolved, and `--out-of-scope`: open/claimed →
// resolved (spec *Verbs*: ticket transitions; Q24). The ticket needs a real `## Answer` (not empty, not
// the skeleton's placeholder in any language). The map is re-read under the lock and gets one line,
// `- [[NN-slug]]: <gist>` (no `--gist`: the answer's first line), under *Decisions so far* (or *Out of scope*), so a concurrent resolve's
// line is never overwritten. The claim, wait note and wait date are cleared. `--answer-file` writes the
// ticket's `## Answer` in the main checkout from a file first, in the same commit — the way a session in a
// vault worktree resolves, since wf reads only the main checkout (the file may be the worktree's copy of
// the ticket: its `## Answer` section is taken). The map's `## Build board` lines bound to the ticket
// (`↔ NN`) are ticked in the same edit (lib/build-board.mjs) — not for --out-of-scope.
import { readFileSync } from "node:fs"
import { resolve as resolvePath } from "node:path"
import { ticketArg } from "../args.mjs"
import { NOTE_TEXT } from "../core.mjs"
import { appendToSection, editFrontmatter, replaceSection, sectionText, tickBuildBoard } from "../edit.mjs"
import { invariantError, usageError } from "../errors.mjs"
import { report } from "../pipeline.mjs"
import { assertTransition, noMap } from "./ticket.mjs"

const OUT_OF_SCOPE = "--out-of-scope"
const tickedNote = (n) => (n ? ` · ticked ${n} Build board line${n === 1 ? "" : "s"}` : "")
const PLACEHOLDERS = new Set(Object.values(NOTE_TEXT.answerPlaceholder))

// `--gist`, checked before the lock; undefined when it isn't given (the answer's first line is used).
const gistArg = (gist) => {
  if (gist === undefined) return undefined
  const text = gist.trim()
  if (!text) throw usageError('--gist needs the one-line decision the map records: --gist "…"')
  if (/[\r\n]/.test(text)) throw usageError("--gist must be one line")
  return text
}

// The gist when `--gist` isn't given: the answer's first line of text, without a list bullet, heading
// marks or bold — what a one-line decision usually opens with.
const gistOfAnswer = (answer) => {
  const line = answer.split("\n").map((l) => l.trim()).find((l) => l && !/^(```|~~~|<!--|---$)/.test(l))
  return line?.replace(/^(?:[-*+]\s+|\d+[.)]\s+|#{1,6}\s+|>\s*)+/, "").replace(/^\*\*(.+?)\*\*/, "$1").trim() || undefined
}

// The answer a file holds: its `## Answer` section when it has one, else all of it.
const answerFileArg = (path) => {
  if (path === undefined) return undefined
  let text
  try {
    text = readFileSync(resolvePath(path), "utf8").replace(/\r\n?/g, "\n")
  } catch (e) {
    throw usageError(`cannot read --answer-file ${path}: ${e.message}`)
  }
  const answer = (sectionText(text, "Answer") ?? text).trim()
  if (!answer || PLACEHOLDERS.has(answer)) throw usageError(`--answer-file ${path} holds no answer (empty, or the placeholder)`)
  return answer
}

const assertAnswered = (t, text) => {
  const answer = sectionText(text, "Answer")?.trim()
  if (answer && !PLACEHOLDERS.has(answer)) return
  throw invariantError(`${t.ref} has no answer — resolve needs a non-empty ## Answer that isn't the placeholder`, {
    fix: `write the answer under ## Answer in ${t.path} (or into a file: --answer-file <file>), then rerun`,
  })
}

export default {
  name: "resolve",
  summary: "claimed/waiting → resolved, the decision added to the map (no --gist: the answer's first line); a waiting ticket needs no release or claim first (--out-of-scope: open/claimed)",
  usage: 'wf resolve <ref> [--gist "…"] [--answer-file <file>] [--out-of-scope] [--json]',
  flags: { gist: "string", "answer-file": "string", "out-of-scope": "boolean" },
  minPositionals: 1,
  maxPositionals: 1,
  writes: () => true,
  prepare: (args) => {
    const gist = gistArg(args.flags.gist)
    return { ...args, flags: { ...args.flags, gist }, answer: answerFileArg(args.flags["answer-file"]) }
  },
  plan(ctx, { flags, positionals, answer }) {
    const outOfScope = flags["out-of-scope"] === true
    const t = ticketArg(positionals[0], ctx)
    assertTransition(t, "resolve", { flag: outOfScope ? OUT_OF_SCOPE : undefined })
    const text = answer === undefined ? ctx.textOf(t.path) : replaceSection(ctx.textOf(t.path), "Answer", answer)
    if (!outOfScope) assertAnswered(t, text)
    const gist = flags.gist ?? gistOfAnswer(sectionText(text, "Answer")?.trim() ?? "")
    if (!gist || PLACEHOLDERS.has(gist))
      throw usageError(`resolve needs --gist "…": ${t.ref} has no answer to take the map's one-line decision from`)
    const changes = [["status", "resolved"], ["status_since", ctx.today], ["claimed_by", null], ["status_note", null], ["wait_until", null]]
    const m = ctx.index.maps.get(t.effortKey)
    if (!m) throw noMap(t.effortKey, "the decision goes in the map")
    const section = outOfScope ? "Out of scope" : "Decisions so far"
    const decided = appendToSection(ctx.textOf(m.path), section, `- [[${t.name}]]: ${gist}`)
    // An out-of-scope ticket's card was never done: its board line stays open for a person to settle.
    const board = outOfScope ? { text: decided, ticked: [] } : tickBuildBoard(decided, Number(t.nn))
    const edits = [
      { path: t.path, text: editFrontmatter(text, changes) },
      { path: m.path, text: board.text },
    ]
    const data = {
      ref: t.ref,
      status: "resolved",
      status_since: ctx.today,
      out_of_scope: outOfScope,
      gist,
      gist_from_answer: flags.gist === undefined,
      section,
      answer_written: answer !== undefined,
      board_ticked: board.ticked,
    }
    return { ref: t.ref, edits, data }
  },
  report: (outcome) => {
    const from = outcome.data.gist_from_answer ? " (gist: the answer's first line)" : ""
    const ticked = tickedNote(outcome.data.board_ticked.length)
    return report(outcome, `resolved ${outcome.ref} → ${outcome.data.section}${from}${ticked}`)
  },
}
