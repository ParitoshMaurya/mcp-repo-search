/**
 * Repo manager: clone to temp dir, path validation, TTL timer, cleanup.
 * State is in-memory; one repo at a time.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { simpleGit } from "simple-git";

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const ALLOWED_URL_PREFIXES = ["https://", "http://", "git@"];

export interface CloneState {
  repoUrl: string;
  clonePath: string;
  clonedAt: number;
  branch?: string;
}

let state: CloneState | null = null;
let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
let cloneInProgress = false;

function getTtlMs(): number {
  const env = process.env.MCP_REPO_SEARCH_TTL_SECONDS;
  if (env != null) {
    const n = parseInt(env, 10);
    if (!Number.isNaN(n) && n > 0) return n * 1000;
  }
  return DEFAULT_TTL_MS;
}

function resetCleanupTimer(): void {
  if (cleanupTimer != null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
  if (state == null) return;
  const ttl = getTtlMs();
  cleanupTimer = setTimeout(() => {
    cleanupTimer = null;
    if (state == null) return;
    const toDelete = state.clonePath;
    state = null;
    try {
      if (fs.existsSync(toDelete)) {
        fs.rmSync(toDelete, { recursive: true, force: true });
      }
    } catch (e) {
      console.error("[mcp-repo-search] Cleanup failed:", e);
    }
  }, ttl);
}

export function normalizeRepoUrl(url: string): string {
  const trimmed = url.trim();
  if (!ALLOWED_URL_PREFIXES.some((p) => trimmed.startsWith(p))) {
    throw new Error(
      `Invalid repo URL: only https://, http://, and git@ URLs are allowed. Got: ${trimmed.slice(0, 50)}`
    );
  }
  return trimmed;
}

export function getState(): CloneState | null {
  return state;
}

export function isCloneInProgress(): boolean {
  return cloneInProgress;
}

/**
 * Resolve and validate path under clone root. Throws if path escapes.
 */
export function resolvePath(cloneRoot: string, relativePath: string): string {
  const resolved = path.resolve(cloneRoot, path.normalize(relativePath));
  const rel = path.relative(cloneRoot, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes clone root: ${relativePath}`);
  }
  return resolved;
}

/**
 * Clone repo to a new temp dir. If state already exists for this repo and path exists, reuse and reset TTL.
 * If different repo or expired (dir missing), clone fresh. Serialized: one clone at a time.
 */
export async function ensureClone(
  repoUrl: string,
  branch?: string
): Promise<{ clonePath: string; reused: boolean; error?: string }> {
  const url = normalizeRepoUrl(repoUrl);

  if (cloneInProgress) {
    return {
      clonePath: "",
      reused: false,
      error: "Another clone or cleanup is in progress. Please try again shortly.",
    };
  }

  // Reuse if same repo and directory still exists
  if (state != null && state.repoUrl === url) {
    const sameBranch =
      (branch == null && state.branch == null) ||
      (branch != null && state.branch === branch);
    if (sameBranch && fs.existsSync(state.clonePath)) {
      resetCleanupTimer();
      return { clonePath: state.clonePath, reused: true };
    }
    // Different branch or dir missing: clear and re-clone
    state = null;
    resetCleanupTimer();
    if (cleanupTimer == null && state == null) {
      // already cleared
    }
  }

  cloneInProgress = true;
  const tempBase =
    process.env.MCP_REPO_SEARCH_TEMP_DIR ?? path.join(os.tmpdir(), "mcp-repo-search");
  const dirName = `clone-${randomBytes(8).toString("hex")}`;
  const clonePath = path.join(tempBase, dirName);

  try {
    if (!fs.existsSync(tempBase)) {
      fs.mkdirSync(tempBase, { recursive: true });
    }
    const git = simpleGit();
    const options = ["--depth", "1"];
    if (branch) {
      options.push("--branch", branch);
    }
    await git.clone(url, clonePath, options);
    state = {
      repoUrl: url,
      clonePath,
      clonedAt: Date.now(),
      branch: branch ?? undefined,
    };
    resetCleanupTimer();
    return { clonePath, reused: false };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[mcp-repo-search] Clone failed:", e);
    if (fs.existsSync(clonePath)) {
      try {
        fs.rmSync(clonePath, { recursive: true, force: true });
      } catch (_) {}
    }
    return {
      clonePath: "",
      reused: false,
      error: `Clone failed: ${message}`,
    };
  } finally {
    cloneInProgress = false;
  }
}

/**
 * Call when a tool uses the clone (read/search/list). Resets idle TTL.
 */
export function touchClone(): void {
  if (state != null) {
    resetCleanupTimer();
  }
}
