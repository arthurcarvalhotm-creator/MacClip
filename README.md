# MacClip — Gerenciador de Área de Transferência para macOS

> **Pop-up Reduzido Flutuante + Barra de Menus do macOS com Inserção Direta no Cursor em 1 Clique (sem necessidade de `Command + número`).**

O **MacClip** é um gerenciador avançado, leve e nativo de histórico da área de transferência (*clipboard manager*) para **macOS**, projetado para combinar a praticidade visual do **`Windows + V`** com a velocidade e discrição nativa do **Maccy**.

---

## ⚡ Principais Funcionalidades

- **Inserção Imediata no Cursor com 1 Clique (Textos e Imagens)**:
  - Ao clicar em qualquer item do histórico no pop-up, o conteúdo é **inserido instantaneamente na posição ativa do cursor**, dispensando atalhos adicionais como `Command + 1..9` ou `Command + V`.
  - Suporte completo a **textos formatados, blocos de código, URLs, cores hexadecimais** e **imagens/screenshots** (com gravação simultânea de formatos `PNG`, `TIFF` e `NSImage` no `NSPasteboard`).

- **Fechamento Automático ao Clicar Fora ou Tecla `Esc`**:
  - Se você abrir o pop-up e decidir não colar nada, basta **clicar em qualquer outro lugar fora do pop-up** (em outra janela de aplicativo, na mesa/desktop, no dock ou no navegador) ou pressionar **`Esc`**: o pop-up se fecha imediatamente, sem necessidade de acionar o atalho novamente.

- **Modos Flexíveis: Auto-Fechar vs. Modo Fixo (Persistente)**:
  - **Auto-Fechar (Padrão)**: O pop-up fecha automaticamente assim que você clica em um item para inseri-lo no cursor ou quando clica fora dele.
  - **Modo Fixo**: Mantém o pop-up fixo e visível na tela enquanto você cola vários itens consecutivamente ou consulta anotações.
  - Alternável com 1 clique no botão **Auto-Fechar / Fixo** no topo da janela ou pelo menu do botão direito no ícone da barra de menus. A preferência é salva automaticamente no sistema (`UserDefaults`).

- **Janela Flutuante Não-Ativadora (`FloatingClipPanel` / `NSPanel`)**:
  - Desenvolvida em Swift nativo com `styleMask: .nonactivatingPanel` e rastreamento em tempo real da aplicação em primeiro plano (`NSWorkspace.didActivateApplicationNotification`).
  - O pop-up nunca rouba o foco nem desativa o cursor do aplicativo onde você está digitando (VS Code, Notas, Safari, Chrome, Slack, Word, Terminal, WhatsApp, etc.).

- **Acesso Rápido via Barra de Menus (Menu Bar) e Atalhos Globais**:
  - Residente permanente na barra de menus superior do macOS (ícone `📎 MacClip` com contador de recortes).
  - Atalhos globais nativos via Carbon:
    - **`Option + V` (`⌥V`)**: Alterna a exibição do pop-up sobre qualquer aplicativo ou espaço.
    - **`Command + Shift + V` (`⌘⇧V`)**: Atalho secundário alternativo.

- **Inicialização Oculta em Segundo Plano (Boot / Login Items)**:
  - Opção configurável diretamente no topo do pop-up (**Minimizado / Na Tela**) e no menu de contexto.
  - No modo **Minimizado (Padrão)**, o MacClip inicia silenciosamente em segundo plano junto com o macOS, ficando disponível na barra de menus e pronto para ser ativado via atalho `⌥V` sem abrir janelas indesejadas na inicialização.

---

## 🚀 Instalação e Execução no macOS

### 1. Clonar o Repositório

```bash
git clone https://github.com/arthurcarvalhotm-creator/MacClip.git
cd MacClip
```

### 2. Compilar e Instalar (1 Comando)

Execute o instalador nativo. Ele compilará o código Swift otimizado, assinará o binário (`codesign`) e instalará o aplicativo diretamente na pasta padrão de aplicativos do macOS:

```bash
./scripts/install-mac.sh
```

*(O script instala o aplicativo em `/Applications/MacClip.app` e cria uma cópia local em `build/MacClip.app`).*

### 3. Abrir o MacClip

```bash
open /Applications/MacClip.app
```

*(Ou abra pelo **Spotlight** pressionando `Cmd + Barra de Espaço` e digitando **MacClip**, ou pelo Finder na pasta **Aplicativos**).*

---

## ⚙️ Início Automático com o Mac (Boot / Segundo Plano)

Para que o MacClip esteja sempre pronto na barra de menus ao ligar o computador:

1. Abra os **Ajustes do Sistema** do macOS.
2. Acesse **Geral → Itens de Início e Extensões**.
3. Na seção **Abrir no Início de Sessão**, clique no botão `+` e selecione `/Applications/MacClip.app`.
4. No pop-up do MacClip, verifique se o botão no topo está marcado como **Minimizado** (destaque roxo).
5. Pronto: o MacClip iniciará silencioso na barra de menus superior ao ligar o Mac, sem abrir o pop-up na tela até que você pressione `⌥V`.

---

## 🔒 Permissão de Acessibilidade (Auto-Colar no Cursor)

Para que o MacClip consiga colar diretamente na posição do cursor em outras aplicações sem roubar o foco, o macOS requer permissão de **Acessibilidade**:

1. Ao abrir o aplicativo pela primeira vez, será solicitado acesso de acessibilidade.
2. Acesse: **Ajustes do Sistema → Privacidade e Segurança → Acessibilidade**.
3. Ative a chave ao lado de **MacClip**.
4. No pop-up do MacClip, clique no botão verde **"Já Liberei ✓"** (a permissão é validada e não será solicitada novamente).

---

## ⌨️ Atalhos e Dicas de Uso

| Ação | Como Acionar |
| :--- | :--- |
| **Abrir / Fechar Pop-up** | Pressione `Option + V` (`⌥V`), `Cmd + Shift + V` (`⌘⇧V`) ou clique no ícone da barra de menus |
| **Fechar Pop-up** | Pressione `Esc` ou clique em qualquer lugar fora da janela (mesa/desktop, outro app) |
| **Inserir no Cursor** | Dê **1 clique** sobre qualquer item do histórico (texto ou imagem) |
| **Fixar Item no Topo** | Passe o mouse sobre o item e clique no ícone de pino 📌 |
| **Remover Item** | Passe o mouse sobre o item e clique no ícone de lixeira 🗑️ |
| **Alternar Auto-Fechar / Fixo** | Clique no botão **Auto-Fechar / Fixo** no canto superior direito |
| **Alternar Minimizado / Na Tela** | Clique no botão **Minimizado / Na Tela** no cabeçalho |
| **Menu de Configurações** | Clique com o **botão direito** no ícone de clipe na barra superior |

---

## 🌐 Opção Alternativa: Interface Web / Next.js Local (Opcional)

Se desejar executar a versão com interface web Next.js e sincronização local via `/api/macos`:

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). A interface abre no **Modo Pop-up Reduzido** sincronizada com a área de transferência do sistema operacional.

---

## 🧪 Testes Automatizados

Para executar os testes automatizados do motor de busca difusa (*fuzzy search*), detecção de conteúdo e cálculo de posição de cursor:

```bash
npm test
```
*(Executa a suíte de testes unitários nativa com `node:test` validando todas as regras do motor do MacClip).*
