#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import fs from "fs";
import path from "path";
import { execFileSync, spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = __dirname;

// Workspace selecionado pelo usuário (default: raiz deste próprio projeto)
let workspaceRoot = REPO_ROOT;

const server = new McpServer({
  name: "@chronokairo/claude-code-free-mcp",
  version: "1.0.0",
});

// --- Helpers de caminho e segurança ---

/**
 * Define o workspace do usuário. Qualquer tool de arquivo passa a operar
 * dentro deste diretório (protegido contra path traversal).
 */
function setWorkspace(newPath) {
  const resolved = path.resolve(newPath);
  if (!fs.existsSync(resolved)) {
    throw new Error("Caminho não existe");
  }
  if (!fs.statSync(resolved).isDirectory()) {
    throw new Error("Caminho não é um diretório");
  }
  workspaceRoot = resolved;
  return workspaceRoot;
}

function getWorkspace() {
  return workspaceRoot;
}

/**
 * Resolve um caminho relativo garantindo que fique dentro do workspace atual.
 * Resolve symlinks do ancestral existente mais profundo para que links
 * dentro do workspace não consigam apontar para fora dele.
 */
function resolveWithinProject(filePath) {
  const fullPath = path.resolve(workspaceRoot, filePath);
  const relative = path.relative(workspaceRoot, fullPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Path traversal not allowed");
  }

  // Caminha até o ancestral existente mais profundo, resolvendo symlinks
  // nesse ponto; o restante (ainda inexistente) não pode conter links.
  let existing = fullPath;
  const tail = [];
  for (let guard = 0; guard < 256; guard++) {
    try {
      fs.statSync(existing);
      break;
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) break;
      tail.unshift(path.basename(existing));
      existing = parent;
    }
  }

  let realExisting;
  try {
    realExisting = fs.realpathSync(existing);
  } catch {
    realExisting = existing;
  }
  let realRoot;
  try {
    realRoot = fs.realpathSync(workspaceRoot);
  } catch {
    realRoot = workspaceRoot;
  }

  const realPath = path.join(realExisting, ...tail);
  const realRelative = path.relative(realRoot, realPath);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw new Error("Path traversal not allowed");
  }
  return realPath;
}

/**
 * Valida nomes de branch/ref git.
 */
function isSafeRefName(name) {
  return (
    typeof name === "string" &&
    /^[a-zA-Z0-9._/-]+$/.test(name) &&
    !name.includes("..") &&
    !name.startsWith("-")
  );
}

/**
 * Valida caminhos relativos usados como argumentos git.
 */
function isSafeGitPath(filePath) {
  if (typeof filePath !== "string" || filePath.length === 0) return false;
  if (path.isAbsolute(filePath) || filePath.startsWith("-")) return false;
  try {
    resolveWithinProject(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Executa um comando git SEM shell, com array de argumentos.
 */
function runGit(args) {
  return execFileSync("git", args, {
    cwd: workspaceRoot,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// --- Operações de arquivo ---

function readFile(filePath) {
  const fullPath = resolveWithinProject(filePath);
  return fs.readFileSync(fullPath, "utf-8");
}

function writeFile(filePath, content) {
  const fullPath = resolveWithinProject(filePath);
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fullPath, content, "utf-8");
  return `File written: ${filePath}`;
}

function createFile(filePath, content = "") {
  const fullPath = resolveWithinProject(filePath);
  if (fs.existsSync(fullPath)) {
    throw new Error(`File already exists: ${filePath}`);
  }
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fullPath, content, "utf-8");
  return `File created: ${filePath}`;
}

function deleteFile(filePath) {
  const fullPath = resolveWithinProject(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const stat = fs.statSync(fullPath);
  if (stat.isDirectory()) {
    fs.rmSync(fullPath, { recursive: true, force: true });
    return `Directory removed: ${filePath}`;
  }
  fs.unlinkSync(fullPath);
  return `File deleted: ${filePath}`;
}

function renameFile(oldPath, newPath) {
  const oldFull = resolveWithinProject(oldPath);
  const newFull = resolveWithinProject(newPath);
  if (!fs.existsSync(oldFull)) {
    throw new Error(`File not found: ${oldPath}`);
  }
  if (fs.existsSync(newFull)) {
    throw new Error(`Target already exists: ${newPath}`);
  }
  const newDir = path.dirname(newFull);
  if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });
  fs.renameSync(oldFull, newFull);
  return `Renamed ${oldPath} -> ${newPath}`;
}

function replaceInFile(filePath, search, replace) {
  const fullPath = resolveWithinProject(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const content = fs.readFileSync(fullPath, "utf-8");
  const occurrences = occurrenceCount(content, search);
  if (occurrences === 0) {
    return `No occurrences of "${search}" found in ${filePath}`;
  }
  const newContent = content.split(search).join(replace);
  fs.writeFileSync(fullPath, newContent, "utf-8");
  return `Replaced ${occurrences} occurrence(s) in ${filePath}`;
}

function occurrenceCount(content, search) {
  let count = 0;
  let pos = 0;
  while ((pos = content.indexOf(search, pos)) !== -1) {
    count++;
    pos += search.length;
  }
  return count;
}

function listFiles(dirPath, recursive = false) {
  const fullPath = resolveWithinProject(dirPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Directory not found: ${dirPath}`);
  }

  const results = [];
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") || ["node_modules", "dist", "build"].includes(entry.name))
        continue;
      // Não atravessa symlinks: evita fuga do workspace e loops.
      if (entry.isSymbolicLink()) continue;

      const fullPath = path.join(dir, entry.name);
      const relative = path.relative(workspaceRoot, fullPath);

      if (entry.isDirectory()) {
        results.push(`📁 ${relative}/`);
        if (recursive) walk(fullPath);
      } else {
        results.push(`📄 ${relative}`);
      }
    }
  };

  walk(fullPath);
  return results.join("\n");
}

// --- Execução de comandos (allowlist estrita, sem shell) ---

const ALLOWED_COMMANDS = [
  { file: "node", args: ["--version"] },
  { file: "npm", args: ["test"] },
  { file: "npm", args: ["run", "build"] },
  { file: "npm", args: ["run", "lint"] },
  { file: "pnpm", args: ["test"] },
  { file: "pnpm", args: ["run", "build"] },
  { file: "pnpm", args: ["run", "lint"] },
  { file: "git", args: ["status"] },
];

function resolveCommandFile(file) {
  if (process.platform === "win32" && (file === "npm" || file === "pnpm")) {
    return `${file}.cmd`;
  }
  return file;
}

function executeCommand(command) {
  const tokens = String(command ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return "Nenhum comando fornecido";

  const [file, ...args] = tokens;
  const allowed = ALLOWED_COMMANDS.find(
    (c) =>
      c.file === file &&
      c.args.length === args.length &&
      c.args.every((expected, i) => expected === args[i])
  );

  if (!allowed) {
    const lista = ALLOWED_COMMANDS.map((c) => `${c.file} ${c.args.join(" ")}`).join(", ");
    return `Comando não permitido: "${command}". Comandos aceitos: ${lista}`;
  }

  const result = spawnSync(resolveCommandFile(file), args, {
    cwd: workspaceRoot,
    encoding: "utf-8",
    shell: false,
    timeout: 30000,
  });

  if (result.error) {
    return `Error: ${result.error.message}`;
  }
  if (result.status !== 0) {
    return `Command failed (exit ${result.status}): ${result.stderr || result.stdout || ""}`;
  }
  return result.stdout;
}

// --- Busca ---

function searchFiles(pattern, type) {
  // Endurecimento: limita tamanho do padrão e rejeita regex inválida,
  // mitigando ReDoS e erros não tratados vindos do modelo/LLM.
  const patternStr = String(pattern ?? "");
  if (patternStr.length === 0) return "No matches found";
  if (patternStr.length > 256) return "Search pattern too long (max 256 chars)";
  let regex;
  try {
    regex = new RegExp(patternStr, "i");
  } catch (error) {
    return `Invalid search pattern: ${error instanceof Error ? error.message : String(error)}`;
  }
  const results = [];

  const search = (dir) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".") || ["node_modules", "dist"].includes(entry.name))
          continue;
        // Não atravessa symlinks: evita leitura fora do workspace e loops.
        if (entry.isSymbolicLink()) continue;

        const fullPath = path.join(dir, entry.name);
        const relative = path.relative(workspaceRoot, fullPath);

        if (entry.isDirectory()) {
          search(fullPath);
        } else if (type === "filename") {
          if (regex.test(entry.name)) results.push(relative);
        } else if (type === "content") {
          try {
            const content = fs.readFileSync(fullPath, "utf-8");
            if (regex.test(content)) results.push(relative);
          } catch {}
        }
      }
    } catch {}
  };

  search(workspaceRoot);
  return results.length > 0 ? results.join("\n") : "No matches found";
}

// --- Estrutura e git ---

function getProjectStructure() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(workspaceRoot, "package.json"), "utf-8")
    );

    let packages = [];
    try {
      packages = fs
        .readdirSync(path.join(workspaceRoot, "packages"), { withFileTypes: true })
        .filter((f) => f.isDirectory())
        .map((f) => f.name);
    } catch {}

    return {
      name: pkg.name,
      version: pkg.version,
      packages,
      scripts: Object.keys(pkg.scripts || {}),
      workspace: workspaceRoot,
    };
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function getGitStatus() {
  try {
    const status = runGit(["status", "--porcelain"]);
    const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]).trim();
    return `Branch: ${branch}\nWorkspace: ${workspaceRoot}\n\nChanges:\n${status || "No changes"}`;
  } catch {
    return "Git not available";
  }
}

function gitLog(maxCount = 10) {
  try {
    const n = Math.min(Math.max(Math.trunc(Number(maxCount) || 10), 1), 100);
    const log = runGit(["log", "--oneline", `-${n}`, "--graph", "--decorate"]);
    return log || "No commits found";
  } catch {
    return "Git not available";
  }
}

function gitDiff(filePath = null) {
  try {
    if (filePath && !isSafeGitPath(filePath)) {
      throw new Error("Path traversal not allowed");
    }
    const diff = filePath ? runGit(["diff", "--", filePath]) : runGit(["diff", "--stat"]);
    return diff || "No changes";
  } catch (error) {
    return error instanceof Error ? error.message : "Git not available";
  }
}

function gitAdd(filePath) {
  try {
    if (!isSafeGitPath(filePath)) throw new Error("Path traversal not allowed");
    runGit(["add", "--", filePath]);
    return `Added: ${filePath}`;
  } catch (error) {
    return `Error adding file: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function gitCommit(message) {
  try {
    const output = runGit(["commit", "-m", String(message ?? "")]);
    return output;
  } catch (error) {
    return `Error committing: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function gitPush(branch = "main") {
  try {
    if (!isSafeRefName(branch)) throw new Error("Nome de branch inválido");
    const output = runGit(["push", "origin", branch]);
    return output;
  } catch (error) {
    return `Error pushing: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function gitPull(branch = "main") {
  try {
    if (!isSafeRefName(branch)) throw new Error("Nome de branch inválido");
    const output = runGit(["pull", "origin", branch]);
    return output;
  } catch (error) {
    return `Error pulling: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function gitBranch(action = "list", branchName = null) {
  try {
    let output;
    if (action === "list") {
      output = runGit(["branch", "-a"]);
    } else if (action === "create" && branchName) {
      if (!isSafeRefName(branchName)) throw new Error("Nome de branch inválido");
      output = runGit(["branch", branchName]);
    } else if (action === "delete" && branchName) {
      if (!isSafeRefName(branchName)) throw new Error("Nome de branch inválido");
      output = runGit(["branch", "-d", branchName]);
    } else if (action === "checkout" && branchName) {
      if (!isSafeRefName(branchName)) throw new Error("Nome de branch inválido");
      output = runGit(["checkout", branchName]);
    } else {
      return "Invalid action or missing branch name";
    }
    return output || "Branch operation completed";
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function gitStash(action = "list") {
  try {
    let output;
    if (action === "list") {
      output = runGit(["stash", "list"]);
    } else if (action === "save") {
      output = runGit(["stash", "push", "-u", "-m", "MCP stash"]);
    } else if (action === "pop") {
      output = runGit(["stash", "pop"]);
    } else {
      return "Invalid action";
    }
    return output || "Stash operation completed";
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// --- Registro de tools ---

server.registerTool(
  "set_workspace",
  {
    description: "Seleciona o projeto do usuário. Todas as operações de arquivo e git passam a operar neste diretório.",
    inputSchema: z.object({
      projectPath: z.string().describe("Caminho absoluto ou relativo para o projeto do usuário"),
    }),
  },
  async (args) => {
    const result = setWorkspace(args.projectPath);
    return { content: [{ type: "text", text: `Workspace definido: ${result}` }] };
  }
);

server.registerTool(
  "get_workspace",
  {
    description: "Retorna o workspace atualmente selecionado.",
    inputSchema: z.object({}),
  },
  async () => {
    return { content: [{ type: "text", text: `Workspace atual: ${getWorkspace()}` }] };
  }
);

server.registerTool(
  "read_file",
  {
    description: "Read the contents of a file",
    inputSchema: z.object({
      path: z.string().describe("Relative path to the file"),
    }),
  },
  async (args) => {
    const result = readFile(args.path);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "write_file",
  {
    description: "Write or create a file (overwrites if exists)",
    inputSchema: z.object({
      path: z.string().describe("Relative path to the file"),
      content: z.string().describe("File content"),
    }),
  },
  async (args) => {
    const result = writeFile(args.path, args.content);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "create_file",
  {
    description: "Create a new file (fails if already exists)",
    inputSchema: z.object({
      path: z.string().describe("Relative path to the file"),
      content: z.string().optional().describe("File content (default empty)"),
    }),
  },
  async (args) => {
    const result = createFile(args.path, args.content ?? "");
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "delete_file",
  {
    description: "Delete a file or directory",
    inputSchema: z.object({
      path: z.string().describe("Relative path to the file or directory"),
    }),
  },
  async (args) => {
    const result = deleteFile(args.path);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "rename_file",
  {
    description: "Rename or move a file/directory",
    inputSchema: z.object({
      oldPath: z.string().describe("Current relative path"),
      newPath: z.string().describe("New relative path"),
    }),
  },
  async (args) => {
    const result = renameFile(args.oldPath, args.newPath);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "replace_in_file",
  {
    description: "Replace all occurrences of a string in a file",
    inputSchema: z.object({
      path: z.string().describe("Relative path to the file"),
      search: z.string().describe("Text to search for"),
      replace: z.string().describe("Text to replace with"),
    }),
  },
  async (args) => {
    const result = replaceInFile(args.path, args.search, args.replace);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "list_files",
  {
    description: "List files in a directory",
    inputSchema: z.object({
      path: z.string().optional().describe("Directory path"),
      recursive: z.boolean().optional().describe("List recursively"),
    }),
  },
  async (args) => {
    const result = listFiles(args.path || ".", args.recursive || false);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "execute_command",
  {
    description:
      "Execute a command from a strict allowlist (node --version, npm test/build/lint, pnpm test/build/lint, git status). Any other command is rejected.",
    inputSchema: z.object({
      command: z.string().describe("Command to execute (must match the allowlist)"),
    }),
  },
  async (args) => {
    const result = executeCommand(args.command);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "search_files",
  {
    description: "Search for files or content",
    inputSchema: z.object({
      pattern: z.string().describe("Search pattern"),
      type: z.enum(["filename", "content"]).describe("Search type"),
    }),
  },
  async (args) => {
    const result = searchFiles(args.pattern, args.type);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "get_project_structure",
  {
    description: "Get project structure",
    inputSchema: z.object({}),
  },
  async () => {
    const result = getProjectStructure();
    return {
      content: [
        {
          type: "text",
          text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

server.registerTool(
  "get_git_status",
  {
    description: "Get git status",
    inputSchema: z.object({}),
  },
  async () => {
    const result = getGitStatus();
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_log",
  {
    description: "Show git commit history",
    inputSchema: z.object({
      maxCount: z.number().optional().describe("Number of commits to show (default: 10)"),
    }),
  },
  async (args) => {
    const result = gitLog(args.maxCount || 10);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_diff",
  {
    description: "Show git diff",
    inputSchema: z.object({
      filePath: z.string().optional().describe("File path for diff (default: shows all changes)"),
    }),
  },
  async (args) => {
    const result = gitDiff(args.filePath);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_add",
  {
    description: "Stage a file for commit",
    inputSchema: z.object({
      filePath: z.string().describe("File path to add"),
    }),
  },
  async (args) => {
    const result = gitAdd(args.filePath);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_commit",
  {
    description: "Create a commit with a message",
    inputSchema: z.object({
      message: z.string().describe("Commit message"),
    }),
  },
  async (args) => {
    const result = gitCommit(args.message);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_push",
  {
    description: "Push commits to remote repository",
    inputSchema: z.object({
      branch: z.string().optional().describe("Branch to push (default: main)"),
    }),
  },
  async (args) => {
    const result = gitPush(args.branch || "main");
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_pull",
  {
    description: "Pull commits from remote repository",
    inputSchema: z.object({
      branch: z.string().optional().describe("Branch to pull (default: main)"),
    }),
  },
  async (args) => {
    const result = gitPull(args.branch || "main");
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_branch",
  {
    description: "List or manage git branches",
    inputSchema: z.object({
      action: z.enum(["list", "create", "delete", "checkout"]).optional().describe("Action to perform"),
      branchName: z.string().optional().describe("Branch name (required for create, delete, checkout)"),
    }),
  },
  async (args) => {
    const result = gitBranch(args.action || "list", args.branchName);
    return { content: [{ type: "text", text: result }] };
  }
);

server.registerTool(
  "git_stash",
  {
    description: "Manage git stash",
    inputSchema: z.object({
      action: z.enum(["list", "save", "pop"]).optional().describe("Action to perform"),
    }),
  },
  async (args) => {
    const result = gitStash(args.action || "list");
    return { content: [{ type: "text", text: result }] };
  }
);

// --- Start server ---

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`MCP server running (workspace: ${workspaceRoot})`);
  await new Promise((resolve, reject) => {
    const keepAlive = setInterval(() => {}, 60_000);
    const cleanup = () => {
      clearInterval(keepAlive);
      process.stdin.off("end", shutdown);
      process.stdin.off("close", shutdown);
      process.stdin.off("error", onError);
    };
    const shutdown = () => {
      cleanup();
      server.close().then(resolve, reject);
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };

    process.stdin.once("end", shutdown);
    process.stdin.once("close", shutdown);
    process.stdin.once("error", onError);
  });
}

// Auto-start é desativado quando a variável está definida (usado pelos testes).
if (!process.env.CLAUDE_CODE_FREE_MCP_NO_AUTOSTART) {
  main().catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}

// Internals exportados para testes de segurança (não fazem parte da API MCP).
export const __testHelpers = {
  setWorkspace,
  getWorkspace,
  resolveWithinProject,
  readFile,
  writeFile,
  searchFiles,
  listFiles,
};

