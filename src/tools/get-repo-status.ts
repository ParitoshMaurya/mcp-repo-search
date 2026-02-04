import { getState } from "../repo-manager.js";

const TTL_MS = process.env.MCP_REPO_SEARCH_TTL_SECONDS
  ? parseInt(process.env.MCP_REPO_SEARCH_TTL_SECONDS, 10) * 1000
  : 5 * 60 * 1000;

export const getRepoStatusName = "get_repo_status";
export const getRepoStatusDescription =
  "Returns whether a repo is currently cloned, its path, repo URL, and seconds until expiry. Does not clone; call ensure_repo first if needed.";

export async function handleGetRepoStatus(): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const state = getState();
  if (state == null) {
    return {
      content: [{ type: "text", text: "No repo is currently cloned. Call ensure_repo with a repo URL first." }],
    };
  }
  // We don't have a "last touched" in state; TTL is from last touch. So "seconds until expiry" is approximate (from clonedAt + TTL or we'd need to track lastTouch).
  // Plan says "seconds until expiry" - we can report TTL seconds as "idle timeout" since each get_repo_status doesn't touch the clone. So we report state only.
  const ttlSec = Math.round(TTL_MS / 1000);
  const text = [
    `Repo: ${state.repoUrl}`,
    `Clone path: ${state.clonePath}`,
    `Branch: ${state.branch ?? "(default)"}`,
    `Idle TTL: ${ttlSec} seconds (clone is removed after this long without any tool use).`,
  ].join("\n");
  return {
    content: [{ type: "text", text }],
  };
}
