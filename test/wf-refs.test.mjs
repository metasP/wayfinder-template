// The ref forms a session types (`repo/effort NN`, a bare `NN` where the effort is known), the gist
// `wf resolve` takes from the answer, the `--by` a holder refusal names, and that a refused call writes
// nothing — the calls that broke in the product-knowledge/team-writeback retro (2026-11-11).
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { git, makeVault, map, read, seed, ticket, wf } from "./vault.mjs"

const NO_SESSION = { CLAUDE_CODE_SESSION_ID: undefined }
const run = (vault, args) => wf(vault, args, { env: NO_SESSION })

const MAP_BODY = "# The map\n\n## Destination\n\nSomewhere.\n\n## Notes\n\nnone\n\n## Decisions so far\n\n## Out of scope\n\n"
const vaultWith = (notes) => seed(makeVault({ notes }))
const effort = (tickets, key = "r/e") => [{ ...map(`${key}/map.md`), body: MAP_BODY }, ...tickets]
const withBody = (note, body) => ({ ...note, body })
const answered = (answer) => `\n## Question\n\nq\n\n## Answer\n\n${answer}\n`

const statusOf = (vault, rel) => /^status: (\S+)$/m.exec(read(vault, rel))[1]
const head = (vault) => git(vault, "rev-parse", "HEAD")

describe("repo/effort NN — a map and a ticket number as two arguments", () => {
  test("claim, show and resolve read it as repo/effort#NN", () => {
    const vault = vaultWith(effort([withBody(ticket("r/e/issues/12-a.md"), answered("Done."))]))
    const claimed = run(vault, ["claim", "r/e", "12", "--by", "me", "--json"])
    assert.equal(claimed.code, 0, claimed.stderr)
    assert.equal(claimed.json.data.ref, "r/e#12")
    assert.equal(run(vault, ["show", "r/e", "12", "--json"]).json.data.ref, "r/e#12")
    const resolved = run(vault, ["resolve", "r/e", "12", "--gist", "g"])
    assert.equal(resolved.code, 0, resolved.stderr)
    assert.equal(statusOf(vault, "r/e/issues/12-a.md"), "resolved")
  })

  test("a bare NN with no effort names the tickets it could mean, and claims nothing", () => {
    const vault = vaultWith([...effort([ticket("r/e/issues/12-a.md")]), ...effort([ticket("r/f/issues/12-b.md")], "r/f")])
    const before = head(vault)
    const r = run(vault, ["claim", "12", "--by", "me"])
    assert.equal(r.code, 2)
    assert.match(r.stderr, /^wf: cannot read "12" as a ticket ref — use repo\/effort#NN · repo\/effort NN/m)
    assert.match(r.stderr, /tickets numbered 12 on open maps: r\/e#12 · r\/f#12/)
    assert.equal(head(vault), before)
  })

  test("a third argument after the joined ref is still too many", () => {
    const vault = vaultWith(effort([ticket("r/e/issues/01-a.md")]))
    const r = run(vault, ["claim", "r/e", "01", "extra", "--by", "me"])
    assert.equal(r.code, 2)
    assert.match(r.stderr, /unexpected argument "extra"/)
  })

  test("wf help lists the ref forms", () => {
    const r = run(vaultWith(effort([])), ["help"])
    assert.match(r.stdout, /repo\/effort NN/)
    assert.match(r.stdout, /may also be NN alone: that ticket in the same effort/)
  })
})

describe("a bare NN as a blocker is a ticket of the same effort", () => {
  for (const blocker of ["01", "#01", "1"])
    test(`wf new --blocker ${blocker}`, () => {
      const vault = vaultWith(effort([ticket("r/e/issues/01-a.md")]))
      const r = run(vault, ["new", "r/e", "--type", "task", "--title", "B", "--question", "q", "--blocker", blocker, "--json"])
      assert.equal(r.code, 0, r.stderr)
      assert.deepEqual(r.json.data.blockers, ["[[01-a]]"])
    })

  test("wf block r/e#02 01", () => {
    const vault = vaultWith(effort([ticket("r/e/issues/01-a.md"), ticket("r/e/issues/02-b.md")]))
    const r = run(vault, ["block", "r/e#02", "01", "--json"])
    assert.equal(r.code, 0, r.stderr)
    assert.deepEqual(r.json.data.blockers, ["[[01-a]]"])
  })
})

describe("wf resolve without --gist", () => {
  const cases = [
    ["Done.", "Done."],
    ["- **PR merged** into main.\n- more", "PR merged into main."],
    ["### Outcome: kept as is\n\ndetail", "Outcome: kept as is"],
  ]
  for (const [answer, gist] of cases)
    test(`takes ${JSON.stringify(gist)} from the answer`, () => {
      const vault = vaultWith(effort([withBody(ticket("r/e/issues/01-a.md", { status: "claimed", claimed_by: "me" }), answered(answer))]))
      const r = run(vault, ["resolve", "r/e#01"])
      assert.equal(r.code, 0, r.stderr)
      assert.match(r.stdout, /\(gist: the answer's first line\)/)
      assert.match(read(vault, "r/e/map.md"), new RegExp(`^- \\[\\[01-a\\]\\]: ${gist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"))
    })

  test("an empty --gist is still refused", () => {
    const vault = vaultWith(effort([withBody(ticket("r/e/issues/01-a.md", { status: "claimed", claimed_by: "me" }), answered("Done."))]))
    const r = run(vault, ["resolve", "r/e#01", "--gist", "  "])
    assert.equal(r.code, 2)
    assert.match(r.stderr, /--gist needs the one-line decision/)
  })
})

describe("a refused call writes nothing", () => {
  const refusals = [
    ["a flag and its value in one argument", ["--blocker r/e#01"], /--blocker and its value arrived as one argument/],
    ["an unknown flag", ["--target-branch", "feat/x"], /unknown flag --target-branch/],
    ["a blocker that is no ticket", ["--blocker", "09"], /blocker r\/e#09 resolves to no ticket/],
    ["a bad --type", ["--type", "story"], /--type must be one of/],
  ]
  for (const [what, extra, message] of refusals)
    test(`wf new with ${what}`, () => {
      const vault = vaultWith(effort([ticket("r/e/issues/01-a.md")]))
      const before = head(vault)
      const args = ["new", "r/e", "--type", "task", "--title", "B", "--question", "q", ...extra]
      const r = run(vault, args)
      assert.notEqual(r.code, 0)
      assert.match(r.stderr, message)
      assert.equal(head(vault), before, "no commit")
      assert.deepEqual(readdirSync(join(vault, "r/e/issues")), ["01-a.md"])
      assert.ok(!existsSync(join(vault, "r/e/issues/02-b.md")))
    })
})
