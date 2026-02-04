import fs from "node:fs";
import { getState, resolvePath, touchClone } from "../repo-manager.js";

const MAX_FILE_SIZE = 512 * 1024; // 512 KB

export const readFileName = "read_file";
export const readFileDescription =
  "Read a file from the cloned repo. Path is relative to repo root. Call ensure_repo first. Resets idle timer.";

export async function handleReadFile(pathRelative: string): Promise<{ content: Array<{ type: "text"; text: string }> }> {
  const state = getState();
  if (state == null) {
    return {
      content: [{ type: "text", text: "No repo cloned. Call ensure_repo first." }],
    };
  }
  touchClone();
  try {
    const absolutePath = resolvePath(state.clonePath, pathRelative);
    if (!fs.existsSync(absolutePath)) {
      return { content: [{ type: "text", text: `File not found: ${pathRelative}` }] };
    }
    const stat = fs.statSync(absolutePath);
    if (!stat.isFile()) {
      return { content: [{ type: "text", text: `Not a file: ${pathRelative}` }] };
    }
    if (stat.size > MAX_FILE_SIZE) {
      return {
        content: [
          {
            type: "text",
            text: `File too large (${stat.size} bytes, max ${MAX_FILE_SIZE}). Use search_repo to find relevant parts.`,
          },
        ],
      };
    }
    const content = fs.readFileSync(absolutePath, "utf8");
    return { content: [{ type: "text", text: content }] };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { content: [{ type: "text", text: `Error: ${message}` }] };
  }
}
