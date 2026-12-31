// Checks what a project, new or existing, still needs to meet the full standard.
// Usage: node check.mjs <project folder>. Exits with 1 if anything is missing.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(process.argv[2] ?? ".");
const at = (path) => join(root, path);
const read = (path) => (existsSync(at(path)) ? readFileSync(at(path), "utf8") : "");
const run = (command) => {
  const { status, stdout, stderr } = spawnSync(command, {
    cwd: root,
    shell: true,
    encoding: "utf8",
  });
  return { ok: status === 0, out: `${stdout ?? ""}${stderr ?? ""}` };
};

let missing = 0;
const report = (ok, label) => {
  if (!ok) missing += 1;
  console.log(`${ok ? "ok     " : "MISSING"} ${label}`);
};

const SKIP = new Set(["node_modules", "dist", "build", "coverage", "graphify-out", "vendor"]);
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name) || entry.name.startsWith(".")) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
const files = walk(root);

const agents = `${read("AGENTS.md")}\n${read("CLAUDE.md")}`.trim();
const inGit =
  resolve(run("git rev-parse --show-toplevel").out.trim()).toLowerCase() === root.toLowerCase();

report(inGit, "its own git repository");
report(inGit && run("git rev-parse HEAD").ok, "first commit");
report(agents !== "", "AGENTS.md (or CLAUDE.md)");
report(
  agents !== "" && !/<(project name|name>|What it is|Delete this rule)/.test(agents),
  "rules with no template fields left to fill in",
);
report(agents.includes("docs/learnings/"), "rules with the learnings section");
report(existsSync(at("docs/learnings/README.md")), "docs/learnings/README.md");

// graphify and qmd are optional: without the tool on the machine, its items are skipped.
const installed = (tool) => {
  const found = run(`${tool} --help`).ok;
  if (!found) console.log(`skipped ${tool}: not installed on this machine`);
  return found;
};

const collection = /qmd [^\n]*-c ([\w-]+)/.exec(agents)?.[1];
const qmd = collection ? run(`qmd collection show ${collection}`) : { ok: false, out: "" };
// In a worktree, the collection points to the main folder.
const mainTree =
  /^worktree (.+)$/m.exec(run("git worktree list --porcelain").out)?.[1]?.trim() ?? root;
const slashes = (path) => path.replaceAll("\\", "/").toLowerCase();
const samePath = slashes(qmd.out).includes(slashes(inGit ? mainTree : root));
if (installed("qmd")) {
  report(qmd.ok && samePath, `qmd collection (${collection ?? "not named in the rules"})`);
}

const isCode = files.some((file) =>
  /\.(m|c)?[jt]sx?$|\.(py|go|rs|java|kt|cs|rb|php|swift)$/.test(file),
);
if (isCode && installed("graphify")) {
  report(existsSync(at("graphify-out/graph.json")), "graphify graph");
  report(agents.includes("## graphify"), "rules with the graphify section");
  report(!/not installed/i.test(run("graphify hook status").out), "graphify hooks");
}

if (existsSync(at("package.json"))) {
  const pkg = JSON.parse(read("package.json"));
  const lock = (name) => existsSync(at(name));
  const npm = lock("package-lock.json");
  const [exec, script, name] = npm
    ? ["npx --no-install", "npm run", "npm"]
    : lock("bun.lock")
      ? ["bunx", "bun run", "bun"]
      : ["pnpm exec", "pnpm", "pnpm"];
  report(existsSync(at(".oxfmtrc.json")), "oxfmt configured");
  report(Boolean(pkg.scripts?.check), "check command");
  const hooks = [
    ".husky/pre-commit",
    ".githooks/pre-commit",
    ".git/hooks/pre-commit",
    "lefthook.yml",
    ".pre-commit-config.yaml",
  ];
  report(
    hooks.some((hook) => existsSync(at(hook))),
    "pre-commit hook",
  );

  if (!existsSync(at("node_modules"))) {
    console.log("warning no node_modules: install the dependencies, or the next items will fail");
  }
  const probe = at("complexity-probe.ts");
  const branches = Array.from({ length: 10 }, (_, i) => `  if (n === ${i}) return ${i};`).join(
    "\n",
  );
  try {
    writeFileSync(
      probe,
      `export function probe(n: number): number {\n${branches}\n  return -1;\n}\n`,
    );
    const lint = run(`${exec} oxlint complexity-probe.ts`);
    report(!lint.ok && lint.out.includes("complexity"), "oxlint blocks complexity 11");
  } finally {
    rmSync(probe, { force: true });
  }
  report(Boolean(pkg.scripts?.check) && run(`${script} check`).ok, `${name}: check passes`);
}

if (files.some((file) => /\.(html|tsx|jsx|vue|svelte|astro)$/.test(file))) {
  report(
    agents.includes("frontend-design") && agents.includes("unslop-ui"),
    "rules requiring frontend-design and unslop-ui for UI",
  );
  const manifests = files
    .filter((file) => /[\\/]package\.json$/.test(file))
    .map((file) => readFileSync(file, "utf8"));
  report(
    manifests.some((text) => /"(@playwright\/test|playwright|puppeteer(-core)?)"/.test(text)),
    "headless browser for e2e",
  );
  report(
    files.some(
      (file) =>
        /e2e/i.test(relative(root, file)) && /\.[jt]sx?$/.test(file) && !/config/.test(file),
    ),
    "e2e test in the repository",
  );
}

console.log(missing === 0 ? "\nStandard complete." : `\n${missing} item(s) missing.`);
process.exit(missing === 0 ? 0 : 1);
