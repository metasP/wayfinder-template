// `wf target <ref> <repo>` / `wf target <ref> --clear` — sets or removes a ticket's `target_repo`, the
// repo its work ships in when that isn't the repo in its path. `wf new --target-repo` writes it at
// creation; this verb fixes it afterwards (the frontmatter guard refuses a hand edit). Any status: a
// resolved ticket's target is history the lint and the dashboard still read. Setting the value it
// already has, or clearing a ticket that has none, writes nothing.
import { oneLineFlag, ticketArg } from "../args.mjs"
import { usageError } from "../errors.mjs"
import { report } from "../pipeline.mjs"
import { transition } from "./ticket.mjs"

export default {
  name: "target",
  summary: "set a ticket's target_repo (or --clear it)",
  usage: "wf target <ref> <repo> | wf target <ref> --clear [--json]",
  flags: { clear: "boolean" },
  minPositionals: 1,
  maxPositionals: 2,
  writes: () => true,
  prepare: (args) => {
    const [ref, repo] = args.positionals
    if (args.flags.clear && repo !== undefined) throw usageError("target takes a <repo> or --clear, not both")
    if (!args.flags.clear && repo === undefined) throw usageError("target needs a <repo> (or --clear)")
    if (args.flags.clear) return { ...args, positionals: [ref], repo: null }
    const name = oneLineFlag("target", "repo", repo)
    if (/[\s/#]/.test(name)) throw usageError(`target: ${JSON.stringify(name)} is not a repo name (no spaces, / or #)`)
    return { ...args, positionals: [ref], repo: name }
  },
  plan(ctx, { positionals, repo }) {
    const t = ticketArg(positionals[0], ctx)
    const before = t.targetRepo ?? null
    const data = { target_repo: repo, previous: before }
    if (before === repo) return { ref: t.ref, edits: [], data: { ref: t.ref, ...data } }
    return transition(ctx, t, [["target_repo", repo]], data)
  },
  report: (outcome) => {
    const { target_repo: repo, previous } = outcome.data
    if (!outcome.commit) return report(outcome, repo ? `${outcome.ref} already targets ${repo}` : `${outcome.ref} has no target_repo`)
    const from = previous ? ` (was ${previous})` : ""
    return report(outcome, repo ? `${outcome.ref} now targets ${repo}${from}` : `${outcome.ref} target_repo cleared${from}`)
  },
}
