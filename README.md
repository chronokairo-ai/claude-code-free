# @chronokairo/claude-code-free-mcp

[![npm version](https://img.shields.io/npm/v/@chronokairo-labs/claude-code-free-mcp?color=blue)](https://www.npmjs.com/package/@chronokairo-labs/claude-code-free-mcp)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-green)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/protocol-MCP-blue)](https://modelcontextprotocol.io/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Servidor MCP de agent coding unificado que permite ao Claude Desktop ler, editar, criar, deletar e renomear arquivos, executar comandos e realizar operações git em **qualquer projeto selecionado pelo usuário**. Funciona como servidor MCP tradicional e como extensão `.mcpb`, ambos usando o mesmo `server.js`.

## 📋 Índice

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Instalação](#instalação)
  - [Servidor MCP tradicional](#servidor-mcp-tradicional)
  - [Extensão `.mcpb`](#extensão-mcpb)
- [Configuração do Claude Desktop](#configuração-do-claude-desktop)
- [Uso](#uso)
- [Ferramentas disponíveis](#ferramentas-disponíveis)
- [Segurança](#segurança)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Desenvolvimento](#desenvolvimento)
- [Troubleshooting](#troubleshooting)
- [Licença](#licença)

## Sobre o projeto

O **@chronokairo/claude-code-free-mcp** é um servidor MCP (Model Context Protocol) projetado para transformar o Claude Desktop em um agente de programação completo. Em vez de ficar limitado a um único repositório, o usuário seleciona qualquer pasta do sistema como workspace e o Claude pode:

- Ler, escrever, criar, deletar e renomear arquivos
- Buscar arquivos por nome ou conteúdo
- Executar comandos (build, test, lint, git, etc.)
- Realizar operações git (status, commit, push, pull, branch, etc.)
- Obter a estrutura do projeto

Dois modos de instalação:

| Modo | Como roda | Requisitos |
|------|-----------|------------|
| **Servidor MCP tradicional** | Processo do sistema via `claude_desktop_config.json` | Node.js no PATH |
| **Extensão `.mcpb`** | Node interno do Claude Desktop | Nenhum (instala via Settings → Extensions) |

Ambos usam o mesmo `server.js`, então expõem exatamente as mesmas ferramentas. **Plataformas suportadas: Windows, macOS e Linux** (PowerShell no Windows; `$SHELL` ou `/bin/sh` nas demais).

## Funcionalidades

### Seleção de workspace
- `set_workspace` — define a pasta do projeto do usuário
- `get_workspace` — retorna o workspace atualmente selecionado

### Operações de arquivo
- `read_file` — lê conteúdo de um arquivo (com `offset`/`limit` de linhas para arquivos grandes)
- `write_file` — cria ou sobrescreve um arquivo
- `create_file` — cria um novo arquivo (falha se já existir)
- `delete_file` — deleta um arquivo ou diretório
- `rename_file` — renomeia ou move um arquivo/diretório
- `edit_file` — edita um trecho exato; falha se o trecho não for único (ou use `replaceAll`)
- `replace_in_file` — substitui todas as ocorrências de um texto
- `list_files` — lista pastas e arquivos
- `search_files` — busca por nome ou conteúdo (conteúdo retorna `arquivo:linha: texto`; aceita `literal` e `maxResults`)
- `glob_files` — busca arquivos por padrão glob (ex.: `src/**/*.ts`)

### Comandos e projeto
- `execute_command` — executa comandos livres no shell do sistema, a partir do workspace selecionado
- `get_project_structure` — retorna a estrutura do projeto
- `get_workspace` — retorna o caminho do workspace

### Git
- `get_git_status` — status do repositório
- `git_commit` — faz commit
- `git_push` — push para remote
- `git_pull` — pull do remote
- `git_branch` — lista, cria, apaga ou troca de branch (`checkout`)
- `git_diff` — diferenças do working tree ou do stage (`staged`, `full`)
- `git_add` — adiciona ao stage (`all` para tudo)
- `git_log` — histórico de commits
- `git_stash` — gerencia stash

## Instalação

### Download do release (Windows, macOS e Linux)

Baixe o `.mcpb` mais recente em [Releases](https://github.com/chronokairo-labs/claude-code-free/releases) e instale em **Settings → Extensions → Install Extension**. O mesmo arquivo funciona em Windows, macOS e Linux, pois empacota o servidor e suas dependências JavaScript e usa o Node interno do Claude Desktop.

### Servidor MCP tradicional

1. Instale as dependências:
   ```bash
   npm install
   ```

2. Valide o manifesto:
   ```bash
   npm run validate
   ```

3. Configure o Claude Desktop (veja [Configuração](#configuração-do-claude-desktop)).

### Extensão `.mcpb`

1. Empacote a extensão:
   ```bash
   npm run pack
   ```

2. No Claude Desktop, vá em **Settings → Extensions → Install Extension** e selecione o arquivo `claude-code-free.mcpb` gerado.

A extensão roda no Node interno do Claude Desktop, não sendo necessário instalar Node no sistema.

## Configuração do Claude Desktop

O arquivo de configuração fica em:

- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Linux:** `~/.config/Claude/claude_desktop_config.json`

Adicione o servidor:

```json
{
  "mcpServers": {
    "@chronokairo/claude-code-free-mcp": {
      "command": "node",
      "args": ["<CAMINHO_ABSOLUTO_PARA_ESTE_REPO>/server.js"],
      "disabled": false
    }
  }
}
```

Feche e reabra o Claude Desktop após salvar.

## Uso

Após configurado, use no Claude Desktop mencionando o servidor:

```
@chronokairo/claude-code-free-mcp Defina o workspace como "C:\Users\seu-usuario\Documents\GitHub\meu-projeto"
```

Em seguida, opere em qualquer arquivo do projeto:

```
@chronokairo/claude-code-free-mcp Leia o arquivo src/index.ts

@chronokairo/claude-code-free-mcp Liste todos os arquivos TypeScript

@chronokairo/claude-code-free-mcp Crie um arquivo chamado teste.txt com conteúdo "olá mundo"

@chronokairo/claude-code-free-mcp Substitua "olá" por "bem-vindo" em arquivo.txt

@chronokairo/claude-code-free-mcp Execute "npm test" no diretório atual

@chronokairo/claude-code-free-mcp Qual é o status do git?

@chronokairo/claude-code-free-mcp Busque todos os arquivos que contenham "usePedidosStore"
```

## Ferramentas disponíveis

| Ferramenta | Descrição |
|-----------|-----------|
| `set_workspace` | Seleciona o projeto do usuário (caminho da pasta) |
| `get_workspace` | Retorna o workspace atualmente selecionado |
| `read_file` | Lê um arquivo (aceita `offset`/`limit` de linhas) |
| `write_file` | Cria ou sobrescreve um arquivo |
| `create_file` | Cria um novo arquivo (falha se já existir) |
| `delete_file` | Deleta um arquivo ou diretório |
| `rename_file` | Renomeia ou move um arquivo/diretório |
| `edit_file` | Edita um trecho exato (falha se não for único) |
| `replace_in_file` | Substitui todas as ocorrências de um texto em um arquivo |
| `list_files` | Lista pastas e arquivos |
| `search_files` | Busca por nome ou conteúdo (retorna arquivo:linha) |
| `glob_files` | Busca arquivos por padrão glob |
| `execute_command` | Executa qualquer comando no shell do sistema |
| `get_project_structure` | Retorna a estrutura do projeto |
| `get_git_status` | Status do repositório git |
| `git_commit` | Faz commit das alterações |
| `git_push` | Push para o remote |
| `git_pull` | Pull do remote |
| `git_branch` | Lista, cria, apaga ou troca de branch |
| `git_diff` | Diferenças do working tree ou do stage |
| `git_add` | Adiciona arquivos ao stage |
| `git_log` | Histórico de commits |
| `git_stash` | Gerencia git stash |

## Segurança

- **Path traversal e symlinks:** todas as operações de arquivo resolvem caminhos dentro do `workspaceRoot` selecionado. Caminhos com `..` ou absolutos são rejeitados, e links simbólicos (ou junctions) que apontam para fora do workspace também são bloqueados via `realpath`.
- **Proteções de remoção:** `delete_file` recusa apagar a raiz do workspace e o diretório `.git`.
- **Busca limitada:** `search_files` ignora binários, arquivos grandes e linhas muito longas, limita resultados e rejeita regex com quantificadores aninhados (risco de ReDoS). Use `literal: true` para texto puro.
- **Erros estruturados:** falhas nas ferramentas retornam `isError` com a mensagem real, em vez de exceções cruas.
- **Execução de comandos:** `execute_command` usa PowerShell no Windows e o shell do sistema em outras plataformas. O diretório de trabalho é o workspace selecionado; comandos podem acessar qualquer caminho permitido ao usuário. Comandos longos podem usar `background: true` (retorna o PID, sem capturar saída) ou aumentar `timeoutMs` (padrão de 5 minutos, máximo de 10 minutos).
- **Git sem interpolação:** operações git usam arrays de argumentos, sem concatenação de strings, evitando injeção de shell.

## Estrutura do projeto

```
.
├── server.js                    # Servidor MCP principal (único ponto de entrada)
├── package.json                 # Dependências e scripts npm
├── manifest.json                # Manifesto da extensão .mcpb (aponta para server.js)
├── claude_desktop_config.json   # Exemplo de configuração do Claude Desktop
├── README.md                    # Este arquivo
├── COMMANDS.md                  # Referência rápida de todas as ferramentas
├── EXAMPLES.md                  # Exemplos práticos de uso
├── STRUCTURE.md                 # Estrutura detalhada do servidor
├── SETUP.md                     # Guia passo a passo de instalação
├── setup.ps1                    # Script de setup (PowerShell / Windows)
├── setup.sh                     # Script de setup (Bash / Linux/macOS)
├── 0001-endurecimento-seguranca-github-mcp.md  # ADR de segurança
├── .github/workflows/release.yml               # CI (Windows + Linux) e release do .mcpb
├── .smoke-test.mjs                             # Testes de fumaça do servidor
└── .mcpbignore                  # Arquivos ignorados ao empacotar .mcpb
```

## Desenvolvimento

```bash
# Instalar dependências
npm install

# Servidor com hot reload
npm run dev

# Validar manifesto .mcpb
npm run validate

# Rodar os testes de fumaça
npm test

# Checar sintaxe, validar o manifesto e gerar o pacote de uma vez
npm run build

# Gerar pacote .mcpb
npm run pack

# Iniciar servidor
npm start
```

## Troubleshooting

| Problema | Solução |
|----------|---------|
| MCP não aparece no Claude Desktop | Verifique que o Node.js está no PATH e o caminho em `claude_desktop_config.json` está correto. Reinicie o Claude Desktop. |
| Servidor desconecta após initialize | Verifique se você está usando a versão mais recente do `server.js` (1.1.0 ou superior). Repackeie o `.mcpb` com `npm run pack`. |
| Erro de path traversal | Não use `../` ou caminhos absolutos nas operações de arquivo. Use caminhos relativos ao workspace. |
| Comando excedeu o tempo limite | Aumente `timeoutMs` ou use `background: true` para um processo de longa duração. |

## Licença

MIT — @chronokairo-labs

Veja o arquivo [LICENSE](LICENSE) para o texto completo.

---

Feito com ❤️ pela Chronokairo Labs

