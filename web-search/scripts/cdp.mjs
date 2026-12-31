#!/usr/bin/env node
// Opens pages in a separate Chrome over CDP and prints their text. Read-only: it never clicks or types.
// Talks CDP directly because playwright-core's connectOverCDP timed out against Chrome 159.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Usage: cdp.mjs <url>... [--links] [--max <characters per page>] [--window]
  --links   also list the page's links
  --max     characters of text per page (default 6000)
  --window  show the browser window instead of running hidden`;
const PORT = 9222;
const BASE = `http://127.0.0.1:${PORT}`;
const PROFILE = process.env.CDP_PROFILE || join(homedir(), "tools", "cdp-chrome", "perfil");
const MAX_URLS = 5;
const PAGE_MS = 20_000;
const START_MS = 45_000; // a Chrome still closing holds the profile for up to 20 s
const CLOSE_MS = 5_000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function chromePath() {
  const found = [
    process.env.CHROME_PATH,
    ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
      .filter(Boolean)
      .map((dir) => join(dir, "Google", "Chrome", "Application", "chrome.exe")),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error("Chrome was not found. Set CHROME_PATH.");
  return found;
}

async function version() {
  try {
    return await (await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(1000) })).json();
  } catch {
    return null;
  }
}

const running = (chrome) => chrome.exitCode === null && chrome.signalCode === null;

// Returns the Chrome this run started, or null when it reuses one, so it only closes what it opened.
async function ensureChrome(showWindow) {
  if (await version()) return null;
  const args = [`--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--no-first-run"];
  if (!showWindow) args.push("--headless=new");
  const chrome = spawn(chromePath(), args, { stdio: "ignore", detached: true });
  for (const end = Date.now() + START_MS; Date.now() < end && running(chrome); ) {
    await sleep(250);
    if (await version()) return chrome;
  }
  // Left alone, a slow Chrome would open the port after this run is gone.
  const inUse = !running(chrome);
  chrome.kill();
  throw new Error(
    inUse
      ? `The profile ${PROFILE} is already open in a Chrome window. Close it and run again.`
      : `Chrome did not open port ${PORT}.`,
  );
}

// The open port gives any local program control of the profile's logins, so this waits until the port is closed.
async function closeChrome(chrome) {
  try {
    const browser = await connect((await version()).webSocketDebuggerUrl);
    await browser.send("Browser.close").catch(() => {});
    browser.close();
  } catch {
    // It is no longer answering; the check below settles it.
  }
  let open = true;
  for (const end = Date.now() + CLOSE_MS; open && Date.now() < end; ) open = Boolean(await version());
  if (open) chrome.kill();
  chrome.unref(); // it finishes saving the profile on its own
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = () => fail(new Error("Could not connect to Chrome."));
    setTimeout(() => fail(new Error("Chrome did not answer.")), 10_000).unref();
  });
  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(data);
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  };
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = ++lastId;
      const timer = setTimeout(() => fail(new Error(`${method} got no answer.`)), 10_000);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        if (reply.error) fail(new Error(`${method}: ${reply.error.message}`));
        else done(reply.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { send, close: () => socket.close() };
}

// Runs in the page.
function look() {
  return {
    ready: document.readyState === "complete",
    url: location.href,
    title: document.title,
    status: performance.getEntriesByType("navigation")[0]?.responseStatus || null,
    text: (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim(),
    links: [...document.querySelectorAll("a[href^='http'], a[href^='/']")]
      .map((a) => [a.innerText.replace(/\s+/g, " ").trim().slice(0, 120), a.href])
      .filter(([label]) => label),
  };
}

// Pages keep filling in after "complete", so a page is done when its text stops changing.
async function read(url) {
  const target = await (await fetch(`${BASE}/json/new?about:blank`, { method: "PUT", signal: AbortSignal.timeout(10_000) })).json();
  const tab = await connect(target.webSocketDebuggerUrl);
  try {
    const { errorText } = await tab.send("Page.navigate", { url });
    if (errorText) throw new Error(errorText);
    let seen = null;
    for (const end = Date.now() + PAGE_MS; Date.now() < end; ) {
      await sleep(700);
      const { result } = await tab.send("Runtime.evaluate", { expression: `(${look})()`, returnByValue: true });
      const now = result.value;
      if (now?.ready && now.text && now.text === seen?.text) return now;
      seen = now ?? seen;
    }
    if (!seen?.text) throw new Error("The page stayed blank. This is not an empty result.");
    return seen;
  } finally {
    tab.close();
    await fetch(`${BASE}/json/close/${target.id}`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}

function print(url, page, { max, links }) {
  console.log(`\n## ${page.title || url}\n${page.url}`);
  if (page.status >= 400) console.log(`HTTP ${page.status}: the site refused or has no such page.`);
  console.log(`\n${page.text.slice(0, max)}`);
  if (page.text.length > max) console.log(`[cut: ${page.text.length - max} more characters, use --max]`);
  if (!links) return;
  const unique = [...new Map(page.links.map(([label, href]) => [href, label]))];
  console.log(`\nLinks:\n${unique.slice(0, 60).map(([href, label]) => `- ${label}: ${href}`).join("\n")}`);
}

async function main() {
  const { values, positionals: urls } = parseArgs({
    allowPositionals: true,
    options: {
      links: { type: "boolean" },
      window: { type: "boolean" },
      max: { type: "string", default: "6000" },
    },
  });
  const max = Number(values.max);
  const valid = urls.length > 0 && urls.length <= MAX_URLS && urls.every((url) => /^https?:\/\//.test(url)) && max > 0;
  if (!valid) {
    console.error(`${USAGE}\nTakes 1 to ${MAX_URLS} http(s) URLs.`);
    process.exitCode = 2;
    return;
  }
  const started = await ensureChrome(values.window);
  try {
    const pages = await Promise.allSettled(urls.map(read));
    pages.forEach((page, i) => {
      if (page.status === "fulfilled") print(urls[i], page.value, { max, links: values.links });
      else console.error(`\n## ${urls[i]}\nFAILED: ${page.reason.message}`);
    });
    const good = (page) => page.status === "fulfilled" && !(page.value.status >= 400);
    if (!pages.every(good)) process.exitCode = 1;
  } finally {
    if (started) await closeChrome(started);
  }
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => setTimeout(() => process.exit(), 2000).unref()); // a socket Chrome left half closed
