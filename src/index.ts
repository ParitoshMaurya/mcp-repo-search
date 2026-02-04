/**
 * MCP Repo Search Server – stdio transport.
 * Log to stderr only (stdout is used for JSON-RPC).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  ensureRepoName,
  ensureRepoDescription,
  handleEnsureRepo,
} from "./tools/ensure-repo.js";
import {
  getRepoStatusName,
  getRepoStatusDescription,
  handleGetRepoStatus,
} from "./tools/get-repo-status.js";
import {
  readFileName,
  readFileDescription,
  handleReadFile,
} from "./tools/read-file.js";
import {
  listDirectoryName,
  listDirectoryDescription,
  handleListDirectory,
} from "./tools/list-directory.js";
import {
  searchRepoName,
  searchRepoDescription,
  handleSearchRepo,
} from "./tools/search-repo.js";

const server = new McpServer({
  name: "mcp-repo-search",
  version: "1.0.0",
});

server.registerTool(
  ensureRepoName,
  {
    description: ensureRepoDescription,
    inputSchema: {
      repoUrl: z.string().describe("Git repo URL (https:// or git@)"),
      branch: z.string().optional().describe("Branch or ref to clone (default: default branch)"),
    },
  },
  async (args) => {
    const result = await handleEnsureRepo(args);
    return { content: result.content };
  }
);

server.registerTool(
  getRepoStatusName,
  {
    description: getRepoStatusDescription,
    inputSchema: {},
  },
  async () => {
    const result = await handleGetRepoStatus();
    return { content: result.content };
  }
);

server.registerTool(
  readFileName,
  {
    description: readFileDescription,
    inputSchema: {
      path: z.string().describe("Path relative to repo root"),
    },
  },
  async (args) => {
    const result = await handleReadFile(args.path);
    return { content: result.content };
  }
);

server.registerTool(
  listDirectoryName,
  {
    description: listDirectoryDescription,
    inputSchema: {
      path: z.string().optional().describe('Path relative to repo root (default ".")'),
    },
  },
  async (args) => {
    const result = await handleListDirectory(args.path ?? ".");
    return { content: result.content };
  }
);

server.registerTool(
  searchRepoName,
  {
    description: searchRepoDescription,
    inputSchema: {
      query: z.string().describe("Search string or regex (e.g. /pattern/)"),
      path: z.string().optional().describe("Subdir to search (optional)"),
      fileGlob: z.string().optional().describe("File glob e.g. *.ts (optional)"),
    },
  },
  async (args) => {
    const result = await handleSearchRepo(args.query, args.path, args.fileGlob);
    return { content: result.content };
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[mcp-repo-search] Server running on stdio");
}

main().catch((err) => {
  console.error("[mcp-repo-search] Fatal:", err);
  process.exit(1);
});
