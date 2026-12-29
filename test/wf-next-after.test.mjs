// `wf next-after <ref>` through the CLI: the one next action after a ticket resolves, read-only.
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { git, makeVault, map, noteText, seed, ticket, wf } from "./vault.mjs"

const T = (nn, fields = {}, body = "") => {
  const t = ticket(`r/e/issues/${nn}-t${nn}.md`, { title: `Ticket ${nn}`, ...fields })
  const answer = fields.status === "resolved" ? "\n## Answer\n\ndone\n" : ""
  return { path: t.path, text: noteText(t.frontmatter, `## Question\n\n**Q**\n${body}${answer}`) }
}
const DONE = { status: "resolved" }
const M = (fields = {}, body = "## Destination\n\nD\n") => {
  const m = map("r/e/map.md", fields)
  return { path: m.path, text: noteText(m.frontmatter, body) }
}
/** A seeded vault whose `## Tickets` block matches, and `next-after r/e#01` run in it. */
const after = (notes, ref = "r/e#01") => {
  const vault = seed(makeVault({ notes }))
  wf(vault, ["lint", "r/e", "--fix"])
  const head = git(vault, "rev-parse", "HEAD")
  const r = wf(vault, ["next-after", ref, "--json"])
  assert.equal(r.code, 0, r.stdout + r.stderr)
  assert.equal(git(vault, "rev-parse", "HEAD"), head, "next-after committed")
  assert.equal(git(vault, "status", "--porcelain"), "", "next-after wrote")
  return { vault, text: wf(vault, ["next-after", ref]).stdout, ...r.json.data }
}
const refs = (rows) => rows.map((r) => r.ref)

describe("wf next-after", () => {
  test("offers at most three round-1 tickets, and starts nothing", () => {
    const d = after([M(), T("01", DONE), ...["02", "03", "04", "05"].map((n) => T(n, { touches: [`${n}.md`] }))])
    assert.deepEqual(d.offer[0], { ref: "r/e#02", type: "task", title: "Ticket 02" })
    assert.deepEqual(refs(d.offer), ["r/e#02", "r/e#03", "r/e#04"])
    assert.deepEqual([d.action.kind, d.can_close], ["offer", false])
    assert.match(d.text, /next: .*list_sessions.*\(02, 03, 04\).*start nothing/)
  })

  test("only this map's tickets are offered", () => {
    const d = after([M(), T("01", DONE), map("r/other/map.md"), ticket("r/other/issues/01-x.md")])
    assert.deepEqual(d.offer, [])
  })

  test("names what holds the map: claimed, waiting, blocked, and a later round", () => {
    const d = after([
      M(),
      T("01", DONE),
      T("02", { status: "claimed", claimed_by: "session:abc", touches: ["a.md"] }),
      T("03", { status: "waiting", status_note: "PR 7" }),
      T("04", { blockers: ["[[02-t02]]"] }),
      T("05", { touches: ["a.md"] }),
    ])
    assert.deepEqual(d.holders.map((h) => [h.ref, h.state, h.why]), [
      ["r/e#02", "claimed", "claimed by session:abc"],
      ["r/e#03", "waiting", "PR 7"],
      ["r/e#04", "blocked", "blocked by r/e#02"],
      ["r/e#05", "held", "r/e#02: both touch a.md"],
    ])
    assert.deepEqual([d.action.kind, d.can_close], ["wait", false])
  })

  test("every ticket resolved: map-status done, then the retro prompt; and the map does close", () => {
    const d = after([M(), T("01", DONE)])
    assert.deepEqual([d.action.kind, d.can_close], ["close", true], d.text)
    assert.match(d.action.text, /wf map-status r\/e done.*own_initiative.*data\.retro_prompt/)
    const done = wf(d.vault, ["map-status", "r/e", "done", "--json"])
    assert.equal(done.code, 0, done.stdout)
    assert.equal(done.json.data.retro_prompt, d.retro_prompt)
  })

  test("a refusal of map-status done is reported with its fix", () => {
    const d = after([M(), T("01", { ...DONE, blockers: ["[[09-gone]]"] })])
    assert.deepEqual([d.action.kind, d.can_close], ["fix", false])
    const done = wf(d.vault, ["map-status", "r/e", "done", "--json"])
    assert.deepEqual(d.close_refusal, { message: done.json.error.message, details: done.json.error.details })
  })

  test("Not yet specified text is handed back to judge; a comment alone is not", () => {
    const fog = after([M({}, "## Destination\n\nD\n\n## Not yet specified\n\n- the refund path\n"), T("01", DONE)])
    assert.deepEqual([fog.action.kind, fog.not_yet_specified], ["fog", "- the refund path"])
    const none = after([M({}, "## Destination\n\nD\n\n## Not yet specified\n\n<!-- fog -->\n"), T("01", DONE)])
    assert.equal(none.action.kind, "close")
  })

  test("a feature branch with no integrate ticket for its repo: offer one, by frontmatter or body line", () => {
    const branch = "\n**Target branch:** `feat/e`\n"
    const d = after([M(), T("01", { ...DONE, target_repo: "app" }, branch)])
    assert.deepEqual([d.action.kind, d.can_close], ["integrate", false])
    assert.match(d.action.text, /wf new r\/e --type task --title "integrate app: feat\/e → <base branch>" --target-repo app/)
    assert.equal(after([M(), T("01", { ...DONE, target_branch: "feat/e" })]).action.kind, "integrate")
    assert.equal(after([M(), T("01", DONE, "\n**Target branch:** develop\n")]).action.kind, "close")
    assert.equal(after([M(), T("01", DONE, branch), T("02", { ...DONE, title: "Integrate: feat/e → develop" })]).action.kind, "close")
  })

  test("a branch or repo name a shell would act on is reported, never put in a command", () => {
    for (const fields of [
      { target_branch: "feat/$(touch pwned)" },
      { target_branch: "feat/`id`" },
      { target_branch: 'feat/x";id;"' },
      { target_branch: "feat/e", target_repo: "app;id" },
      { target_branch: "feat/e", target_repo: "--yes" },
    ]) {
      const d = after([M(), T("01", { ...DONE, ...fields })])
      assert.deepEqual([d.action.kind, d.can_close], ["fix", false], JSON.stringify(fields))
      assert.doesNotMatch(d.text, /wf new/)
    }
  })

  test("an integrate ticket that names a feature branch covers only that one", () => {
    const M1 = T("01", { ...DONE, target_branch: "feat/e-m1" })
    const M2 = T("02", { ...DONE, target_branch: "feat/e-m2" })
    const d = after([M(), M1, M2, T("03", { ...DONE, title: "integrate r: feat/e-m1 → develop" })])
    assert.equal(d.action.kind, "integrate")
    assert.match(d.action.text, /feat\/e-m2/)
    assert.doesNotMatch(d.action.text, /feat\/e-m1/)
    assert.equal(after([M(), M1, M2, T("03", { ...DONE, title: "integrate everything" })]).action.kind, "close")
  })

  test("a map that is not active offers nothing", () => {
    const d = after([M({ status: "paused", status_note: "later" }), T("01", DONE), T("02")])
    assert.deepEqual([d.offer, d.action.kind, d.can_close], [[], "inactive", false])
  })

  test("a ref that names no ticket is refused", () => {
    const vault = makeVault({ notes: [M(), T("01")] })
    assert.equal(wf(vault, ["next-after", "r/e#09"]).code, 2)
    assert.equal(wf(vault, ["next-after"]).code, 2)
  })
})
