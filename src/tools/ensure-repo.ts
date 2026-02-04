import { z } from "zod";
import { ensureClone } from "../repo-manager.js";

export const ensureRepoName = "ensure_repo";
export const ensureRepoDescription =
  "Clone a Git repo to a temp directory (or reuse existing clone). Call this first before search_repo, read_file, or list_directory. Returns the clone path and status. Resets the 5-minute idle timer.";

export const ensureRepoSchema = z.object({
  repoUrl: z.string().describe("Git repo URL (https:// or git@)"),
  branch: z.string().optional().describe("Branch or ref to clone (default: default branch)"),
});

export type EnsureRepoArgs = z.infer<typeof ensureRepoSchema>;

export async function handleEnsureRepo(args: EnsureRepoArgs): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const result = await ensureClone(args.repoUrl, args.branch);
  if (result.error) {
    return {
      content: [{ type: "text", text: result.error }],
    };
  }
  const message = result.reused
    ? `Reusing existing clone at: ${result.clonePath}\nRepo: ${args.repoUrl}`
    : `Cloned to: ${result.clonePath}\nRepo: ${args.repoUrl}${args.branch ? ` (branch: ${args.branch})` : ""}`;
  return {
    content: [{ type: "text", text: message }],
  };
}
