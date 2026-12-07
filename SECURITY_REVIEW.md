# SECURITY_REVIEW.md — Log de auditoria de segurança

## Auditoria 2026-12-07 (diária)

- **Repositório/branch analisados:** `chronokairo-labs/claude-code-free`, `main` (HEAD c1df190)
- **Escopo:** código-fonte integral de `server.js`, manifest/package, lockfile, histórico git (segredos), workflows (não existem), configuração do repositório (API)
- **Ferramentas:** análise manual linha a linha, OSV (api.osv.dev querybatch) sobre `package-lock.json`, `npm audit`, `gh api` (branch protection, secret scanning, dependabot), busca de segredos no histórico
- **Alertas GitHub:** Dependabot 0 abertos; secret scanning **desabilitado** (404); code scanning indisponível (escopo); branch protection: nenhuma em `main`

### Achados

| # | Severidade | Arquivo | Linhas | Vulnerabilidade | Confiança |
|---|---|---|---|---|---|
| 1 | 🟡 MÉDIO | `server.js` | ~12 | Workspace padrão = diretório **pai** do projeto (contraria intent; amplia superfície em installs .mcpb) | Alta |
| 2 | 🟡 MÉDIO | `server.js` | ~47 | Fuga de confinamento via symlink/junction em `resolveWithinProject` (CWE-59/22) | Alta |
| 3 | 🟡 MÉDIO | `server.js` | ~264 | ReDoS/erro não tratado em `searchFiles` (`new RegExp` sem guardas; travessia segue symlinks) | Alta |
| 4 | 🟡 MÉDIO | `package-lock.json` | — | 25 vulnerabilidades em 10 deps transitivas de `@modelcontextprotocol/server-filesystem` (pacote **não utilizado**) | Alta |
| 5 | ⚪ BAIXO | WIP local não commitado | — | Alteração em andamento remove allowlist `ALLOWED_COMMANDS` (execução arbitrávia de shell) — **registrar decisão do proprietário** | Alta |

- **Segredos:** nenhum segredo encontrado em arquivos ou no histórico git.
- **Limitações:** code scanning indisponível (escopo de token); secret scanning desabilitado no repositório.

### Correções executadas (branch `security/hardening-workspace-containment`)

1. Workspace padrão = `__dirname` (achado #1) — comportamento: default agora é o próprio diretório do servidor.
2. Confinamento por `realpathSync` em `resolveWithinProject`; `listFiles`/`searchFiles` não atravessam symlinks (achado #2, parte de #3).
3. `searchFiles` com limite de 256 chars + regex inválida tratada (achado #3).
4. Remoção de `@modelcontextprotocol/server-filesystem` → `npm audit` de 25 vulnerabilidades para **0** (achado #4).
5. ADR 0002 criado; `test/security.test.mjs` (8 testes) + script `npm test`.

### Testes e resultados

- `node --test test/`: **8/8 aprovados** (traversal relativo/absoluto, symlink-junction no Windows, regex inválida, limite de padrão, caminhos legítimos preservados).
- Smoke test: `node server.js` inicia com workspace = diretório do próprio projeto.
- `npm audit`: **0 vulnerabilidades**.

### Estado

- PR aberto para revisão do proprietário (há WIP local interagindo com `server.js` — merge deliberadamente não automático).
- Achado #5: decisão pendente do proprietário (manter/remover allowlist é decisão de produto).
