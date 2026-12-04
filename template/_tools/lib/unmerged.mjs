// `unmerged-branch`: a resolved ticket whose latest claim commit names a branch (`Branch:` trailer, with
// the directory in `Cwd:`) that main doesn't contain yet — `origin/<main>` when the repository has an
// `origin` carrying main's branch (as of the last fetch), else the main checkout's own branch. Merged means
// shipped: a branch fast-forwarded into local main but never pushed is still unmerged, and its fix opens a
// PR, the one merge route (merge-route-fixes#01). The work was approved
// and the ticket closed, but the branch never reached main — nobody owned the merge. It reads git
// outside the vault, so it lives here and not in core's pure `lint()`: `wf lint`, the post-write lint and
// `wf map-status done` add it.
//
// A claim without `Branch:` (made before the trailer, or detached) names no branch, so the branch is found
// by its name instead: every local branch of the Cwd's repository named `<effort>-<NN>` — a whole path
// segment, optionally followed by a hex suffix (`claude/<effort>-<NN>-7c4ab6`). The Cwd can't tell: a
// worktree reused for another ticket has some other branch checked out by now.
//
// No finding when there is nothing to check or the merge isn't ours: a claim with neither `Branch:` nor a
// branch named for the ticket, a claim in the main checkout's own branch, a branch since deleted,
// a Cwd with no git repository left above it, or an `## Answer` that links a pull request (the PR owns
// the merge — a squash merge never makes the branch an ancestor of main).
//
// Nor for a branch with no commits of its own: every commit it has is already on one of the repository's
// base branches — main's, `main`, `master`, `develop` or the effort's `feat/<effort>` (origin's when there
// is an origin, else local). A ticket that wrote no code (live-verify, grilling, integrate) still gets a
// `claude/<effort>-<NN>-*` branch, cut from `origin/main`; measured against `origin/develop` alone it holds
// main's commits develop lacks (merx's staging image bumps) and looked unmerged, and its fix opens an
// empty PR (ship-path-hygiene#16).
import { existsSync, realpathSync } from "node:fs"
import { dirname } from "node:path"
import { runGit } from "./git.mjs"

export const UNMERGED_RULE = "unmerged-branch"
const CLAIM_SUBJECT = "wf(claim): "
const PULL_REQUEST_RE = /\/pull\/\d+/

const trailerOf = (block, key) => block.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1].trim() ?? null

/** ref → `{ cwd, branch }` of its latest claim commit, from one `git log` over the vault. */
export function latestClaims(vault) {
  const r = runGit(vault, ["log", "--fixed-strings", `--grep=${CLAIM_SUBJECT}`, "--format=%x1e%s%x1f%(trailers:only,unfold)"])
  const claims = new Map()
  if (!r.ok) return claims
  for (const record of r.stdout.split("\x1e").slice(1)) {
    const [subject, trailers = ""] = record.split("\x1f")
    if (!subject.startsWith(CLAIM_SUBJECT)) continue
    const ref = subject.slice(CLAIM_SUBJECT.length).trim()
    // newest first: the first seen is the latest claim
    if (!claims.has(ref)) claims.set(ref, { cwd: trailerOf(trailers, "Cwd"), branch: trailerOf(trailers, "Branch") })
  }
  return claims
}

export const out = (cwd, args) => {
  const r = runGit(cwd, args)
  return r.ok ? r.stdout.trim() : null
}

export const realOf = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

// The nearest directory at or above `path` that still exists — a removed worktree's repository is above it.
export const existingDirOf = (path) => {
  let dir = path
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir)
  return existsSync(dir) ? dir : null
}

export const REMOTE = "origin"

/**
 * The main worktree (first in `git worktree list`), the branch it has checked out, and the ref merged is
 * measured against: `{ path, branch, target, targetRef, remote }` — `target` is `origin/<branch>` when that
 * remote-tracking ref exists, else `<branch>`.
 */
export const mainCheckoutOf = (dir) => {
  const list = out(dir, ["worktree", "list", "--porcelain"])
  if (!list) return null
  const [first] = list.split("\n\n")
  const path = first.match(/^worktree (.+)$/m)?.[1]
  const branch = first.match(/^branch refs\/heads\/(.+)$/m)?.[1]
  if (!path || !branch) return null
  const tracking = `refs/remotes/${REMOTE}/${branch}`
  const remote = out(path, ["rev-parse", "--verify", "--quiet", tracking]) !== null
  return remote
    ? { path, branch, target: `${REMOTE}/${branch}`, targetRef: tracking, remote }
    : { path, branch, target: branch, targetRef: `refs/heads/${branch}`, remote }
}

// Per-run caches, so a vault with hundreds of claims costs a few git calls per repository, not per claim.
export const caches = () => ({ mains: new Map(), merged: new Map(), branches: new Map(), bases: new Map() })

export const memo = (map, key, compute) => {
  if (!map.has(key)) map.set(key, compute())
  return map.get(key)
}

// The local branches main (its target) contains, from one `for-each-ref` per main checkout.
const mergedInto = (main) => {
  const list = out(main.path, ["for-each-ref", "--merged", main.targetRef,"--format=%(refname:short)", "refs/heads"])
  return list === null ? null : new Set(list.split("\n").filter(Boolean))
}

// The local branches of main's repository, from one `for-each-ref` per main checkout.
// `%(refname)`, not `:short` — a tag of the same name would make it `heads/<name>`.
const branchesOf = (main) =>
  (out(main.path, ["for-each-ref", "--format=%(refname)", "refs/heads"]) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((ref) => ref.slice("refs/heads/".length))

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// `repo/effort#NN` → a matcher for the branch names that carry the ticket: `<effort>-<NN>` as a path segment,
// optionally with the app's hex suffix. Only hex: `a-01-02` is effort `a-01`'s ticket 02, not `a`'s 01.
const ticketBranchRe = (ref) => {
  const m = ref.match(/\/([^/#]+)#(\d+)$/)
  return m && new RegExp(`(?:^|/)${escapeRe(m[1])}-${m[2]}(?:-[0-9a-f]{4,})?$`)
}

// The long-lived branches a ticket branch may be cut from or land in, beside main's own.
const BASE_BRANCHES = ["main", "master", "develop"]

// The base refs that exist — main's target first — from one `for-each-ref` per main checkout and effort.
const basesOf = (main, effort) => {
  const prefix = main.remote ? `refs/remotes/${REMOTE}/` : "refs/heads/"
  const names = [...BASE_BRANCHES, ...(effort ? [`feat/${effort}`] : [])].filter((n) => n !== main.branch)
  const found = out(main.path, ["for-each-ref", "--format=%(refname)", ...names.map((n) => prefix + n)])
  return [main.targetRef, ...(found ?? "").split("\n").filter(Boolean)]
}

// True when some commit of the branch is on none of the bases; a git error counts as true (keep the finding).
const hasOwnCommits = (main, branch, bases) =>
  out(main.path, ["rev-list", "--max-count=1", `refs/heads/${branch}`, "--not", ...bases]) !== ""

// `repo/effort#NN` → `effort`, or null.
const effortOf = (ref) => ref?.match(/\/([^/#]+)#\d+$/)?.[1] ?? null

// Every commit of the branch already in main by content (`git cherry` marks it `-`): a local squash or
// cherry-pick merged it without making it an ancestor.
const appliedToMain = (main, branch) => {
  const cherry = out(main.path, ["cherry", main.targetRef, `refs/heads/${branch}`])
  return cherry !== null && cherry.split("\n").every((line) => !line.startsWith("+"))
}

/**
 * `{ cwd, branch, main, mainPath, remote, worktree }` when `branch` (claimed in `cwd`) is not in main;
 * else null. `main` is the ref it was measured against (`origin/main` or `main`), `remote` whether that is
 * origin's. `worktree` is `cwd` while it still has `branch` checked out, else null.
 */
export function unmergedBranch({ cwd, branch, effort = null }, { mains, merged, bases = new Map() } = caches()) {
  if (!cwd || !branch) return null
  const dir = existingDirOf(cwd)
  const main = dir && memo(mains, dir, () => mainCheckoutOf(dir))
  if (!main || branch === main.branch) return null
  const contained = memo(merged, main.path, () => mergedInto(main))
  if (!contained || contained.has(branch)) return null // merged, or git couldn't tell
  if (out(main.path, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]) === null) return null // deleted
  if (!hasOwnCommits(main, branch, memo(bases, `${main.path}\n${effort}`, () => basesOf(main, effort)))) return null
  if (appliedToMain(main, branch)) return null
  // Rebase in the claim's worktree only while it still has this branch checked out (a reused one doesn't).
  const onBranch = existsSync(cwd) && out(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]) === branch
  const worktree = onBranch && realOf(cwd) !== realOf(main.path) ? cwd : null
  return { cwd, branch, main: main.target, mainPath: main.path, remote: main.remote, worktree }
}

/** `[{ ref, cwd, branch, main, mainPath, worktree }]`: the resolved tickets `keep(ticket)` selects whose branch is unmerged. */
export function unmergedTickets(vault, index, keep = () => true) {
  const resolved = [...index.tickets.values()].filter(
    (t) => t.status === "resolved" && keep(t) && !PULL_REQUEST_RE.test(t.answer ?? ""),
  )
  if (!resolved.length) return []
  const claims = latestClaims(vault)
  const cache = caches()
  const seen = new Map()
  return resolved.flatMap((t) => {
    const claim = claims.get(t.ref)
    if (!claim) return []
    const branches = claim.branch ? [claim.branch] : branchesNamedFor(t.ref, claim.cwd, cache)
    return branches.flatMap((branch) => {
      const u = memo(seen, `${claim.cwd}\n${branch}\n${t.effortKey}`, () => unmergedBranch({ cwd: claim.cwd, branch, effort: effortOf(t.ref) }, cache))
      return u ? [{ ref: t.ref, ...u, byName: !claim.branch }] : []
    })
  })
}

// The branches of the claim's repository named for the ticket — for a claim without `Branch:`.
export const branchesNamedFor = (ref, cwd, cache) => {
  const re = ticketBranchRe(ref)
  const dir = cwd && re && existingDirOf(cwd)
  const main = dir && memo(cache.mains, dir, () => mainCheckoutOf(dir))
  if (!main) return []
  return memo(cache.branches, main.path, () => branchesOf(main)).filter((b) => re.test(b))
}

// A shell word as itself when it is safe bare, else single-quoted — the fix line is pasted into a shell.
export const shellWord = (word) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`)

/**
 * The command that merges an unmerged ticket's branch. With an origin: rebase it onto origin/main in its
 * worktree, push it and open a PR — merging that PR is the one route into main. Without one: rebase onto
 * main, then fast-forward the main checkout.
 */
export const mergeCommand = (u) => {
  const [main, branch, mainPath] = [u.main, u.branch, u.mainPath].map(shellWord)
  const rebase = u.worktree ? `git -C ${shellWord(u.worktree)} rebase ${main} && ` : ""
  if (!u.remote) return `${rebase}git -C ${mainPath} merge --ff-only ${branch}`
  // origin/main is as of the last fetch: fetch first, so a PR already merged on the host isn't opened twice
  // and the rebase isn't onto a stale main. `--base`: the main checkout's branch, not the host's default.
  const dir = shellWord(u.worktree ?? u.mainPath)
  const base = shellWord(u.main.slice(REMOTE.length + 1))
  // A plain push, never forced: a branch already on origin that the rebase rewrote is refused, not overwritten.
  return `git -C ${dir} fetch ${REMOTE} && ${rebase}git -C ${dir} push -u ${REMOTE} ${branch} && cd ${dir} && gh pr create --base ${base} --head ${branch} --fill`
}

const mergeAdvice = (u) => (u.remote ? "open a PR and merge it" : "merge it into main")

/** `unmerged-branch` warnings, finding-shaped like core's `lint()`. */
export const unmergedFindings = (vault, index, keep) =>
  unmergedTickets(vault, index, keep).map((u) => ({
    severity: "warn",
    rule: UNMERGED_RULE,
    ref: u.ref,
    message: `claimed in ${u.cwd} on branch ${u.branch}${u.byName ? " (found by name — the claim has no Branch:)" : ""}, not merged into ${u.main} — ${mergeAdvice(u)}`,
    fix: mergeCommand(u),
  }))
