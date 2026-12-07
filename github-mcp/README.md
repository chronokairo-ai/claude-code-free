# claude-mcp-github

Extensão do **Claude Desktop** (`.mcpb`) que dá ao Claude tool calling para ler e editar os projetos em `C:\Users\luann\Documents\GitHub`, **e nada fora dessa pasta**.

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
