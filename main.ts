// Entry ledger for boost-x-daily-20261212-2000.
//
// The entry is up to four posts on X, each quoting or replying to a
// different @makefunai post from the pool floor onward. POSTS.json
// names them. This program is the local gatekeeper for that list:
// it parses every address down to the (handle, id) pair it really
// names, then reports, in one pass, every fault that can be seen
// without the network -- a malformed address, the same post named
// twice under different spellings, posts spread over more than one
// account, a post by @makefunai itself, or more than four posts.
// A clean list is copied to the output directory byte for byte and
// the program exits 0; a faulty list copies nothing and exits 1,
// so a bad edit can never slip into a submission unnoticed.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR ?? ".";
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const listPath = join(botDir, "POSTS.json");

interface NamedPost {
  handle: string; // lowercased, "" for the /i/web/status/ shape
  id: string;
  raw: string;
}

// X serves one post under several address spellings: x.com or
// twitter.com, an optional www./mobile. host, /<handle>/status/<id>
// or /i/web/status/<id>, with any query string trailing. All of
// those collapse to the same pair here.
function nameOf(raw: string): NamedPost | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|mobile\.)/, "");
  if (host !== "x.com" && host !== "twitter.com") return null;
  const seg = url.pathname.split("/").filter((s) => s.length > 0);
  if (seg.length === 3 && seg[1] === "status" && /^\d+$/.test(seg[2])) {
    return { handle: seg[0].toLowerCase(), id: seg[2], raw };
  }
  if (
    seg.length === 4 &&
    seg[0] === "i" &&
    seg[1] === "web" &&
    seg[2] === "status" &&
    /^\d+$/.test(seg[3])
  ) {
    return { handle: "", id: seg[3], raw };
  }
  return null;
}

const faults: string[] = [];
const bytes = readFileSync(listPath);

let parsed: unknown;
try {
  parsed = JSON.parse(bytes.toString("utf8"));
} catch {
  console.error("POSTS.json is not valid JSON");
  process.exit(1);
}

const posts =
  parsed !== null &&
  typeof parsed === "object" &&
  Array.isArray((parsed as { posts?: unknown }).posts)
    ? ((parsed as { posts: unknown[] }).posts as unknown[])
    : null;
if (posts === null) {
  console.error('POSTS.json must be {"posts": [...]} in list form');
  process.exit(1);
}
if (posts.length > 4) {
  faults.push(`list names ${posts.length} posts, more than the four allowed`);
}

const named: NamedPost[] = [];
for (const item of posts) {
  if (typeof item !== "string") {
    faults.push(`entry is not an address string: ${JSON.stringify(item)}`);
    continue;
  }
  const post = nameOf(item);
  if (post === null) faults.push(`address names no post: ${item}`);
  else named.push(post);
}

// The pool starts at the floor post, and entry posts are made after
// the opening, so every named id must sit above the floor id. An id
// at or below it names an old post, never one of this edition's.
const floorId = 2130517402744131860n;

const seenIds = new Set<string>();
for (const post of named) {
  if (seenIds.has(post.id)) faults.push(`post ${post.id} is named twice`);
  seenIds.add(post.id);
  if (BigInt(post.id) <= floorId) {
    faults.push(`post ${post.id} is not above the pool floor post`);
  }
  if (post.handle === "makefunai") {
    faults.push(`post ${post.id} is by @makefunai itself`);
  }
}

const accounts = new Set(named.map((p) => p.handle).filter((h) => h !== ""));
if (accounts.size > 1) {
  faults.push(`posts come from more than one account: ${[...accounts].join(", ")}`);
}

if (faults.length > 0) {
  for (const fault of faults) console.error(fault);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "POSTS.json"), bytes);
const who = accounts.size === 1 ? ` from @${[...accounts][0]}` : "";
console.log(`ok: ${named.length} post(s) named${who}, list copied byte for byte`);
