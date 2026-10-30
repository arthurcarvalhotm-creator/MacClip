# MacClip — Histórico da Área de Transferência para macOS

> **Pop-up Reduzido Flutuante + Barra de Tarefas do macOS com Inserção Direta no Cursor em 1 Clique (sem necessidade de `Command + número`).**

O **MacClip** é um gerenciador avançado e leve de histórico da área de transferência (*clipboard manager*) para **macOS**, projetado para combinar a praticidade visual do **`Windows + V`** com a velocidade nativa do **Maccy**.

---

## Principais Funcionalidades

- **Inserção Imediata no Cursor com 1 Clique (Textos e Imagens)**:
  - Ao clicar em qualquer item do histórico (seja no pop-up reduzido flutuante, na barra de tarefas ou na área de trabalho), o conteúdo é **inserido automaticamente onde está o cursor ativo**, eliminando a necessidade de digitar `Command + 1..9` ou `Command + V`.
  - Suporta tanto **textos, códigos, URLs e cores** quanto **imagens/screenshots** (com gravação simultânea de formatos `PNG`, `TIFF` e `NSImage` no `NSPasteboard`).
- **Janela Flutuante Não-Ativadora (`FloatingClipPanel` / `NSPanel`)**:
  - A versão standalone nativa para macOS utiliza um painel flutuante com `styleMask: .nonactivatingPanel` e rastreamento contínuo do aplicativo ativo (`NSWorkspace.didActivateApplicationNotification`).
  - Isso garante que clicar em um item dentro do pop-up do MacClip **não roube o foco do cursor** do aplicativo onde você está digitando (Notas, VS Code, Safari, Chrome, Word, WhatsApp, Slack, etc.).
- **Acesso Rápido via Barra de Tarefas (Menu Bar) ou Atalho Global (`Option + V`)**:
  - Fica residente na **barra de menus superior do macOS** (ícone de clipe `📎 MacClip`) e abre diretamente em **Pop-up Reduzido**.
  - Atalho global nativo via Carbon (`Option + V` ou `Cmd + Shift + V`) que abre/fecha o pop-up instantaneamente sobre qualquer tela sem digitar caracteres indesejados no editor.
- **Início Oculto em Segundo Plano (Boot / Login Items)**:
  - Opção configurável diretamente no topo do pop-up (**Minimizado / Na Tela**) ou com botão direito no ícone da barra de menus (**Iniciar Minimizado em Segundo Plano**).
  - Ao iniciar junto com o sistema, ele permanece silencioso na barra de tarefas e só exibe o pop-up quando acionado via atalho `Option + V` ou clique.
- **Modo Pop-up Reduzido por Padrão (Web & Standalone)**:
  - Tanto o aplicativo standalone (`.app`) quanto a interface Next.js iniciam diretamente no **Modo Pop-up Reduzido**, com opção de alternar com 1 clique para o **Workspace Completo** com Inspetor de Imagens, OCR e Transformações de Texto.

---

## Como Executar no macOS

### Opção 1: Aplicativo Standalone Nativo (`.app` — Recomendado, Sem Terminal)

O pacote standalone nativo já é compilado diretamente para macOS e não depende de servidor Node.js rodando em segundo plano:

1. **Para abrir diretamente o aplicativo standalone:**
   ```bash
   open /Users/arthurc/Documents/Projetos/MacClip-darwin-x64/MacClip.app
   ```
   *(Ou abra pelo Finder clicando duas vezes em `MacClip-darwin-x64/MacClip.app` ou `MacClip/build/MacClip.app`).*

2. **Para recompilar e atualizar o pacote `.app` a qualquer momento:**
   ```bash
   cd /Users/arthurc/Documents/Projetos/MacClip
   ./scripts/install-mac.sh
   ```

3. **Permissão de Acessibilidade para Auto-Colar em Outros Apps do Mac:**
   - Na primeira vez que clicar para inserir automaticamente em outro aplicativo do macOS, ative o **MacClip** em:
     **Ajustes do Sistema → Privacidade e Segurança → Acessibilidade** (ou clique no botão **"Ativar Agora"** exibido no topo do próprio pop-up).

---

### Opção 2: Interface Web / Next.js Local (Com Ponte Nativa `/api/macos`)

Se desejar rodar o painel web completo com sincronização automática do clipboard do macOS:

```bash
cd /Users/arthurc/Documents/Projetos/MacClip
npm install
npm run dev
```

Acesse `http://localhost:3000`. A interface abre em **Modo Pop-up Reduzido** sincronizada com o `pbpaste`/`pbcopy` do macOS e permite inserir textos e imagens com **1 clique** diretamente no editor com cursor ativo.

---

## Testes Automatizados

Para validar o motor de busca *fuzzy*, detecção de tipos, métricas de leitura e inserção exata na posição do cursor (`insertTextAtCursor`):

```bash
npx --yes tsx --test lib/clipboard-engine.test.ts
```
