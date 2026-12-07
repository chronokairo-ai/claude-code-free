# Kairos + Commerce MCP

Projeto MCP unificado na raiz, reunindo:

* **claude-mcp-github** — extensão `.mcpb` do Claude Desktop para ler e editar projetos (do kairos-ai-suite).
* **claude-code-free-mcp** — servidor MCP que permite ao Claude Desktop acessar e programar no repositório da SaaS Distribuidora (do commerce-suite).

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

## claude-mcp-github (extensão .mcpb)

Extensão do **Claude Desktop** (`.mcpb`) que dá ao Claude tool calling para ler e editar os projetos em `C:\Users\luann\Documents\GitHub`, e nada fora dessa pasta.

Empacota o servidor oficial [`@modelcontextprotocol/server-filesystem`](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem) e roda no **Node interno do Claude Desktop**: não precisa instalar Node no Windows nem usar o WSL.

> Por que extensão e não `mcpServers` no `claude_desktop_config.json`? O Claude Desktop só usa o Node interno para extensões instaladas. Servidores declarados no JSON são executados como processo do sistema e exigem `node` no PATH do Windows.

## Instalação

1. Baixe `github-projetos.mcpb` na [última release](https://github.com/lu4nn3ry/claude-mcp-github/releases/latest).
2. Dê dois cliques no arquivo, ou no Claude Desktop vá em **Settings → Extensions → Advanced settings → Install Extension…** e escolha o `.mcpb`.
3. Confirme a pasta em **Pastas permitidas** (padrão: `Documents\GitHub`) e ative a extensão.

O servidor `GitHub Projetos` aparece no ícone de ferramentas da caixa de mensagem.

## Ferramentas

`read_text_file`, `read_media_file`, `read_multiple_files`, `write_file`, `edit_file`, `create_directory`, `list_directory`, `list_directory_with_sizes`, `directory_tree`, `move_file`, `search_files`, `get_file_info`, `list_allowed_directories`.

Só arquivos: não executa comandos, git nem build.

## Uso

Peça pelo nome do projeto, por exemplo: *"edite o `finance-pro`"*.

## Gerar o pacote

```bash
npm install
npm run validate
npm run pack   # gera github-projetos.mcpb
```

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
      "args": ["C:\\Users\\Jordan\\Documents\\GitHub\\saas_distribuidora\\mcp\\server.js"],
      "disabled": false
    }
  }
}
```

**Para macOS/Linux, ajuste o caminho:**
```json
{
  "mcpServers": {
    "@chronokairo/claude-code-free-mcp": {
      "command": "node",
      "args": ["/path/to/saas_distribuidora/mcp/server.js"],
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
├── manifest.json      # Manifesto da extensão .mcpb (github-mcp)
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

