import fs from "node:fs";
import path from "node:path";
import { getState, resolvePath, touchClone } from "../repo-manager.js";

export const listDirectoryName = "list_directory";
export const listDirectoryDescription =
  'List files and directories in the cloned repo. Path is relative to repo root (default "."). Call ensure_repo first. Resets idle timer.';

export async function handleListDirectory(
  pathRelative: string
): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const state = getState();
  if (state == null) {
    return {
      content: [{ type: "text", text: "No repo cloned. Call ensure_repo first." }],
    };
  }
  touchClone();
  try {
    const absolutePath = resolvePath(state.clonePath, pathRelative || ".");
    if (!fs.existsSync(absolutePath)) {
      return { content: [{ type: "text", text: `Path not found: ${pathRelative || "."}` }] };
    }
    const stat = fs.statSync(absolutePath);
    if (!stat.isDirectory()) {
      return { content: [{ type: "text", text: `Not a directory: ${pathRelative || "."}` }] };
    }
    const entries = fs.readdirSync(absolutePath, { withFileTypes: true });
    const lines = entries.map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
    lines.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    const text = lines.join("\n") || "(empty)";
    return { content: [{ type: "text", text }] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { content: [{ type: "text", text: `Error: ${message}` }] };
  }
}
