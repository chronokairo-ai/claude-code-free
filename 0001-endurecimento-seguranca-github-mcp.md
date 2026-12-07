# ADR 0001 — Endurecimento de segurança do github-mcp

## Status

Aceito

## Data

2026-02-27

## Contexto

A revisão de segurança identificou um achado de severidade **baixa**: os scripts npm `pack` e `validate` do `package.json` invocavam `npx -y @anthropic-ai/mcpb` **sem versão fixada**. Com `npx -y`, o npm baixa e executa silenciosamente qualquer pacote que ainda não esteja no cache — e, sem pin de versão, sempre a *latest* publicada no registry. Isso torna o build/empacotamento da extensão `.mcpb` um alvo de supply-chain: um pacote comprometido (ou uma release maliciosa/quebrada) passaria a executar código arbitrário na máquina do desenvolvedor a cada `npm run pack`/`npm run validate`.

O `package-lock.json` não é afetado — `@anthropic-ai/mcpb` não é dependência declarada, é ferramenta efêmera via `npx`.

## Decisão

Pin da versão exata em ambas as invocações: `npx -y @anthropic-ai/mcpb@2.1.2` (versão vigente de `latest` na data da correção) nos scripts `pack` e `validate` do `package.json`. O README não precisa de alteração — documenta apenas `npm run pack`/`npm run validate`, que agora herdam o pin.

## Consequências

- **Positivas**: o código executado no build passa a ser imutável e auditável; uma release nova (legítima ou comprometida) do `@anthropic-ai/mcpb` não entra automaticamente no fluxo de empacotamento; `npx -y` deixa de ser um vetor de execução de código não versionado.
- **Negativas/compensações**: atualizar a ferramenta exige bump deliberado da versão nos dois scripts (e verificação manual da nova release).
- **Validações**: `JSON.parse` do `package.json` (OK); a invocação pinada foi executada de verdade — `npx -y @anthropic-ai/mcpb@2.1.2 validate manifest.json` retornou "Manifest schema validation passes!".

