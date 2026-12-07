# ADR 0002 — Confinamento de arquivos e workspace padrão correto

**Data:** 07/12/2026 · **Status:** Aceito · **Origem:** auditoria de segurança AppSec (07/12/2026)

## Contexto e problema

A auditoria de segurança identificou três fragilidades nas operações de arquivo do servidor MCP (`server.js`):

1. **Workspace padrão errado:** `REPO_ROOT = path.resolve(__dirname, "..")` apontava o workspace padrão para o diretório **pai** do projeto (contrariando o comentário "raiz deste próprio projeto"). Em instalações `.mcpb`, o workspace padrão vira uma pasta arbitrária do sistema de arquivos, ampliando a superfície de operações de arquivo fora do projeto.
2. **Fuga por symlink:** `resolveWithinProject` validava apenas o caminho lógico (`path.relative`). Um symlink/junction dentro do workspace apontando para fora permitia ler/criar arquivos fora do confinamento (CWE-59/CWE-22).
3. **ReDoS e erro não tratado em busca:** `searchFiles` compilava `new RegExp(pattern)` sem limite de tamanho nem captura de regex inválida; padrões catastróficos (vindos do modelo) podiam travar o processo. A travessia de diretórios também seguia symlinks.

## Decisão

1. `REPO_ROOT = __dirname` — workspace padrão passa a ser o diretório do próprio servidor.
2. `resolveWithinProject` passa a resolver o ancestral existente mais profundo com `fs.realpathSync` e validar o resultado contra o workspace real (com tarefa pendente inexistente tratada como cauda); caminhos que escapam após resolução de links são rejeitados.
3. `listFiles`/`searchFiles` não atravessam symlinks; `searchFiles` limita o padrão a 256 caracteres, rejeita regex inválida com mensagem (sem lançar) e mantém busca case-insensitive.
4. Dependência não utilizada `@modelcontextprotocol/server-filesystem` removida — era a única fonte das 25 vulnerabilidades transitivas reportadas pelo OSV/npm audit (→ **0 vulnerabilidades** após remoção).

## Alternativas consideradas

- **Corrigir apenas o caminho lógico sem realpath:** rejeitada — não cobre symlinks/junctions (Windows).
- **Chroot de verdade / sandbox de SO:** overkill para ferramenta local stdio; complexidade alta.
- **Manter server-filesystem e fazer upgrade breaking (2.x):** rejeitada — o pacote não é importado por `server.js`; remoção é mais segura que upgrade breaking.

## Consequências e riscos

- **Positivo:** confinamento efetivo contra traversal e symlinks; busca robusta a padrões maliciosos; `npm audit` zerado; 8 testes de segurança cobrem os casos (incl. junction no Windows).
- **Risco/observação:** o workspace padrão muda de comportamento (de diretório pai para o próprio diretório do servidor) — clientes que dependiam do comportamento antigo devem chamar `set_workspace` explicitamente.
- **Risco residual:** condições de corrida TOCTOU entre resolução e uso continuam teoricamente possíveis (aceito para ferramenta local single-user).
- A allowlist de comandos (`ALLOWED_COMMANDS`) permanece; há alteração local não commitada do proprietário removendo-a — fora do escopo deste ADR.

## Referências

- Achados da auditoria: `SECURITY_REVIEW.md` (2026-12-07)
- ADR 0001 (pin do mcpb) — precedente de endurecimento
- CWE-22, CWE-59, CWE-1333 (ReDoS)
