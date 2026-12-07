import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const transport = new StdioClientTransport({ command: "node", args: [path.join(here, "server.js")] });
const client = new Client({ name: "smoke", version: "1.0.0" });
await client.connect(transport);

let failures = 0;
const text = (r) => r.content.map((c) => c.text).join("\n");
const call = async (name, args = {}) => client.callTool({ name, arguments: args });
function check(label, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${cond ? "" : "  -> " + extra}`);
  if (!cond) failures++;
}

const tools = (await client.listTools()).tools;
check("23 tools registradas", tools.length === 23, String(tools.length));

let r = await call("get_workspace");
check("workspace padrão é a raiz do projeto (bug REPO_ROOT)", text(r).includes(here), text(r));

const base = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-smoke-"));
const ws = path.join(base, "ws");
const outside = path.join(base, "outside");
fs.mkdirSync(ws);
fs.mkdirSync(outside);
fs.writeFileSync(path.join(outside, "secret.txt"), "segredo");
await call("set_workspace", { projectPath: ws });

// symlink / junction para fora do workspace
fs.symlinkSync(outside, path.join(ws, "link"), "junction");
r = await call("read_file", { path: "link/secret.txt" });
check("symlink para fora é bloqueado na leitura", r.isError === true, text(r));
r = await call("write_file", { path: "link/novo.txt", content: "x" });
check("symlink para fora é bloqueado na escrita", r.isError === true && !fs.existsSync(path.join(outside, "novo.txt")), text(r));
r = await call("read_file", { path: "../outside/secret.txt" });
check("path traversal textual bloqueado", r.isError === true, text(r));

// arquivos, edit, read com offset
await call("write_file", { path: "a.txt", content: "um\ndois\ntres\ndois\nquatro" });
r = await call("edit_file", { path: "a.txt", oldString: "dois", newString: "2" });
check("edit_file recusa trecho não único", r.isError === true, text(r));
r = await call("edit_file", { path: "a.txt", oldString: "tres", newString: "3" });
check("edit_file edita trecho único", !r.isError && fs.readFileSync(path.join(ws, "a.txt"), "utf-8").includes("\n3\n"), text(r));
r = await call("read_file", { path: "a.txt", offset: 2, limit: 2 });
check("read_file offset/limit", text(r).includes("dois") && text(r).includes("3") && !text(r).includes("quatro"), text(r));
r = await call("replace_in_file", { path: "a.txt", search: "", replace: "x" });
check("replace_in_file com busca vazia não trava", r.isError === true, text(r));

// busca
fs.mkdirSync(path.join(ws, "src"));
await call("write_file", { path: "src/app.ts", content: "const x = 1;\nconst usePedidosStore = 2;\n" });
r = await call("search_files", { pattern: "usePedidosStore", type: "content" });
check("search_files content retorna arquivo:linha", text(r).includes("src") && text(r).includes(":2:"), text(r));
r = await call("search_files", { pattern: "(a+)+$", type: "content" });
check("search_files rejeita regex com risco de ReDoS", r.isError === true, text(r));
r = await call("search_files", { pattern: "x = 1;", type: "content", literal: true });
check("search_files literal", text(r).includes("app.ts"), text(r));
r = await call("glob_files", { pattern: "src/**/*.ts" });
check("glob_files com **", text(r).includes("app.ts"), text(r));
r = await call("glob_files", { pattern: "*.{txt,md}" });
check("glob_files com chaves e basename", text(r).includes("a.txt"), text(r));

// delete protegido
r = await call("delete_file", { path: "." });
check("delete_file protege raiz do workspace", r.isError === true && fs.existsSync(ws), text(r));

// execute_command separa stdout/stderr
fs.writeFileSync(path.join(ws, "emit.cjs"), "console.log('out'); console.error('err'); process.exit(3);");
const nodeBin = process.execPath;
r = await call("execute_command", { command: process.platform === "win32" ? `& '${nodeBin}' emit.cjs` : `'${nodeBin}' emit.cjs` });
check("execute_command separa stdout/stderr e exit code", /Exit code: 3/.test(text(r)) && text(r).includes("--- stdout ---") && text(r).includes("--- stderr ---"), text(r));

// git
r = await call("git_commit", { message: "" });
check("git_commit vazio é recusado", r.isError === true, text(r));

await client.close();
try {
  const link = path.join(ws, "link");
  if (fs.existsSync(link) || fs.lstatSync(link, { throwIfNoEntry: false })) {
    fs.unlinkSync(link);
  }
} catch {
  // junction pode já ter sido removida
}
try {
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
} catch (error) {
  console.error(`Aviso: falha ao limpar diretório temporário: ${error.message}`);
}
console.log(failures === 0 ? "\nTODOS OS TESTES PASSARAM" : `\n${failures} FALHA(S)`);
process.exit(failures === 0 ? 0 : 1);
