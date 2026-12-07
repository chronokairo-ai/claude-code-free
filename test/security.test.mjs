import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";

process.env.CLAUDE_CODE_FREE_MCP_NO_AUTOSTART = "1";

const { __testHelpers: h } = await import("../server.js");

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "ccf-sec-"));
const ws = path.join(tmpBase, "workspace");
const outside = path.join(tmpBase, "outside");
fs.mkdirSync(ws);
fs.mkdirSync(outside);
fs.writeFileSync(path.join(ws, "ok.txt"), "hello");
fs.writeFileSync(path.join(outside, "secret.txt"), "TOPSECRET");

beforeEach(() => {
  h.setWorkspace(ws);
});

after(() => {
  fs.rmSync(tmpBase, { recursive: true, force: true });
});

test("workspace pode ser definido e recuperado", () => {
  h.setWorkspace(ws);
  assert.equal(h.getWorkspace(), path.resolve(ws));
});

test("path traversal relativo é bloqueado", () => {
  assert.throws(() => h.resolveWithinProject("../outside/secret.txt"), /Path traversal/);
  assert.throws(() => h.resolveWithinProject("..\\outside\\secret.txt"), /Path traversal/);
  assert.throws(() => h.resolveWithinProject("sub/../../../outside/secret.txt"), /Path traversal/);
});

test("caminho absoluto fora do workspace é bloqueado", () => {
  assert.throws(() => h.resolveWithinProject(outside), /Path traversal/);
  assert.throws(() => h.resolveWithinProject(path.join(outside, "secret.txt")), /Path traversal/);
});

test("caminhos legítimos dentro do workspace continuam funcionando", () => {
  assert.equal(h.readFile("ok.txt"), "hello");
  const resolved = h.resolveWithinProject("sub/novo/arquivo.txt");
  assert.ok(resolved.startsWith(path.resolve(ws)));
  assert.equal(h.readFile("./ok.txt"), "hello");
});

test("symlink/junction apontando para fora do workspace é bloqueado", () => {
  const link = path.join(ws, "link-out");
  try {
    fs.symlinkSync(outside, link, "junction");
  } catch {
    // Sem privilégio para criar link — pula sem falhar.
    return;
  }
  assert.throws(
    () => h.readFile(path.join("link-out", "secret.txt")),
    /Path traversal/
  );
  fs.rmSync(link, { force: true });
});

test("searchFiles rejeita regex inválida sem lançar erro", () => {
  const result = h.searchFiles("([a-z", "filename");
  assert.ok(String(result).startsWith("Invalid search pattern"));
});

test("searchFiles limita tamanho do padrão", () => {
  const result = h.searchFiles("a".repeat(300), "filename");
  assert.match(String(result), /too long/i);
});

test("searchFiles funciona com padrão válido", () => {
  const result = h.searchFiles("ok\\.txt", "filename");
  assert.ok(String(result).includes("ok.txt"));
});
