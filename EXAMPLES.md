# Exemplos de Uso do MCP no Claude Desktop

## Após configurar o MCP, você pode usar assim:

### 1. **Listar arquivos do projeto**

```
@chronokairo/claude-code-free-mcp Liste todos os arquivos do projeto
```

### 2. **Ler um arquivo específico**

```
@chronokairo/claude-code-free-mcp Leia o arquivo packages/gestao-frontend/src/App.tsx
```

### 3. **Buscar código específico**

```
@chronokairo/claude-code-free-mcp Busque todos os arquivos que contêm "usePedidosStore"
```

### 4. **Ver estrutura do projeto**

```
@chronokairo/claude-code-free-mcp Qual é a estrutura do projeto?
```

### 5. **Ver status do Git**

```
@chronokairo/claude-code-free-mcp Qual é o status do git?
```

### 6. **Executar comandos**

```
@chronokairo/claude-code-free-mcp Execute "npm install" no workspace selecionado

@chronokairo/claude-code-free-mcp Execute "Remove-Item -Recurse -Force node_modules; npm install" no PowerShell

@chronokairo/claude-code-free-mcp Inicie "npm run dev" em segundo plano com background=true
```

### 7. **Criar novo arquivo**

```
@chronokairo/claude-code-free-mcp Crie um arquivo em "packages/gestao-frontend/src/utils/test.ts" com conteúdo:
export function test() {
  console.log("Hello World")
}
```

### 8. **Editar arquivo existente**

```
@chronokairo/claude-code-free-mcp Edite o arquivo "packages/gestao-frontend/package.json" e mude a versão para "2.0.0"
```

### 9. **Buscar por padrão**

```
@chronokairo/claude-code-free-mcp Busque todos os arquivos .tsx no projeto

@chronokairo/claude-code-free-mcp Busque por "TODO" em todos os arquivos do projeto
```

### 10. **Programação assistida**

```
@chronokairo/claude-code-free-mcp 
1. Leia o arquivo ListaPedidos.tsx
2. Encontre todos os componentes que usam usePedidosStore
3. Sugira melhorias de performance
```

## Dicas Importantes

- ✅ O @ permite autocompletar nomes de ferramentas
- ✅ Você pode usar notação de caminho relativa (packages/...)
- ✅ Comandos são executados no diretório raiz do repositório
- ✅ O MCP protege contra path traversal (você não pode acessar fora do repo)
- ✅ Use linguagem natural, o MCP entende contexto

## Exemplos Práticos Completos

### Criar componente novo

```
@chronokairo/claude-code-free-mcp 
Crie um novo componente React em "packages/gestao-frontend/src/components/Dashboard.tsx" que:
1. Importe React
2. Importe MainLayout
3. Exporte um componente funcional chamado Dashboard
4. Mostre um título "Dashboard" e um parágrafo "Bem-vindo"
```

### Refatorar código

```
@chronokairo/claude-code-free-mcp
1. Leia o arquivo "packages/gestao-frontend/src/store/pedidosStore.ts"
2. Analise o código
3. Sugira refatorações para melhorar legibilidade
4. Mostre o código refatorado
```

### Debug de erro

```
@chronokairo/claude-code-free-mcp
1. Execute "pnpm build" no diretório "packages/gestao-frontend"
2. Se houver erro, mostre-me qual é
3. Ajude a corrigir o código
```

### Setup de novo pacote

```
@chronokairo/claude-code-free-mcp
1. Liste os arquivos em "packages"
2. Crie uma estrutura para um novo pacote "utils" com:
   - package.json
   - src/index.ts
   - tsconfig.json
```

---

**Dica:** Quanto mais detalhado você for nas instruções, melhores serão os resultados! 🚀

