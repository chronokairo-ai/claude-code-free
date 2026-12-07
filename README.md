# Claude Code Free MCP

Projeto MCP unificado na raiz, reunindo tudo em um único servidor (`server.js`):

* **@chronokairo/claude-code-free-mcp** — servidor MCP com agent coding completo: ler, editar, criar, deletar, renomear arquivos, executar comandos e operações git em qualquer projeto selecionado pelo usuário.
* **@chronokairo/claude-code-free-mcpb** — mesma coisa empacotada como extensão `.mcpb` (usa o mesmo `server.js`).

---

## Como o agent funciona

O servidor expõe ferramentas MCP que o Claude Desktop chama por linguagem natural (via `@chronokairo/claude-code-free-mcp`).

### 1. Selecionar o projeto do usuário (`set_workspace`)

Antes de mexer em qualquer arquivo, defina o workspace do usuário:

```
@chronokairo/claude-code-free-mcp Defina o workspace como "C:\Users\seu-usuario\Documents\GitHub\meu-projeto"
```

Todas as operações de arquivo e git passam a operar dentro deste diretório, protegidas contra path traversal (não sai da pasta selecionada).

### 2. Ferramentas de arquivo

| Ferramenta | O que faz |
|-----------|-----------|
| `set_workspace` | Seleciona o projeto do usuário (caminho da pasta) |
| `get_workspace` | Retorna o workspace atualmente selecionado |
| `read_file` | Lê conteúdo de um arquivo |
| `write_file` | Cria ou sobrescreve um arquivo |
| `create_file` | Cria um novo arquivo (falha se já existir) |
| `delete_file` | Deleta um arquivo ou diretório |
| `rename_file` | Renomeia ou move um arquivo/diretório |
| `replace_in_file` | Substitui todas as ocorrências de um texto em um arquivo |
| `list_files` | Lista pastas e arquivos |
| `search_files` | Busca por nome ou conteúdo |

---

## Extensão .mcpb (opcional)

Você também pode empacotar o servidor como extensão `.mcpb` para instalar via **Settings → Extensions → Install Extension** no Claude Desktop. Roda no Node interno do Claude (não precisa instalar Node no Windows).

```bash
npm install
npm run validate   # valida o manifest.json
npm run pack       # gera claude-code-free.mcpb
```

A extensão usa o mesmo `server.js`, então tem as mesmas ferramentas de agent coding.

---

## SaaS Distribuidora MCP Server

Um Model Context Protocol (MCP) server que permite ao Claude Desktop acessar e programar no seu repositório da SaaS Distribuidora.

## Funcionalidades

- **read_file**: Ler conteúdo de arquivos
- **write_file**: Criar/editar arquivos
- **list_files**: Listar arquivos e diretórios
- **execute_command**: Executar comandos (pnpm, git, etc)
- **get_project_structure**: Informações do projeto
- **get_git_status**: Status do repositório git
- **search_files**: Buscar arquivos por nome ou conteúdo

## Instalação

### 1. Instalar dependências do MCP

```bash
npm install
# ou
pnpm install
```

### 2. Configurar Claude Desktop

Você precisa adicionar este MCP à configuração do Claude Desktop. O arquivo de configuração está em:

**Windows:**
```
%APPDATA%\Claude\claude_desktop_config.json
```

**macOS:**
```
~/Library/Application Support/Claude/claude_desktop_config.json
```

**Linux:**
```
~/.config/Claude/claude_desktop_config.json
```

### 3. Adicionar configuração MCP

Abra o arquivo `claude_desktop_config.json` e adicione:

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

### 4. Reiniciar Claude Desktop

Feche e reabra o Claude Desktop. O MCP estará disponível e você poderá usar os comandos com `@chronokairo/claude-code-free-mcp` ou simplesmente mencionando ferramentas do repositório.

## Uso no Claude Desktop

Depois de configurado, você pode usar comandos como:

```
@chronokairo/claude-code-free-mcp Leia o arquivo packages/gestao-frontend/package.json

@chronokairo/claude-code-free-mcp Liste todos os arquivos TypeScript do projeto

@chronokairo/claude-code-free-mcp Execute "pnpm build" no diretório gestao-frontend

@chronokairo/claude-code-free-mcp Busque todos os arquivos que contêm "usePedidosStore"

@chronokairo/claude-code-free-mcp Qual é a estrutura do projeto?

@chronokairo/claude-code-free-mcp Qual é o status do git?
```

## Desenvolvimento

Para desenvolver o MCP (com hot reload):

```bash
npm run dev
```

## Estrutura do Projeto

```
.
├── server.js          # Servidor MCP principal (@chronokairo/claude-code-free-mcp)
├── package.json       # Dependências
├── manifest.json      # Manifesto da extensão .mcpb (aponta para server.js)
├── claude_desktop_config.json  # Exemplo de configuração do Claude Desktop
├── README.md          # Este arquivo
├── COMMANDS.md        # Comandos disponíveis
├── EXAMPLES.md        # Exemplos de uso
├── STRUCTURE.md       # Estrutura detalhada
├── SETUP.md           # Instruções de instalação
├── setup.ps1          # Setup no PowerShell (Windows)
├── setup.sh           # Setup no Bash (Linux/macOS)
├── 0001-endurecimento-seguranca-github-mcp.md  # ADR de segurança
└── .mcpbignore        # Ignorar ao empacotar .mcpb
```

## Permissões de Segurança

O MCP implementa proteção contra path traversal (`../` etc) para manter o acesso seguro apenas ao repositório.

## Troubleshooting

### MCP não aparece no Claude Desktop

1. Verifique que o Node.js está instalado e acessível no PATH.
2. Verifique o caminho do arquivo no `claude_desktop_config.json`.
3. Verifique os logs do Claude Desktop para erros.
4. Restart completo do Claude Desktop.

### Erro ao executar comandos

Certifique-se de que:
- Você está no diretório correto do repositório.
- Os comandos que está tentando são válidos (pnpm, git, etc).
- As dependências estão instaladas.

## Próximos Passos

Você pode estender o MCP adicionando mais ferramentas:
- Análise de código
- Teste de componentes
- Deploy automatizado
- CI/CD integration

---

Agora o Claude Desktop pode programar no seu repositório! 🚀

