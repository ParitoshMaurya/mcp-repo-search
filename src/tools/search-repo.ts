import fs from "node:fs";
import path from "node:path";
import { getState, resolvePath, touchClone } from "../repo-manager.js";

const DEFAULT_MAX_MATCHES = 50;
const SNIPPET_LENGTH = 200;

export const searchRepoName = "search_repo";
export const searchRepoDescription =
  "Search for text or regex in the cloned repo. Optional path (subdir) and fileGlob (e.g. *.ts). Call ensure_repo first. Resets idle timer.";

function matchGlob(name: string, pattern: string): boolean {
  if (!pattern || pattern === "*") return true;
  const re = new RegExp(
    "^" +
      pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".") +
      "$",
    "i"
  );
  return re.test(name);
}

function* walkDir(dir: string, fileGlob: string): Generator<string> {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.name === ".git" || e.name === "node_modules") continue;
    if (e.isDirectory()) {
      yield* walkDir(full, fileGlob);
    } else if (e.isFile() && matchGlob(e.name, fileGlob)) {
      yield full;
    }
  }
}

export async function handleSearchRepo(
  query: string,
  pathRelative?: string,
  fileGlob?: string
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const state = getState();
  if (state == null) {
    return {
      content: [{ type: "text", text: "No repo cloned. Call ensure_repo first." }],
    };
  }
  touchClone();
  const glob = fileGlob ?? "*";
  let searchRoot = state.clonePath;
  if (pathRelative != null && pathRelative !== "") {
    try {
      searchRoot = resolvePath(state.clonePath, pathRelative);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text", text: `Error: ${message}` }] };
    }
    if (!fs.existsSync(searchRoot) || !fs.statSync(searchRoot).isDirectory()) {
      return { content: [{ type: "text", text: `Path not found or not a directory: ${pathRelative}` }] };
    }
  }

  function escapeRe(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  let pattern: RegExp;
  try {
    if (query.startsWith("/") && query.length > 1) {
      const end = query.lastIndexOf("/");
      if (end > 1) {
        pattern = new RegExp(query.slice(1, end), "g");
      } else {
        pattern = new RegExp(escapeRe(query), "gi");
      }
    } else {
      pattern = new RegExp(escapeRe(query), "gi");
    }
  } catch {
    return { content: [{ type: "text", text: "Invalid regex pattern." }] };
  }

  const results: Array<{ path: string; snippets: string[] }> = [];
  let totalMatches = 0;

  for (const filePath of walkDir(searchRoot, glob)) {
    if (totalMatches >= DEFAULT_MAX_MATCHES) break;
    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf8");
    } catch {
      continue;
    }
    const relPath = path.relative(state.clonePath, filePath);
    const snippets: string[] = [];
    const lines = content.split(/\r?\n/);
    const testPattern = new RegExp(pattern.source, pattern.flags.replace("g", "") || undefined);
    for (let i = 0; i < lines.length && snippets.length < 5; i++) {
      const line = lines[i];
      if (testPattern.test(line)) {
        const trimmed = line.trim();
        const snippet = trimmed.length > SNIPPET_LENGTH ? trimmed.slice(0, SNIPPET_LENGTH) + "..." : trimmed;
        snippets.push(`  ${i + 1}: ${snippet}`);
        totalMatches++;
      }
    }
    if (snippets.length > 0) {
      results.push({ path: relPath, snippets });
    }
  }

  const lines: string[] = [];
  for (const r of results) {
    lines.push(`${r.path}:`);
    lines.push(...r.snippets);
    lines.push("");
  }
  const text = lines.length ? lines.join("\n") : `No matches for "${query}" in ${pathRelative || "repo"}.`;
  return { content: [{ type: "text", text }] };
}
