import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { dryRun } from "./fixtures.mjs";
import { liveTools } from "./integrations.mjs";
import { assert, isAgent, isSha, readBrief, readPolicy } from "./policy.mjs";
import { newRun, runWorkflow } from "./workflow.mjs";

const usage = `Usage
  pnpm workflow --dry-run
  pnpm workflow --start <brief.json> [--implementer claude|codex] [--reviewer codex|claude]
  pnpm workflow --resume <run-id> [--publish]`;
const options = {
  help: { type: "boolean" },
  "dry-run": { type: "boolean" },
  start: { type: "string" },
  resume: { type: "string" },
  implementer: { type: "string" },
  reviewer: { type: "string" },
  publish: { type: "boolean" },
};

function run(args) {
  const root = realpathSync(process.cwd());
  const tools = liveTools(root, console.error);
  const runtime = join(root, ".workflow", "runtime");
  const id = args.resume ?? randomUUID();
  assert(
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id),
    "Supply a valid run ID.",
  );
  mkdirSync(runtime, { recursive: true, mode: 0o700 });
  assert(
    realpathSync(runtime) === runtime,
    "Use a local .workflow/runtime directory.",
  );
  const filename = join(runtime, `${id}.json`);
  const lock = join(runtime, "lock");
  try {
    writeFileSync(lock, `${process.pid}\n`, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(
      "A workflow already holds this worktree lock. Inspect .workflow/runtime/lock.",
    );
  }
  const save = (state) => {
    const temporary = `${filename}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, {
      mode: 0o600,
    });
    renameSync(temporary, filename);
  };
  try {
    let state;
    let policy;
    if (args.resume) {
      state = JSON.parse(readFileSync(filename, "utf8"));
      assert(
        state.version === 1 &&
          state.id === id &&
          isSha(state.base) &&
          (state.head === null || isSha(state.head)) &&
          typeof state.verified === "boolean" &&
          isAgent(state.agents?.implementer) &&
          isAgent(state.agents?.reviewer) &&
          (!state.pr ||
            (Number.isSafeInteger(state.pr.number) && state.pr.number > 0)),
        "Invalid workflow checkpoint.",
      );
      policy = readPolicy(tools.basePolicy(state.base));
      const expected = newRun(
        id,
        state.base,
        readBrief(state.brief),
        policy,
        state.agents,
      );
      assert(
        state.branch === expected.branch &&
          state.spec === expected.spec &&
          Number.isInteger(state.fixAttempts) &&
          state.fixAttempts >= 0 &&
          state.fixAttempts <= policy.maxFixAttempts,
        "Invalid checkpoint branch, plan, or fix attempt count.",
      );
    } else {
      const localPolicy = readPolicy(
        readFileSync(new URL("../policy.yaml", import.meta.url), "utf8"),
      );
      const base = tools.baseCommit(localPolicy.baseBranch);
      policy = readPolicy(tools.basePolicy(base));
      const brief = readBrief(JSON.parse(readFileSync(args.start, "utf8")));
      const agents = {
        implementer: args.implementer ?? policy.agents.implementer,
        reviewer: args.reviewer ?? policy.agents.reviewer,
      };
      assert(
        isAgent(agents.implementer) && isAgent(agents.reviewer),
        "Select claude or codex for each agent.",
      );
      state = newRun(id, base, brief, policy, agents);
      save(state);
    }
    console.error(`Workflow run ${id} on ${state.branch}`);
    return runWorkflow(state, policy, tools, { publish: args.publish, save });
  } finally {
    rmSync(lock, { force: true });
  }
}

try {
  const { values: args } = parseArgs({ options });
  if (args.help) {
    console.log(usage);
  } else {
    assert(
      [args.start, args.resume, args["dry-run"]].filter(Boolean).length === 1,
      usage,
    );
    assert(
      !args.publish || args.resume,
      "Use --publish with --resume after authorizing publication.",
    );
    assert(
      args.start || (!args.implementer && !args.reviewer),
      "Set agent overrides when starting a run.",
    );
    const result = args["dry-run"]
      ? dryRun(
          readPolicy(
            readFileSync(new URL("../policy.yaml", import.meta.url), "utf8"),
          ),
        )
      : run(args);
    console.log(JSON.stringify(result, null, 2));
    if (result.status === "blocked") process.exitCode = 2;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
