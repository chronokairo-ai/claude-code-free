# 📋 Referência Rápida de Comandos MCP

## Como usar

No Claude Desktop, comece suas mensagens com `@chronokairo/claude-code-free-mcp` para acessar as ferramentas do repositório.

## ⚙️ Ferramentas Disponíveis

| Ferramenta | Descrição | Exemplo |
|-----------|-----------|---------|
| `set_workspace` | Seleciona o projeto do usuário | "Defina o workspace como C:\Users\João\Documents\GitHub\meu-projeto" |
| `get_workspace` | Retorna o workspace atual | "Qual é o workspace selecionado?" |
| `read_file` | Lê um arquivo (aceita `offset`/`limit` de linhas) | "Leia packages/gestao-frontend/package.json" |
| `write_file` | Cria ou sobrescreve um arquivo | "Crie um arquivo em src/test.ts com conteúdo..." |
| `create_file` | Cria um novo arquivo (falha se existir) | "Crie o arquivo src/utils/helpers.ts" |
| `delete_file` | Deleta um arquivo ou diretório | "Delete o arquivo temp/teste.txt" |
| `rename_file` | Renomeia ou move um arquivo/diretório | "Renomeie old.ts para new.ts" |
| `edit_file` | Edita um trecho único de um arquivo (falha se houver mais de uma ocorrência) | "Troque 'foo' por 'bar' na função init de src/index.ts" |
| `replace_in_file` | Substitui texto em um arquivo | "Substitua 'foo' por 'bar' em src/index.ts" |
| `list_files` | Lista arquivos de um diretório | "Liste arquivos em packages/" |
| `execute_command` | Executa um comando livre no shell, a partir do workspace | "Execute npm install" |
| `get_project_structure` | Mostra estrutura do projeto | "Qual é a estrutura do projeto?" |
| `get_git_status` | Mostra status do git | "Qual é o status do git?" |
| `glob_files` | Busca arquivos por padrão glob | "Encontre src/**/*.tsx" |
| `search_files` | Busca em nomes ou conteúdo (retorna arquivo:linha) | "Busque 'usePedidosStore' em todos os arquivos" |
| Todas as tools git | status, log, diff, add, commit, push, pull, branch, stash | "Faça commit e push das mudanças" |

## Como usar

1. Configure o `claude_desktop_config.json` apontando para o `server.js` deste repositório
2. No Claude Desktop, comece suas mensagens com `@chronokairo/claude-code-free-mcp`
3. Primeiro defina o workspace: `@chronokairo/claude-code-free-mcp Defina o workspace como CAMINHO_DO_SEU_PROJETO`
4. Depois use qualquer ferramenta acima

---

## 🎯 Comandos Rápidos

### Exploração do Projeto

```
@chronokairo/claude-code-free-mcp Qual é a estrutura do projeto?
@chronokairo/claude-code-free-mcp Liste todos os arquivos TypeScript
@chronokairo/claude-code-free-mcp Qual é o status do git?
```

### Leitura de Código

```
@chronokairo/claude-code-free-mcp Leia o arquivo App.tsx
@chronokairo/claude-code-free-mcp Mostre o conteúdo de packages/gestao/package.json
@chronokairo/claude-code-free-mcp Busque todas as importações de "usePedidosStore"
```

### Escrita e Criação

```
@chronokairo/claude-code-free-mcp Crie um arquivo em src/utils/helpers.ts com:
export function helper() { ... }

@chronokairo/claude-code-free-mcp Edite o arquivo package.json e mude a versão para 2.0.0
```

### Execução de Comandos

`execute_command` aceita comandos completos do shell. No Windows usa PowerShell; no Linux e no macOS usa o `$SHELL` (ou `/bin/sh`). O comando inicia no workspace selecionado. `timeoutMs` controla o limite em primeiro plano (padrão 300000, máximo 600000); use `background: true` para processos longos (retorna o PID, sem capturar saída).

```
@chronokairo/claude-code-free-mcp Execute npm install
@chronokairo/claude-code-free-mcp Execute Remove-Item -Recurse -Force node_modules; npm install
@chronokairo/claude-code-free-mcp Execute npm run dev em segundo plano (background: true)
```

### Busca Avançada

```
@chronokairo/claude-code-free-mcp Encontre todos os arquivos .tsx
@chronokairo/claude-code-free-mcp Busque por "TODO" em todo o código
@chronokairo/claude-code-free-mcp Liste todos os arquivos que contêm "fetch"
```

---

## 💻 Syntaxe de Caminhos

Todos os caminhos são **relativos ao raiz do repositório**:

✅ Correto:
```
packages/gestao-frontend/src/App.tsx
mcp/server.js
packages/gestao/package.json
```

❌ Errado:
```
C:\Users\Jordan\Documents\...  (não use caminhos absolutos)
../../../somewhere             (não use path traversal)
```

---

## 🔧 Dicas Profissionais

### 1. Usar múltiplas ações em uma mensagem

```
@chronokairo/claude-code-free-mcp
1. Leia o arquivo ListaPedidos.tsx
2. Analise o código
3. Sugira 3 melhorias de performance
4. Mostre como implementar cada uma
```

### 2. Ser específico com contexto

```
❌ Ruim:
@chronokairo/claude-code-free-mcp Corrija o erro

✅ Bom:
@chronokairo/claude-code-free-mcp Execute pnpm build e mostre-me o erro. 
Depois analise o arquivo que tem o erro e sugira correção.
```

### 3. Iterar sobre resultados

```
@chronokairo/claude-code-free-mcp Qual é o tamanho do bundle de produção?

[Claude mostra o resultado]

@chronokairo/claude-code-free-mcp Como posso reduzir esse tamanho?

[Claude sugere melhorias]
```

---

## 🚀 Workflows Comuns

### Criar novo componente

```
@chronokairo/claude-code-free-mcp Crie um novo componente React em 
packages/gestao-frontend/src/components/NewComponent.tsx que:
- Importe React e hooks necessários
- Exporte um componente funcional
- Tenha uma estrutura básica com MainLayout
```

### Refatorar código

```
@chronokairo/claude-code-free-mcp 
1. Leia o arquivo src/pages/CriarPedido.tsx
2. Identifique funções que podem ser extraídas
3. Refatore o código separando lógica em custom hooks
4. Mostre-me o código refatorado
```

### Debug de erro de compilação

```
@chronokairo/claude-code-free-mcp Execute pnpm build em gestao-frontend.
Se houver erro, mostre-me qual arquivo tem o problema.
```

### Atualizar dependências

```
@chronokairo/claude-code-free-mcp
Leia o package.json de gestao-frontend.
Quais pacotes estão desatualizados?
Como atualizá-los com segurança?
```

---

## 📊 Exemplos por Caso de Uso

### Development
```
@chronokairo/claude-code-free-mcp Execute pnpm dev no diretório gestao-frontend
```

### Testing
```
@chronokairo/claude-code-free-mcp Execute pnpm test no projeto
```

### Build
```
@chronokairo/claude-code-free-mcp Execute pnpm build em gestao-frontend e mostre o resultado
```

### Git Workflow
```
@chronokairo/claude-code-free-mcp Qual é o status atual do repositório?
```

---

## ⚡ Atalhos Úteis

| Necessidade | Comando |
|-----------|---------|
| Descobrir arquivos | `Busque por [padrão] em todos os arquivos` |
| Entender estrutura | `Qual é a estrutura do projeto?` |
| Ver histórico git | `Execute git log --oneline -10` |
| Listar dependências | `Execute pnpm list` |
| Ver status | `Qual é o status do git?` |

---

## 🎓 Aprenda Mais

- Leia [`SETUP.md`](SETUP.md) para configuração
- Leia [`EXAMPLES.md`](EXAMPLES.md) para exemplos práticos completos
- Leia [`README.md`](README.md) para documentação técnica

---

**Dica:** Use linguagem natural! O Claude entende contexto e português completo! 🗣️

