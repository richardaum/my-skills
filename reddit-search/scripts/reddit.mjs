#!/usr/bin/env node
// Searches and reads Reddit through Orca's built-in browser. Read-only: it only opens pages.
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const USAGE = `Usage:
  reddit.mjs search "<query>" [--sub <name>] [--sort relevance|top|new|comments|hot] [--time all|year|month|week|day|hour] [--limit 1-25]
  reddit.mjs read <post url or id>... [--sort top|confidence|new|controversial] [--comments 1-200]
Common: [--worktree <orca selector>] [--profile <orca browser profile id>]`;
const HOST = "https://old.reddit.com";
const MAX_POSTS = 10;
const PAUSE_MS = 1000;
const LOAD_TRIES = 4; // each waits up to 5 s in the page

const EXIT = { usage: 2, login: 3, blocked: 4, load: 5, missing: 6 };
class Failure extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function orca(...args) {
  let out;
  try {
    out = execFileSync(process.env.ORCA_CLI_COMMAND || "orca", [...args, "--json"], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (error.code === "ENOENT") throw new Failure("load", "The orca command was not found.");
    out = error.stdout || "";
    if (!out) throw new Failure("load", `orca ${args[0]} failed: ${error.stderr || error.message}`);
  }
  const reply = JSON.parse(out);
  if (!reply.ok) throw new Failure("load", `orca ${args[0]} failed: ${reply.error?.message ?? out}`);
  return reply.result;
}

// Runs in the page, and waits there because every orca call costs over a second.
// Reddit translates its interface, so states come from the HTTP status and the markup, never from labels.
async function whenReady(extract, arg) {
  const has = (selector) => Boolean(document.querySelector(selector));
  const look = () => {
    if (/^\/(login|register)/.test(location.pathname)) return "login";
    if (document.readyState !== "complete") return "loading";
    if (has(".search-result-link, .commentarea")) return "content";
    if (has(".search-result-group")) return "empty";
    const status = performance.getEntriesByType("navigation")[0]?.responseStatus;
    if (status === 404 || location.pathname === "/subreddits/search") return "missing";
    return status === 403 || status === 429 ? "blocked" : "loading";
  };
  const settled = ["login", "content", "empty"];
  let state = look();
  for (let i = 0; i < 20 && !settled.includes(state); i++) {
    await new Promise((done) => setTimeout(done, 250)); // a block page may still be Reddit's automatic check
    state = look();
  }
  const text = (document.body?.innerText ?? "").replace(/\s+/g, " ").slice(0, 200);
  return { state, text, data: state === "content" ? extract(arg) : null };
}

function searchResults(limit) {
  const digits = (node) => Number(node?.textContent.replace(/[^\d-]/g, "") || 0);
  return [...document.querySelectorAll(".search-result-link")].slice(0, limit).map((row) => ({
    title: row.querySelector("a.search-title").textContent.trim(),
    id: row.dataset.fullname.replace("t3_", ""),
    sub: row.querySelector(".search-subreddit-link")?.textContent.trim() ?? "",
    date: row.querySelector("time")?.getAttribute("datetime")?.slice(0, 10) ?? "?",
    score: digits(row.querySelector(".search-score")),
    comments: digits(row.querySelector(".search-comments")),
    body: (row.querySelector(".search-result-body")?.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
  }));
}

function postWithComments(limit) {
  const clean = (node) => (node?.innerText ?? "").replace(/\n{2,}/g, "\n").trim();
  const post = document.querySelector("#siteTable .thing");
  const all = [...document.querySelectorAll(".commentarea .thing.comment")].filter(
    (node) => !node.matches(".deleted, .stickied") && node.querySelector(":scope > .entry .usertext-body"),
  );
  return {
    title: post.querySelector("a.title").textContent.trim(),
    sub: post.dataset.subredditPrefixed,
    date: new Date(Number(post.dataset.timestamp)).toISOString().slice(0, 10),
    score: Number(post.dataset.score),
    total: Number(post.dataset.commentsCount),
    url: "https://www.reddit.com" + post.dataset.permalink,
    link: post.classList.contains("self") ? null : post.dataset.url,
    body: clean(post.querySelector(".usertext-body")),
    comments: all.slice(0, limit).map((node) => {
      let depth = 0;
      for (let up = node.parentElement; up; up = up.parentElement) if (up.matches(".thing.comment")) depth++;
      return {
        depth,
        id: node.dataset.fullname.replace("t1_", ""),
        date: node.querySelector(":scope > .entry time")?.getAttribute("datetime")?.slice(0, 10) ?? "?",
        score: node.querySelector(":scope > .entry .score.unvoted")?.title || "hidden",
        body: clean(node.querySelector(":scope > .entry .usertext-body")),
      };
    }),
  };
}

// Opens a URL and returns what `extract` reads there, or null for a search Reddit confirms as empty.
// An unfinished page looks just like an empty one, so anything unconfirmed is a failure.
async function load(tab, url, extract, arg) {
  tab.goto(url);
  const code = `(${whenReady})(${extract}, ${JSON.stringify(arg)}).then(JSON.stringify)`;
  let seen;
  for (let i = 0; i < LOAD_TRIES; i++) {
    try {
      seen = JSON.parse(orca("eval", "--page", tab.page, "--expression", code).result);
    } catch {
      await sleep(500); // the page was navigating
      continue;
    }
    if (seen.state === "content" || seen.state === "empty") return seen.data;
    if (seen.state === "login") throw new Failure("login", "Reddit asks for a login in Orca's browser.");
    if (seen.state === "missing") throw new Failure("missing", `Reddit has no such page: ${url}`);
    if (seen.state === "blocked") throw new Failure("blocked", `Reddit refused ${url} (blocked, or a private community): ${seen.text}`);
  }
  throw new Failure("load", `The page did not load, so this is NOT an empty result. ${url} showed: ${seen?.text || "nothing"}`);
}

// One tab per run, created on the first page so a usage mistake opens nothing.
function newTab(options) {
  const where = ["worktree", "profile"].flatMap((name) => (options[name] ? [`--${name}`, options[name]] : []));
  return {
    page: null,
    goto(url) {
      if (this.page) orca("goto", "--page", this.page, "--url", url);
      else this.page = orca("tab", "create", "--url", url, ...where).browserPageId;
    },
    close() {
      if (this.page) orca("tab", "close", "--page", this.page);
    },
  };
}

const directUrl = (input) => {
  const id = input.match(/^(?:t3_)?([a-z0-9]{5,9})$/i)?.[1] ?? input.match(/(?:reddit\.com\/.*comments\/|redd\.it\/)([a-z0-9]+)/i)?.[1];
  return id && `${HOST}/comments/${id}/`;
};
const isShareLink = (input) => /^https:\/\/(\w+\.)?reddit\.com\/r\/\w+\/s\/\w+/.test(input);

async function resolveShareLink(tab, input) {
  tab.goto(input); // only Reddit knows the post behind it
  for (let i = 0; i < 8; i++) {
    const found = directUrl(String(orca("eval", "--page", tab.page, "--expression", "location.href").result));
    if (found) return found;
    await sleep(500);
  }
  throw new Failure("load", `The share link did not lead to a post: ${input}`);
}

async function search(tab, query, options) {
  const params = new URLSearchParams({ q: query, sort: options.sort ?? "relevance", t: options.time ?? "all" });
  const sub = options.sub?.replace(/^\/?r\//, "");
  if (sub) params.set("restrict_sr", "on");
  const url = `${HOST}${sub ? `/r/${encodeURIComponent(sub)}` : ""}/search?${params}`;
  const rows = (await load(tab, url, searchResults, options.limit)) ?? [];
  console.log(`# "${query}"${sub ? ` in r/${sub}` : ""}: ${rows.length || "no"} results\n`);
  for (const row of rows) {
    console.log(`- ${row.date} | ${row.score} points | ${row.comments} comments | ${row.sub} | \`${row.id}\` | ${row.title}`);
    if (row.body) console.log(`  ${row.body}`);
  }
}

async function read(tab, inputs, options) {
  let failed;
  for (const [index, input] of inputs.entries()) {
    if (index) await sleep(PAUSE_MS);
    try {
      const url = directUrl(input) ?? (await resolveShareLink(tab, input));
      const post = await load(tab, `${url}?sort=${options.sort ?? "top"}&limit=${options.comments}`, postWithComments, options.comments);
      console.log(`# ${post.title}\n${post.url}`);
      console.log(`${post.sub} | ${post.date} | ${post.score} points | showing ${post.comments.length} of ${post.total} comments\n`);
      if (post.link) console.log(`Link: ${post.link}\n`);
      if (post.body) console.log(`${post.body}\n`);
      for (const c of post.comments) {
        const pad = "  ".repeat(c.depth);
        console.log(`${pad}- [${c.score} | ${c.date} | ${c.id}] ${c.body.replace(/\n/g, `\n${pad}  `)}`);
      }
      console.log();
    } catch (error) {
      if (!(error instanceof Failure) || error.kind === "login" || error.kind === "blocked") throw error;
      failed = error;
      console.error(`FAILED ${input}: ${error.message}`);
    }
  }
  if (failed) process.exitCode = EXIT[failed.kind];
}

function parse() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(
      ["sub", "sort", "time", "limit", "comments", "worktree", "profile"].map((name) => [name, { type: "string" }]),
    ),
  });
  const [command, ...rest] = positionals;
  const oneOf = (name, allowed) => {
    if (values[name] && !allowed.includes(values[name])) throw new Failure("usage", `--${name} must be one of: ${allowed.join(", ")}`);
  };
  const count = (name, fallback, max) => {
    const value = Number(values[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > max) throw new Failure("usage", `--${name} must be 1 to ${max}`);
    return value;
  };
  if (command === "search" && rest.length === 1) {
    oneOf("sort", ["relevance", "top", "new", "comments", "hot"]);
    oneOf("time", ["all", "year", "month", "week", "day", "hour"]);
  } else if (command === "read" && rest.length) {
    if (rest.length > MAX_POSTS) throw new Failure("usage", `Read at most ${MAX_POSTS} posts per run.`);
    const bad = rest.find((input) => !directUrl(input) && !isShareLink(input));
    if (bad) throw new Failure("usage", `Not a Reddit post: ${bad}`);
    oneOf("sort", ["top", "confidence", "new", "controversial"]);
  } else throw new Failure("usage", USAGE);
  return { command, rest, options: { ...values, limit: count("limit", 25, 25), comments: count("comments", 40, 200) } };
}

async function main() {
  const { command, rest, options } = parse();
  const tab = newTab(options);
  let keep = false;
  try {
    await (command === "search" ? search(tab, rest[0], options) : read(tab, rest, options));
  } catch (error) {
    keep = error.kind === "login"; // the user signs in on this tab
    throw error;
  } finally {
    if (!keep) tab.close();
  }
}

main().catch((error) => {
  const usage = error.code?.startsWith?.("ERR_PARSE_ARGS");
  console.error(error instanceof Failure || usage ? error.message : error);
  process.exitCode = usage ? EXIT.usage : (EXIT[error.kind] ?? 1);
});
