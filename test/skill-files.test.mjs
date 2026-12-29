// The skill is more than SKILL.md: bootstrap places its sibling files, an update from an install that had
// SKILL.md alone adds them, and doctor §10 and install-skills see one that is edited or missing.
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const NAMES = readdirSync(join(ROOT, "skills/wayfinder-next")).sort()

const home = realpathSync(mkdtempSync(join(tmpdir(), "skill-files-")))
const [vault, skills] = [join(home, "vault"), join(home, "skills")]
const dir = join(skills, "wayfinder-next")
writeFileSync(join(home, ".gitconfig"), "[user]\n\tname = t\n\temail = t@example.invalid\n[commit]\n\tgpgsign = false\n")
mkdirSync(join(home, "Library/Application Support/obsidian"), { recursive: true })
writeFileSync(join(home, "Library/Application Support/obsidian/obsidian.json"), '{ "vaults": {} }\n')
mkdirSync(join(home, ".claude"))

const node = (script, ...args) => {
  const env = { ...process.env, HOME: home }
  delete env.GIT_CONFIG_GLOBAL
  const r = spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: "utf8", env })
  return { code: r.status, out: `${r.stdout}\n${r.stderr}` }
}
const BOOTSTRAP = join(ROOT, "template/_tools/bootstrap.mjs")
const ok = (r) => assert.equal(r.code, 0, r.out)

describe("every file of the wayfinder-next skill", () => {
  test("bootstrap places them all, the vault path rendered", () => {
    ok(node(BOOTSTRAP, "--vault", vault, "--parts", "all", "--on-conflict", "skip", "--skills-dir", skills, "--allow-brew", "no"))
    assert.ok(NAMES.length > 1)
    assert.deepEqual(readdirSync(dir).sort(), NAMES)
    for (const f of NAMES) assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), /__VAULT__/, f)
    assert.ok(readFileSync(join(dir, "chip-prompt.md"), "utf8").includes(`${vault}/_local/chip-lines.md`))
  })

  test("an update of an install that had SKILL.md alone adds them, and leaves _local/chip-lines.md", () => {
    const path = join(vault, ".wayfinder-template.json")
    const manifest = JSON.parse(readFileSync(path, "utf8"))
    for (const f of NAMES.filter((f) => f !== "SKILL.md")) {
      delete manifest.skills[`wayfinder-next/${f}`]
      rmSync(join(dir, f))
    }
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
    mkdirSync(join(vault, "_local"))
    writeFileSync(join(vault, "_local/chip-lines.md"), "mine\n")
    ok(node(BOOTSTRAP, "--vault", vault, "--yes"))
    assert.deepEqual(readdirSync(dir).sort(), NAMES)
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(path, "utf8")).skills).sort(), NAMES.map((f) => `wayfinder-next/${f}`))
    assert.equal(readFileSync(join(vault, "_local/chip-lines.md"), "utf8"), "mine\n")
  })

  test("doctor and install-skills name an edited and a missing one; install-skills restores both", () => {
    writeFileSync(join(dir, "flags.md"), "edited\n")
    rmSync(join(dir, "chip-prompt.th.md"))
    const doctor = node(join(vault, "_tools/doctor.mjs"), "--template", ROOT)
    assert.match(doctor.out, /skills\/wayfinder-next\/flags\.md/)
    assert.match(doctor.out, /skills\/wayfinder-next\/chip-prompt\.th\.md/)
    const install = join(ROOT, "scripts/install-skills.mjs")
    const check = node(install, "--vault", vault, "--check")
    assert.equal(check.code, 1, check.out)
    assert.match(check.out, /≠ skills\/wayfinder-next\/flags\.md/)
    ok(node(install, "--vault", vault))
    ok(node(install, "--vault", vault, "--check"))
  })
})
