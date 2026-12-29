// `wayfinder-next` against the `wf` CLI (spec docs/specs/ticket-store.md, user story 23; issue #25): the
// skill ranks from `wf frontier` and allocates run numbers with `wf bump-runs`, every `wf` command it
// spells out parses against the verb it names, and the output fields it reads exist — so a renamed verb,
// flag or field turns this red, not a chip run.
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { git, makeVault, map, read, seed, ticket, wf } from "./vault.mjs"
import { assertCommandsParse, wfCommands } from "./wf-doc.mjs"

const DIR = new URL("../skills/wayfinder-next/", import.meta.url)
const files = Object.fromEntries(readdirSync(DIR).map((f) => [f, readFileSync(new URL(f, DIR), "utf8")]))
const SKILL = files["SKILL.md"]
const FLAGS = files["flags.md"]
const EMPTY = files["empty-frontier.md"]
const FILL = files["chip-prompt.md"]
const [EN, TH] = [files["chip-prompt.en.md"], files["chip-prompt.th.md"]]
const ALL = Object.values(files).join("\n")
const commands = wfCommands(ALL)

// A chip prompt file's `## heading` section, and the fenced lines in it: `{ PR: "…", … }` by label.
const sectionOf = (text, heading) => text.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? ""
const promptOf = (text) => sectionOf(text, "Prompt").match(/```\n([\s\S]*?)\n```/)[1]
const linesOf = (text, heading) =>
  Object.fromEntries([...sectionOf(text, heading).matchAll(/(?:^|\n)([^\n`]+):\n\n```\n([^\n]*)\n```/g)].map((m) => [m[1], m[2]]))
const LANGS = [["en", EN], ["th", TH]]

describe("wayfinder-next skill", () => {
  test("SKILL.md holds the steps only: under 10K characters, a short description that keeps its trigger phrases", () => {
    assert.ok(SKILL.length < 10_000, `SKILL.md is ${SKILL.length} characters`)
    const description = SKILL.match(/^description: (.*)$/m)[1]
    assert.ok(description.length <= 420, `the description is ${description.length} characters`)
    assert.doesNotMatch(description, /: /, "a `: ` breaks the unquoted YAML value")
    for (const phrase of ["create wayfinder chip", "next wayfinder session", "chip for next ticket", "wayfinder chip"])
      assert.ok(description.includes(`"${phrase}"`), phrase)
    for (const [, text] of LANGS) assert.ok(!SKILL.includes(promptOf(text).slice(-200)), "a chip template is in SKILL.md")
  })

  test("SKILL.md names every sibling file, and every file or anchor named exists", () => {
    for (const f of Object.keys(files)) if (f !== "SKILL.md") assert.ok(SKILL.includes(`\`${f}\``), `SKILL.md never names ${f}`)
    const anchor = (h) => h.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-")
    for (const [f, text] of Object.entries(files)) {
      for (const [, name] of text.matchAll(/`([\w.-]+\.md)`/g))
        assert.ok(name in files || name === "map.md", `${f} names ${name}, which is not in the skill`)
      const anchors = [...text.matchAll(/^#+ (.+)$/gm)].map((m) => anchor(m[1]))
      for (const [, to] of text.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(anchors.includes(to), `${f} links #${to}`)
    }
  })

  test("runs wf frontier --json and wf bump-runs by absolute path", () => {
    assert.match(SKILL, /node __VAULT__\/_tools\/wf\.mjs frontier --effort <repo\/effort> --json/)
    assert.match(SKILL, /node __VAULT__\/_tools\/wf\.mjs bump-runs \S+ --count \S+ --json/)
  })

  test("every wf command it spells out parses against the real verb", () => {
    assertCommandsParse(commands)
  })

  test("both languages carry the same placeholders, and chip-prompt.md explains each optional line", () => {
    const slots = (text) => [...promptOf(text).matchAll(/^<[a-z ]+>$/gm)].map((m) => m[0])
    assert.deepEqual(slots(EN), slots(TH))
    for (const slot of slots(EN)) assert.ok(FILL.includes(`| \`${slot}\` |`), `chip-prompt.md doesn't say what fills ${slot}`)
    for (const heading of ["`<start check line>`", "`<merge line>`", "`<sibling line>`"])
      assert.deepEqual(Object.keys(linesOf(EN, heading)), Object.keys(linesOf(TH, heading)), heading)
  })

  test("the PR merge line: the session owns the merge, on one go-ahead, by one route", () => {
    const [en, th] = LANGS.map(([, text]) => linesOf(text, "`<merge line>`").PR)
    assert.match(en, /one go-ahead.*one route, a PR.*rebase origin\/main.*gh pr create.*CI is green.*gh pr merge.*pull --ff-only.*then resolve/)
    assert.match(th, /go-ahead ครั้งเดียว.*ทางเดียวคือ PR.*rebase origin\/main.*gh pr create.*CI เขียว.*gh pr merge.*pull --ff-only.*resolve/)
    for (const line of [en, th]) assert.match(line, /reset/, "the prompt does not forbid resetting main")
  })

  test("a repo with no remote gets a merge line with no origin, no PR and no CI, picked by git remote", () => {
    assert.match(FILL, /`<merge line>`[^\n]*git -C <main checkout> remote/)
    for (const [, text] of LANGS) {
      const line = linesOf(text, "`<merge line>`")["no remote"]
      for (const gone of ["origin", "gh pr", "CI", "fetch", "push"]) assert.ok(!line.includes(gone), `the no-remote line says ${gone}`)
      assert.match(line, /git rebase main[^\n]*test[^\n]*git -C <main checkout> merge --ff-only <branch>[^\n]*resolve/)
      assert.match(line, /reset/)
      assert.match(sectionOf(text, "`<merge script line>`"), /sh scripts\/tools\/merge_ticket\.sh <branch>/)
    }
    assert.match(FILL, /`<merge script line>`[^\n]*\*\*no remote\*\*[^\n]*merge_ticket\.sh/)
  })

  test("the go-ahead is the user's own words in the chip; a relayed approval doesn't count", () => {
    for (const line of Object.values(linesOf(EN, "`<merge line>`"))) assert.match(line, /typed by the user in this session.*relayed.*doesn't count/)
    for (const line of Object.values(linesOf(TH, "`<merge line>`"))) assert.match(line, /ผู้ใช้พิมพ์เองในหน้านี้.*ส่งต่อ.*ไม่นับ/)
    assert.match(SKILL, /\*\*Approval happens in the chip\.\*\*[^\n]*never relay/)
    assert.match(promptOf(EN), /^Check gates and the go-ahead: the user answers them in this chip itself[^\n]*wrap_up/m)
    assert.match(promptOf(TH), /^ด่านตรวจและคำผ่าน: ผู้ใช้ตอบด่านตรวจ\/ผ่าน ใน chip นี้เอง[^\n]*wrap_up/m)
    assert.match(SKILL, /Answer check gates and approve each ticket in that chip itself/)
  })

  test("the chip's cwd and its Repo paths line come from wf repo-path, never a guess", () => {
    assert.match(SKILL, /`cwd`: `data\.path` of `wf repo-path <repo>`[^\n]*Never build the path[^\n]*ask the user/)
    assert.match(FILL, /`<target repo>` \/ `<main checkout>`[^\n]*wf repo-path <target repo> --json/)
    assert.match(promptOf(EN), /^Repo paths: <target repo> = <main checkout> · vault = __VAULT__ — [^\n]*never guess/m)
    assert.match(promptOf(TH), /^ที่อยู่ของ repo: <target repo> = <main checkout> · vault = __VAULT__ — [^\n]*ห้ามเดา/m)
  })

  test("the chip prompt carries the ticket, the map's decisions and a wf cheat sheet", () => {
    for (const [, text] of LANGS) {
      const prompt = promptOf(text)
      assert.match(prompt, /^<question>$/m)
      assert.match(prompt, /^<decisions>$/m)
      for (const verb of ["claim", "show", "resolve", "next-after", "wait", "release", "touches", "lint", "map-status"])
        assert.match(prompt, new RegExp(`node __VAULT__/_tools/wf\\.mjs ${verb} `), `the cheat sheet has no wf ${verb}`)
      assert.match(prompt, /resolve <ref> --gist "[^"]*" --answer-file /)
      assert.match(prompt, /`echo ---`/)
      assert.doesNotMatch(prompt, /fog|has no file yet|ยังไม่มีไฟล์/)
    }
    assert.match(FILL, /`<question>`[^\n]*verbatim/)
    assert.match(FILL, /`<decisions>`[^\n]*verbatim/)
  })

  test("the chip leaves the Decisions so far line to wf resolve", () => {
    assert.match(promptOf(EN), /wf resolve — it writes[^\n]*"Decisions so far"[^\n]*never edit/)
    assert.match(promptOf(TH), /wf resolve — มันเขียน[^\n]*"Decisions so far"[^\n]*ห้ามแก้/)
  })

  test("after resolving, the chip runs wf next-after instead of loading the skill", () => {
    assert.match(promptOf(EN), /^Right after the resolve[^\n]*next-after[^\n]*`next:`[^\n]*Don't load the wayfinder-next skill/m)
    assert.match(promptOf(TH), /^resolve แล้ว[^\n]*next-after[^\n]*`next:`[^\n]*ไม่ต้องโหลด skill wayfinder-next/m)
    assert.match(SKILL, /^\| `after <NN>` \| run `wf next-after /m)
    assert.match(SKILL, /\*\*Report changes only\.\*\*/)
  })

  test("a vault adds its own chip lines in _local/chip-lines.md", () => {
    assert.match(FILL, /If `__VAULT__\/_local\/chip-lines\.md` exists, read it and apply it to every prompt/)
    for (const heading of ["## Every chip", "## When <condition>", "## Instead of <merge line>"]) assert.ok(FILL.includes(`\`${heading}\``), heading)
    assert.match(FILL, /No such file → leave `<vault lines>` out/)
    for (const [, text] of LANGS) assert.match(promptOf(text), /^<vault lines>$/m)
  })

  test("a vault-only ticket's chip runs in the vault's main checkout and has a way out of a worktree", () => {
    assert.match(sectionOf(SKILL, "Vault-only ticket"), /`use_worktree: false`, `cwd: __VAULT__` always/)
    for (const [, text] of LANGS)
      assert.match(linesOf(text, "`<start check line>`")["vault-only"], /--show-toplevel[^\n]*__VAULT__[^\n]*git rebase main[^\n]*git -C __VAULT__ merge --ff-only <branch>/)
  })

  test("a ticket sharing files with a waiting sibling is stacked on its PR; the chip names tickets, not branches", () => {
    const siblings = sectionOf(FLAGS, "Siblings in flight")
    assert.match(siblings, /`waiting`, its note names a PR \| add the \*\*stack\*\* line/)
    assert.match(FLAGS, /^\| \*\*sibling without a PR\*\* \|/m)
    for (const [, text] of LANGS) assert.deepEqual(Object.keys(linesOf(text, "`<sibling line>`")), ["stack", "sibling"])
  })

  test("a ticket that builds on an open PR is flagged, and its chip and the map's Notes say merge #NN first", () => {
    assert.match(FLAGS, /^\| \*\*PR not merged\*\* \|[^\n]*gh pr view NN --json state[^\n]*OPEN/m)
    assert.match(FLAGS, /- `en`: `⚠️ This ticket builds on PR #73, which is not merged — merge #73 first/)
    assert.match(FLAGS, /- `th`: `⚠️ ใบนี้ต่อยอดบน PR #73 ที่ยังไม่ merge — merge #73 ก่อน/)
    assert.match(FLAGS, /add the line `- ใบ <NN> ต่อยอดบน PR #<N> — merge #<N> ก่อน`/)
  })

  test("starts sessions with start_session user_asked, on a branch named after the ticket, and never works the ticket", () => {
    assert.doesNotMatch(ALL, /spawn_task/)
    assert.match(SKILL, /mcp__ccd_session__start_session/)
    assert.match(SKILL, /`initiation`: \*\*`"user_asked"`\*\*[^\n]*Never `"offer"`/)
    assert.match(SKILL, /`branch_name`: \*\*`<effort>-<NN>`\*\*[^\n]*branch only[^\n]*recycle/)
    assert.match(SKILL, /\*\*This session never works the ticket\*\*[^\n]*never runs `wf claim`/)
  })

  test("always passes model: this session's by default, Sonnet only for mechanical or read-only tickets, no version", () => {
    const bullet = SKILL.match(/^ {3}- `model`: .*$/m)[0]
    assert.match(bullet, /\*\*always pass it\*\*.*this session's own model id.*Sonnet id only.*mechanical or read-only.*Never lower for payments, auth, migrations, order-paid or design/)
    assert.doesNotMatch(ALL, /\b(?:opus|sonnet|haiku|claude)[- ]\d/i, "a model version is hard-coded")
    assert.match(sectionOf(EMPTY, "Complete map"), /`model` this session's own id/)
  })

  test("closes a complete map with wf map-status done and leaves a /retro card from its retro_prompt", () => {
    const complete = sectionOf(EMPTY, "Complete map")
    assert.match(complete, /node __VAULT__\/_tools\/wf\.mjs map-status \S+ done --json/)
    assert.match(complete, /`"own_initiative"`[^\n]*`data\.retro_prompt`/)
  })

  test("checks where each session landed, and warns", () => {
    const step = SKILL.match(/^7\. .*$/m)[0]
    assert.match(step, /mcp__ccd_session_mgmt__list_sessions` `\{"linked": true\}`/)
    assert.match(step, /\*\*Warn\*\*[^\n]*`<effort>-<NN>`[^\n]*not in the ticket's repo[^\n]*recycled folder[^\n]*leave it/)
  })

  test("a chip stops at the start only when it is in another repo, not over a branch or folder name", () => {
    const [en, th] = LANGS.map(([, text]) => linesOf(text, "`<start check line>`").repo)
    assert.match(en, /git rev-parse --show-toplevel must print <main checkout> or one of its worktrees.*Another repo: stop and report\. Nothing else/)
    assert.match(th, /git rev-parse --show-toplevel ต้องพิมพ์ <main checkout> หรือ worktree ของมัน.*เป็น repo อื่น ให้หยุดแล้วรายงาน · นอกนั้นไม่ใช่เหตุให้หยุด/)
    for (const line of [en, th]) assert.doesNotMatch(line, /show-current/)
  })

  test("no chip prompt moves the session to another worktree", () => {
    for (const [, text] of LANGS) {
      assert.ok(linesOf(text, "`<start check line>`").repo, "no start check for a repo ticket")
      for (const gone of ["EnterWorktree", "ExitWorktree", "git worktree add", "switch --detach"]) assert.ok(!text.includes(gone), gone)
      const prompt = promptOf(text)
      assert.ok(prompt.indexOf("<start check line>") < prompt.indexOf("wf.mjs claim"), "the check comes after the claim")
    }
  })

  test("takes the batch from the frontier's round 1, leaving ranking and run numbers to wf", () => {
    assert.match(SKILL, /\*\*The batch is the first 3 rows with `round: 1`\*\*/)
    assert.match(SKILL, /`collides_with`[^\n]*`collisions` gives each one with its `reason`/)
    assert.match(SKILL, /`wf touches <ref> <glob>…`/)
    assert.doesNotMatch(ALL, /\bruns:/, "the skill still edits runs: itself")
    assert.doesNotMatch(ALL, /urgen|unblocks the most|lowest[- ]number|tie-break|parallel-safe/i, "the skill still ranks")
  })

  // Issue #36: the fog ticket is commissioned with `wf new`, which takes NN under the lock and writes the
  // file — the guard refuses a hand-made create, and a guessed NN can collide.
  test("commissions a fog ticket with wf new, never a reserved NN or a hand-made file", () => {
    assert.match(EMPTY, /node __VAULT__\/_tools\/wf\.mjs new \S+ --type \S+ --title "[^"`]*" --question "[^"`]*" --json/)
    assert.match(EMPTY, /\*\*NN\*\* is the number after `#` in `data\.ref`/, "the chip's NN is not the one wf new printed")
    assert.doesNotMatch(ALL, /reserv/i, "the skill still reserves an NN")
    assert.doesNotMatch(ALL, /highest(?: existing NN)? \+ 1/, "the skill still computes NN = highest + 1")
    assert.doesNotMatch(ALL, /แตกเป็น issues\/|สร้างไฟล์[^\n]*issues\//, "the skill still tells a session to create a ticket file")
    for (const [sentence] of ALL.matchAll(/[^.\n]*\b(?:creat|writ)\w*\b[^.\n]*issues\/[^.\n]*/gi))
      assert.match(sentence, /\bnever\b/i, `the skill still tells a session to create a ticket file: ${sentence}`)
  })

  test("an empty frontier checks the PRs that waiting tickets wait on, and offers to resolve the merged ones here", () => {
    const waiting = sectionOf(EMPTY, "Waiting on a PR")
    assert.match(waiting, /node __VAULT__\/_tools\/wf\.mjs show <ref> --json/)
    assert.match(waiting, /node __VAULT__\/_tools\/wf\.mjs resolve <ref> --answer-file <file> --gist "…"/)
    assert.match(waiting, /\*\*Resolve here\*\* · \*\*Leave it\*\*/)
  })

  test("a map with every ticket resolved gets exactly one ticket file, written and committed by wf new", () => {
    const vault = seed(
      makeVault({
        notes: [
          map("r/e/map.md"),
          ticket("r/e/issues/01-one.md", { status: "resolved" }),
          ticket("r/e/issues/02-two.md", { status: "resolved" }),
        ],
      }),
    )
    const issues = () => readdirSync(join(vault, "r/e/issues")).sort()
    const before = issues()
    const frontier = wf(vault, ["frontier", "--effort", "r/e", "--json"])
    assert.equal(frontier.code, 0, frontier.stderr)
    assert.deepEqual(frontier.json.data.tickets, [], "an all-resolved map has no frontier row")

    // The skill's own `wf new` line, its placeholders filled in as the agent would.
    const line = commands.find((c) => c.verb === "new" && c.argv.length)?.text
    assert.ok(line, "the skill spells out no wf new command")
    const filled = line
      .replace("<repo/effort>", "r/e")
      .replace("<type>", "grilling")
      .replace('"<title>"', '"Pick the payment step"')
      .replace("<question>", "Which payment step goes first?")
    const argv = filled.match(/"[^"]*"|\S+/g).slice(1).map((arg) => arg.replace(/^"(.*)"$/, "$1"))
    const created = wf(vault, argv)
    assert.equal(created.code, 0, created.stderr)

    const nn = created.json.data.ref.split("#").pop()
    assert.equal(nn, "03")
    assert.deepEqual(issues(), [...before, created.json.data.path.split("/").pop()].sort(), "wf new wrote exactly one ticket file")
    assert.match(created.json.data.path, /^r\/e\/issues\/03-/)
    const note = read(vault, created.json.data.path)
    assert.match(note, /^type: "?grilling"?$/m)
    // The short title is read from the bold line under `## Question`.
    assert.match(note, /## Question\n\n\*\*Which payment step goes first\?\*\*\n/)
    assert.equal(git(vault, "status", "--porcelain"), "", "wf committed its own write; nothing was written by hand")
  })

  test("the output fields it reads are the ones wf prints", () => {
    const vault = makeVault({
      notes: [map("r/e/map.md"), ticket("r/e/issues/01-one.md", { target_repo: "lib" }), ticket("r/e/issues/02-two.md")],
    })
    const frontier = wf(vault, ["frontier", "--effort", "r/e", "--json"])
    assert.equal(frontier.code, 0, frontier.stderr)
    for (const key of ["ref", "repo", "effort", "nn", "type", "title", "target_repo", "round", "touches", "collides_with"])
      assert.ok(key in frontier.json.data.tickets[0], `frontier rows have no ${key}`)

    const bump = wf(vault, ["bump-runs", "r/e", "--count", "2", "--json"])
    assert.equal(bump.code, 0, bump.stderr)
    assert.deepEqual(
      { ref: bump.json.data.ref, from: bump.json.data.from, to: bump.json.data.to, runs: bump.json.data.runs },
      { ref: "r/e", from: 1, to: 2, runs: 2 },
    )

    const waiting = makeVault({
      notes: [map("r/e/map.md"), ticket("r/e/issues/01-one.md", { status: "waiting", status_note: "รอ merge https://github.com/o/r/pull/7" })],
    })
    const shown = wf(waiting, ["show", "r/e#01", "--json"])
    assert.equal(shown.code, 0, shown.stderr)
    assert.equal(shown.json.data.frontmatter.status_note, "รอ merge https://github.com/o/r/pull/7", "show has no data.frontmatter.status_note")

    const refused = wf(vault, ["bump-runs", "r/nowhere", "--json"])
    assert.equal(refused.code, 1)
    assert.match(refused.json.error.details.join("\n"), /^fix: /m, "an invariant refusal carries its fix in error.details")
  })
})

describe("wayfinder-next: a serial map gets one chip at a time (ship-path-hygiene#18)", () => {
  test("asks once before putting two of a serial map's tickets in flight: one at a time, or wf serial off", () => {
    const section = sectionOf(FLAGS, "Serial map, more than one ticket in flight")
    assert.match(section, /\*\*One at a time\*\*[^\n]*\*\*Turn serial off\*\*[^\n]*\*\*Cancel\*\*/)
    assert.match(section, /\*\*ทีละใบ\*\*[^\n]*\*\*ปิด serial\*\*[^\n]*\*\*ยกเลิก\*\*/)
    assert.match(section, /`wf serial <repo\/effort> off`/)
    assert.match(section, /Never put `claim --force` in a chip/)
  })
})
