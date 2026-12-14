#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import fs from "fs";
import path from "path";
import { execFileSync, spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// server.js fica na raiz do projeto, então a raiz do repositório é o próprio __dirname.
const REPO_ROOT = __dirname;
const VERSION = "1.1.0";

// --- Ambiente do shell ---

// Alguns hosts MCP (ex.: Claude Desktop) filtram o environment do processo,
// removendo variáveis essenciais do Windows (PATHEXT, ComSpec). Sem PATHEXT
// completo, o PowerShell não resolve executáveis nativos (node, git, npm).
const STANDARD_PATHEXT = ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC;.CPL";

if (process.platform === "win32") {
  const extensions = (process.env.PATHEXT || "")
    .split(";")
    .map((ext) => ext.trim())
    .filter(Boolean);

  for (const ext of STANDARD_PATHEXT.split(";")) {
    if (!extensions.some((current) => current.toUpperCase() === ext)) {
      extensions.push(ext);
    }
  }
  process.env.PATHEXT = extensions.join(";");

  if (!process.env.SystemRoot && !process.env.windir) {
    process.env.SystemRoot = "C:\\Windows";
  }
  if (!process.env.ComSpec) {
    process.env.ComSpec = path.join(
      process.env.SystemRoot || process.env.windir,
      "System32",
      "cmd.exe"
    );
  }
}

// --- Limites e constantes ---

const IGNORED_DIRS = new Set([".git", "node_modules", "dist", "build"]);
const MAX_FILE_BYTES = 1_000_000; // arquivos maiores são ignorados na busca por conteúdo
const MAX_READ_BYTES = 20_000_000; // limite duro para read_file
const MAX_OUTPUT_CHARS = 200_000; // limite de saída por chamada
const MAX_LINE_LENGTH = 2000; // linhas maiores são ignoradas na busca
const MAX_PATTERN_LENGTH = 256;
const DEFAULT_MAX_RESULTS = 200;
const MAX_LIST_ENTRIES = 5000;

// Workspace selecionado pelo usuário (default: raiz deste próprio projeto)
let workspaceRoot = REPO_ROOT;
let workspaceReal = fs.realpathSync(REPO_ROOT);

const server = new McpServer({
  name: "@chronokairo/claude-code-free-mcp",
  version: VERSION,
});

// --- Helpers de caminho e segurança ---

function isInside(base, target) {
  const rel = path.relative(base, target);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel))
  );
}

function pathExists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Define o workspace do usuário. Qualquer tool de arquivo passa a operar
 * dentro deste diretório (protegido contra path traversal e symlinks).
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
  workspaceReal = fs.realpathSync(resolved);
  return workspaceRoot;
}

function getWorkspace() {
  return workspaceRoot;
}

/**
 * Resolve um caminho relativo garantindo que fique dentro do workspace atual.
 * Além da checagem textual, resolve links simbólicos (realpath) do ancestral
 * existente mais próximo, impedindo que um symlink aponte para fora do workspace.
 */
function resolveWithinProject(filePath) {
  if (typeof filePath !== "string") {
    throw new Error("Caminho inválido");
  }
  const fullPath = path.resolve(workspaceRoot, filePath);
  if (!isInside(workspaceRoot, fullPath)) {
    throw new Error("Path traversal not allowed");
  }

  let probe = fullPath;
  while (!pathExists(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }

  let realProbe;
  try {
    realProbe = fs.realpathSync(probe);
  } catch {
    throw new Error("Path traversal not allowed (link simbólico inválido)");
  }
  if (!isInside(workspaceReal, realProbe)) {
    throw new Error("Path traversal not allowed (link simbólico fora do workspace)");
  }
  return fullPath;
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
 * Em caso de falha, propaga a mensagem real do git.
 */
function runGit(args) {
  try {
    return execFileSync("git", args, {
      cwd: workspaceRoot,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (error) {
    const detail = String(error?.stderr || error?.stdout || error?.message || "").trim();
    throw new Error(detail || "Git not available");
  }
}

function currentBranch() {
  const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  if (!branch || branch === "HEAD") {
    throw new Error("HEAD destacado (detached); informe a branch explicitamente");
  }
  return branch;
}

function clip(text) {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `[... saída truncada ...]\n${text.slice(-MAX_OUTPUT_CHARS)}`;
}

// --- Operações de arquivo ---

function readFile(filePath, offset, limit) {
  const fullPath = resolveWithinProject(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const stat = fs.statSync(fullPath);
  if (stat.isDirectory()) {
    throw new Error(`É um diretório, não um arquivo: ${filePath}`);
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new Error(`Arquivo muito grande (${stat.size} bytes)`);
  }

  const content = fs.readFileSync(fullPath, "utf-8");
  if (offset == null && limit == null && content.length <= MAX_OUTPUT_CHARS) {
    return content;
  }

  const lines = content.split("\n");
  const start = Math.max((offset ?? 1) - 1, 0);
  const end = limit != null ? Math.min(start + limit, lines.length) : lines.length;

  const shown = [];
  let chars = 0;
  let truncated = false;
  for (let i = start; i < end; i++) {
    const line = lines[i];
    if (chars + line.length + 1 > MAX_OUTPUT_CHARS) {
      truncated = true;
      if (shown.length === 0) shown.push(line.slice(0, MAX_OUTPUT_CHARS));
      break;
    }
    shown.push(line);
    chars += line.length + 1;
  }

  const last = start + shown.length;
  const header =
    `[linhas ${Math.min(start + 1, lines.length)}-${last} de ${lines.length}` +
    (truncated || last < end ? `; continue com offset=${last + 1}` : "") +
    "]";
  return `${header}\n${shown.join("\n")}`;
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
  if (path.resolve(fullPath) === path.resolve(workspaceRoot)) {
    throw new Error("Não é permitido apagar a raiz do workspace");
  }
  const firstSegment = path.relative(workspaceRoot, fullPath).split(path.sep)[0];
  if (firstSegment === ".git") {
    throw new Error("Não é permitido apagar o diretório .git");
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

function occurrenceCount(content, search) {
  if (!search) return 0;
  let count = 0;
  let pos = 0;
  while ((pos = content.indexOf(search, pos)) !== -1) {
    count++;
    pos += search.length;
  }
  return count;
}

function replaceInFile(filePath, search, replace) {
  if (!search) throw new Error("O texto a buscar não pode ser vazio");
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

/**
 * Edição segura: falha se o trecho não existir ou não for único
 * (a menos que replaceAll seja usado).
 */
function editFile(filePath, oldString, newString, replaceAll = false) {
  if (!oldString) throw new Error("old_string não pode ser vazio");
  if (oldString === newString) throw new Error("old_string e new_string são idênticos");
  const fullPath = resolveWithinProject(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const content = fs.readFileSync(fullPath, "utf-8");
  const count = occurrenceCount(content, oldString);
  if (count === 0) {
    throw new Error(`Trecho não encontrado em ${filePath}`);
  }
  if (count > 1 && !replaceAll) {
    throw new Error(
      `O trecho aparece ${count} vezes em ${filePath}; inclua mais contexto ou use replaceAll`
    );
  }
  const newContent = replaceAll
    ? content.split(oldString).join(newString)
    : content.replace(oldString, () => newString);
  fs.writeFileSync(fullPath, newContent, "utf-8");
  return `Edited ${filePath} (${replaceAll ? count : 1} replacement(s))`;
}

function listFiles(dirPath, recursive = false) {
  const fullPath = resolveWithinProject(dirPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Directory not found: ${dirPath}`);
  }
  if (!fs.statSync(fullPath).isDirectory()) {
    throw new Error(`Não é um diretório: ${dirPath}`);
  }

  const results = [];
  let truncated = false;
  const walkDir = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (results.length >= MAX_LIST_ENTRIES) {
        truncated = true;
        return;
      }
      if (IGNORED_DIRS.has(entry.name)) continue;

      const full = path.join(dir, entry.name);
      const relative = path.relative(workspaceRoot, full);

      if (entry.isSymbolicLink()) {
        results.push(`🔗 ${relative}`);
      } else if (entry.isDirectory()) {
        results.push(`📁 ${relative}/`);
        if (recursive) walkDir(full);
      } else {
        results.push(`📄 ${relative}`);
      }
    }
  };

  walkDir(fullPath);
  if (results.length === 0) return "(vazio)";
  return results.join("\n") + (truncated ? `\n[... limitado a ${MAX_LIST_ENTRIES} entradas ...]` : "");
}

// --- Execução de comandos no shell do sistema ---

function resolvePowerShell() {
  const systemRoot = process.env.SystemRoot || process.env.windir;
  const candidates = [];

  if (systemRoot) {
    candidates.push(path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"));
  }
  candidates.push("powershell.exe");

  for (const candidate of candidates) {
    if (!candidate.includes(path.sep) || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "powershell.exe";
}

function resolvePosixShell() {
  const candidates = [process.env.SHELL, "/bin/sh", "/usr/bin/sh"];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // tenta o próximo shell
    }
  }
  return "/bin/sh";
}

function getShellInvocation(command) {
  if (process.platform === "win32") {
    const script = `$ErrorActionPreference = 'Stop'; ${command}; if ($null -ne $LASTEXITCODE) { exit $LASTEXITCODE }`;
    return { file: resolvePowerShell(), args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script] };
  }
  return { file: resolvePosixShell(), args: ["-lc", command] };
}

function formatCommandResult(result) {
  const stdout = String(result.stdout ?? "").trimEnd();
  const stderr = String(result.stderr ?? "").trimEnd();

  const sections = [];
  if (stdout) sections.push(`--- stdout ---\n${clip(stdout)}`);
  if (stderr) sections.push(`--- stderr ---\n${clip(stderr)}`);
  const body = sections.length ? `\n${sections.join("\n")}` : "";

  if (result.error) {
    return `Command failed: ${result.error.message}${body}`;
  }

  const exitCode = result.status ?? (result.signal ? `signal ${result.signal}` : "unknown");
  return `Exit code: ${exitCode}${body}`;
}

function executeCommand(command, timeoutMs = 300000, background = false) {
  const shellCommand = String(command ?? "").trim();
  if (!shellCommand) return "Nenhum comando fornecido";

  const invocation = getShellInvocation(shellCommand);
  if (background) {
    const child = spawn(invocation.file, invocation.args, {
      cwd: workspaceRoot,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", (error) => {
      console.error(`Background command failed to start: ${error.message}`);
    });
    child.unref();
    return `Command started in background (pid ${child.pid ?? "unknown"}; workspace: ${workspaceRoot})`;
  }

  const result = spawnSync(invocation.file, invocation.args, {
    cwd: workspaceRoot,
    encoding: "utf-8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    windowsHide: true,
  });

  return formatCommandResult(result);
}

// --- Busca ---

/**
 * Percorre o workspace sem seguir links simbólicos e ignorando diretórios pesados.
 */
function* walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name) || entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(workspaceRoot, full);
    if (entry.isDirectory()) {
      yield { full, rel, entry, isDir: true };
      yield* walk(full);
    } else {
      yield { full, rel, entry, isDir: false };
    }
  }
}

function buildMatcher(pattern, literal = false) {
  if (typeof pattern !== "string" || pattern.length === 0) {
    throw new Error("Padrão de busca vazio");
  }
  if (pattern.length > MAX_PATTERN_LENGTH) {
    throw new Error(`Padrão muito longo (máximo ${MAX_PATTERN_LENGTH} caracteres)`);
  }
  if (!literal && /\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) {
    throw new Error(
      "Padrão com quantificadores aninhados (risco de ReDoS); simplifique ou use literal=true"
    );
  }
  const source = literal ? pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : pattern;
  try {
    return new RegExp(source, "i");
  } catch (error) {
    throw new Error(`Regex inválida: ${error.message}`);
  }
}

function searchFiles(pattern, type, literal = false, maxResults = DEFAULT_MAX_RESULTS) {
  let regex;
  try {
    regex = buildMatcher(pattern, literal);
  } catch (error) {
    // Risco de ReDoS é um limite de segurança: falha rápido (o MCP converte throw em isError).
    // Outros padrões inválidos retornam string de erro sem derrubar o servidor.
    if (/quantificadores aninhados/.test(error.message)) throw error;
    if (/muito longo/.test(error.message)) {
      return `Invalid search pattern: pattern too long (max ${MAX_PATTERN_LENGTH} characters)`;
    }
    return `Invalid search pattern: ${error.message}`;
  }
  const results = [];
  let truncated = false;

  for (const item of walk(workspaceRoot)) {
    if (item.isDir) continue;

    if (type === "filename") {
      if (regex.test(item.entry.name)) results.push(item.rel);
    } else {
      let stat;
      try {
        stat = fs.statSync(item.full);
      } catch {
        continue;
      }
      if (stat.size > MAX_FILE_BYTES) continue;

      let buffer;
      try {
        buffer = fs.readFileSync(item.full);
      } catch {
        continue;
      }
      if (buffer.subarray(0, 8000).includes(0)) continue; // binário

      const lines = buffer.toString("utf-8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.length > MAX_LINE_LENGTH) continue;
        if (regex.test(line)) {
          results.push(`${item.rel}:${i + 1}: ${line.trim().slice(0, 300)}`);
          if (results.length >= maxResults) break;
        }
      }
    }

    if (results.length >= maxResults) {
      truncated = true;
      break;
    }
  }

  if (results.length === 0) return "No matches found";
  return results.join("\n") + (truncated ? `\n[... limitado a ${maxResults} resultados ...]` : "");
}

function globToRegex(glob) {
  let re = "";
  let inBrace = false;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "{") {
      inBrace = true;
      re += "(?:";
    } else if (c === "}" && inBrace) {
      inBrace = false;
      re += ")";
    } else if (c === "," && inBrace) {
      re += "|";
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${re}$`, "i");
}

function globFiles(pattern, maxResults = DEFAULT_MAX_RESULTS) {
  if (typeof pattern !== "string" || pattern.length === 0) {
    throw new Error("Padrão glob vazio");
  }
  if (pattern.length > MAX_PATTERN_LENGTH) {
    throw new Error(`Padrão muito longo (máximo ${MAX_PATTERN_LENGTH} caracteres)`);
  }
  const regex = globToRegex(pattern.replace(/\\/g, "/"));
  const matchBasename = !pattern.includes("/");
  const results = [];
  let truncated = false;

  for (const item of walk(workspaceRoot)) {
    if (item.isDir) continue;
    const rel = item.rel.split(path.sep).join("/");
    if (regex.test(matchBasename ? item.entry.name : rel)) {
      results.push(item.rel);
      if (results.length >= maxResults) {
        truncated = true;
        break;
      }
    }
  }

  if (results.length === 0) return "No matches found";
  return results.join("\n") + (truncated ? `\n[... limitado a ${maxResults} resultados ...]` : "");
}

// --- Estrutura e git ---

function getProjectStructure() {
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
}

function getGitStatus() {
  const status = runGit(["status", "--porcelain"]);
  const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  return `Branch: ${branch}\nWorkspace: ${workspaceRoot}\n\nChanges:\n${status || "No changes"}`;
}

function gitLog(maxCount = 10) {
  const n = Math.min(Math.max(Math.trunc(Number(maxCount) || 10), 1), 100);
  const log = runGit(["log", "--oneline", `-${n}`, "--graph", "--decorate"]);
  return log || "No commits found";
}

function gitDiff(filePath = null, staged = false, full = false) {
  if (filePath && !isSafeGitPath(filePath)) {
    throw new Error("Path traversal not allowed");
  }
  const args = ["diff"];
  if (staged) args.push("--cached");
  if (filePath) {
    args.push("--", filePath);
  } else if (!full) {
    args.push("--stat");
  }
  return clip(runGit(args)) || "No changes";
}

function gitAdd(filePath, all = false) {
  if (all) {
    runGit(["add", "-A"]);
    return "Added: all changes";
  }
  if (!isSafeGitPath(filePath)) throw new Error("Path traversal not allowed");
  runGit(["add", "--", filePath]);
  return `Added: ${filePath}`;
}

function gitCommit(message) {
  const text = String(message ?? "").trim();
  if (!text) throw new Error("Mensagem de commit vazia");
  return runGit(["commit", "-m", text]);
}

function gitPush(branch) {
  const name = branch || currentBranch();
  if (!isSafeRefName(name)) throw new Error("Nome de branch inválido");
  return runGit(["push", "origin", name]) || `Push de ${name} concluído`;
}

function gitPull(branch) {
  const name = branch || currentBranch();
  if (!isSafeRefName(name)) throw new Error("Nome de branch inválido");
  return runGit(["pull", "origin", name]) || `Pull de ${name} concluído`;
}

function gitBranch(action = "list", branchName = null) {
  let output;
  if (action === "list") {
    output = runGit(["branch", "-a"]);
  } else if (["create", "delete", "checkout"].includes(action) && branchName) {
    if (!isSafeRefName(branchName)) throw new Error("Nome de branch inválido");
    if (action === "create") output = runGit(["branch", branchName]);
    else if (action === "delete") output = runGit(["branch", "-d", branchName]);
    else output = runGit(["checkout", branchName]);
  } else {
    throw new Error("Invalid action or missing branch name");
  }
  return output || "Branch operation completed";
}

function gitStash(action = "list") {
  let output;
  if (action === "list") {
    output = runGit(["stash", "list"]);
  } else if (action === "save") {
    output = runGit(["stash", "push", "-u", "-m", "MCP stash"]);
  } else if (action === "pop") {
    output = runGit(["stash", "pop"]);
  } else {
    throw new Error("Invalid action");
  }
  return output || "Stash operation completed";
}

// --- Registro de tools ---

/**
 * Registra uma tool garantindo que exceções virem respostas de erro (isError)
 * em vez de derrubar a chamada com stack trace.
 */
function registerSafeTool(name, description, shape, handler) {
  server.registerTool(
    name,
    { description, inputSchema: z.object(shape) },
    async (args) => {
      try {
        const result = await handler(args ?? {});
        const text = typeof result === "string" ? result : JSON.stringify(result, null, 2);
        return { content: [{ type: "text", text }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
      }
    }
  );
}

registerSafeTool(
  "set_workspace",
  "Seleciona o projeto do usuário. Todas as operações de arquivo e git passam a operar neste diretório.",
  { projectPath: z.string().describe("Caminho absoluto ou relativo para o projeto do usuário") },
  (args) => `Workspace definido: ${setWorkspace(args.projectPath)}`
);

registerSafeTool(
  "get_workspace",
  "Retorna o workspace atualmente selecionado.",
  {},
  () => `Workspace atual: ${getWorkspace()}`
);

registerSafeTool(
  "read_file",
  "Read the contents of a file. Use offset/limit (linhas) para arquivos grandes.",
  {
    path: z.string().describe("Relative path to the file"),
    offset: z.number().int().min(1).optional().describe("Linha inicial (1-based)"),
    limit: z.number().int().min(1).optional().describe("Número máximo de linhas a ler"),
  },
  (args) => readFile(args.path, args.offset, args.limit)
);

registerSafeTool(
  "write_file",
  "Write or create a file (overwrites if exists)",
  {
    path: z.string().describe("Relative path to the file"),
    content: z.string().describe("File content"),
  },
  (args) => writeFile(args.path, args.content)
);

registerSafeTool(
  "create_file",
  "Create a new file (fails if already exists)",
  {
    path: z.string().describe("Relative path to the file"),
    content: z.string().optional().describe("File content (default empty)"),
  },
  (args) => createFile(args.path, args.content ?? "")
);

registerSafeTool(
  "delete_file",
  "Delete a file or directory (a raiz do workspace e o .git são protegidos)",
  { path: z.string().describe("Relative path to the file or directory") },
  (args) => deleteFile(args.path)
);

registerSafeTool(
  "rename_file",
  "Rename or move a file/directory",
  {
    oldPath: z.string().describe("Current relative path"),
    newPath: z.string().describe("New relative path"),
  },
  (args) => renameFile(args.oldPath, args.newPath)
);

registerSafeTool(
  "replace_in_file",
  "Replace all occurrences of a string in a file",
  {
    path: z.string().describe("Relative path to the file"),
    search: z.string().describe("Text to search for"),
    replace: z.string().describe("Text to replace with"),
  },
  (args) => replaceInFile(args.path, args.search, args.replace)
);

registerSafeTool(
  "edit_file",
  "Edita um arquivo substituindo um trecho exato. Falha se o trecho não existir ou não for único (use replaceAll para trocar todos).",
  {
    path: z.string().describe("Relative path to the file"),
    oldString: z.string().describe("Trecho exato a substituir"),
    newString: z.string().describe("Novo trecho"),
    replaceAll: z.boolean().optional().describe("Substituir todas as ocorrências (default: false)"),
  },
  (args) => editFile(args.path, args.oldString, args.newString, args.replaceAll ?? false)
);

registerSafeTool(
  "list_files",
  "List files in a directory",
  {
    path: z.string().optional().describe("Directory path"),
    recursive: z.boolean().optional().describe("List recursively"),
  },
  (args) => listFiles(args.path || ".", args.recursive || false)
);

registerSafeTool(
  "execute_command",
  "Execute any command in the system shell with the selected workspace as the working directory. stdout e stderr são retornados separadamente. Use background=true for long-running processes; output is not captured in background mode.",
  {
    command: z.string().describe("Complete command to run in the system shell"),
    timeoutMs: z.number().int().min(1000).max(600000).default(300000)
      .describe("Maximum foreground runtime in milliseconds (default 300000)"),
    background: z.boolean().default(false)
      .describe("Start a long-running command in the background and return its process ID; output is not captured"),
  },
  (args) => executeCommand(args.command, args.timeoutMs, args.background)
);

registerSafeTool(
  "search_files",
  "Search for files by name or content. Content search retorna arquivo:linha: texto, ignora binários e arquivos grandes.",
  {
    pattern: z.string().describe("Search pattern (regex, case-insensitive)"),
    type: z.enum(["filename", "content"]).describe("Search type"),
    literal: z.boolean().optional().describe("Tratar o padrão como texto literal, não regex"),
    maxResults: z.number().int().min(1).max(2000).optional()
      .describe(`Máximo de resultados (default ${DEFAULT_MAX_RESULTS})`),
  },
  (args) => searchFiles(args.pattern, args.type, args.literal ?? false, args.maxResults ?? DEFAULT_MAX_RESULTS)
);

registerSafeTool(
  "glob_files",
  "Find files by glob pattern (ex.: src/**/*.ts, *.{js,json}). Padrões sem '/' casam com o nome do arquivo.",
  {
    pattern: z.string().describe("Glob pattern"),
    maxResults: z.number().int().min(1).max(2000).optional()
      .describe(`Máximo de resultados (default ${DEFAULT_MAX_RESULTS})`),
  },
  (args) => globFiles(args.pattern, args.maxResults ?? DEFAULT_MAX_RESULTS)
);

registerSafeTool(
  "get_project_structure",
  "Get project structure",
  {},
  () => getProjectStructure()
);

registerSafeTool("get_git_status", "Get git status", {}, () => getGitStatus());

registerSafeTool(
  "git_log",
  "Show git commit history",
  { maxCount: z.number().optional().describe("Number of commits to show (default: 10)") },
  (args) => gitLog(args.maxCount || 10)
);

registerSafeTool(
  "git_diff",
  "Show git diff. Sem filePath mostra um resumo (--stat); use full=true para o diff completo e staged=true para alterações no stage.",
  {
    filePath: z.string().optional().describe("File path for diff (default: shows all changes)"),
    staged: z.boolean().optional().describe("Mostrar alterações já adicionadas ao stage"),
    full: z.boolean().optional().describe("Sem filePath, mostrar o diff completo em vez do resumo"),
  },
  (args) => gitDiff(args.filePath ?? null, args.staged ?? false, args.full ?? false)
);

registerSafeTool(
  "git_add",
  "Stage a file for commit (all=true adiciona todas as alterações)",
  {
    filePath: z.string().optional().describe("File path to add"),
    all: z.boolean().optional().describe("Adicionar todas as alterações (git add -A)"),
  },
  (args) => {
    if (!args.all && !args.filePath) throw new Error("Informe filePath ou all=true");
    return gitAdd(args.filePath, args.all ?? false);
  }
);

registerSafeTool(
  "git_commit",
  "Create a commit with a message",
  { message: z.string().describe("Commit message") },
  (args) => gitCommit(args.message)
);

registerSafeTool(
  "git_push",
  "Push commits to remote repository",
  { branch: z.string().optional().describe("Branch to push (default: branch atual)") },
  (args) => gitPush(args.branch)
);

registerSafeTool(
  "git_pull",
  "Pull commits from remote repository",
  { branch: z.string().optional().describe("Branch to pull (default: branch atual)") },
  (args) => gitPull(args.branch)
);

registerSafeTool(
  "git_branch",
  "List or manage git branches (list, create, delete, checkout)",
  {
    action: z.enum(["list", "create", "delete", "checkout"]).optional().describe("Action to perform"),
    branchName: z.string().optional().describe("Branch name (required for create, delete, checkout)"),
  },
  (args) => gitBranch(args.action || "list", args.branchName)
);

registerSafeTool(
  "git_stash",
  "Manage git stash",
  { action: z.enum(["list", "save", "pop"]).optional().describe("Action to perform") },
  (args) => gitStash(args.action || "list")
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

if (!process.env.CLAUDE_CODE_FREE_MCP_NO_AUTOSTART) {
  main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}

export const __testHelpers = {
  setWorkspace,
  getWorkspace,
  resolveWithinProject,
  readFile,
  searchFiles,
};
