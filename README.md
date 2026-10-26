# MacClip — Histórico da Área de Transferência para macOS

> **A praticidade do `Windows + V` do Windows combinada à velocidade nativa do Maccy no macOS.**

O **MacClip** é um gerenciador avançado de histórico da área de transferência (*clipboard manager*) projetado para usuários de **macOS** que sentem falta da experiência visual, rápida e intuitiva do atalho **`Windows + V`** do Windows — adicionando recursos avançados inspirados no **Maccy**, como busca *fuzzy* instantânea, inspeção de imagens com extração de paleta de cores, reconhecimento de texto (OCR) e transformações rápidas para desenvolvedores e designers.

---

## Por que o MacClip foi criado?

No Windows, o atalho nativo **`Windows + V`** permite abrir a qualquer momento um painel flutuante com todos os textos e imagens copiados recentemente, fixar itens importantes (*pins*) e colar com um clique. Por padrão, o macOS mantém apenas o último item copiado no `Cmd + V`.

O **MacClip** resolve essa limitação trazendo:
1. **A experiência visual do `Windows + V`**: Histórico completo de textos, códigos, links, cores e capturas de tela, com fixação de favoritos e visualização clara.
2. **A agilidade por teclado do Maccy**: Navegação instantânea por atalhos (`Cmd + K`, `Cmd + F`, `Cmd + 1..9`, `Cmd + P`) sem precisar tirar as mãos do teclado.

---

## Principais Funcionalidades

- **Inserção Imediata no Cursor com 1 Clique (Textos e Imagens)**:
  - Ao clicar em qualquer item do histórico (ou no popup flutuante), o conteúdo é **inserido diretamente onde está o cursor do mouse/teclado**, eliminando completamente a necessidade de digitar atalhos de números (`Cmd + 1..9`) ou de ter que apertar `Cmd + V` novamente!
  - Suporta tanto **textos e códigos** (inseridos na posição exata do caret) quanto **imagens** (coladas e inseridas no fluxo do documento ativo).
- **Módulo Flutuante Global pela Barra de Menus do macOS (`MenuBarExtra` / `Option + V`)**:
  - O MacClip fica residente na **barra de menus superior do Mac** (ícone de clipe), permitindo abrir a janela flutuante diretamente sobre qualquer aplicativo (Safari, VS Code, Slack, Pages, etc.), mesmo sem estar com a janela do MacClip em primeiro plano.
  - Atalho global **`Option + V`** (ou `Cmd + K` no app) para invocação instantânea estilo `Windows + V`.
- **Busca Rápida Fuzzy (`Cmd + F` / `Cmd + K`)**:
  - Encontre qualquer recorte digitando apenas fragmentos de palavras, nome do aplicativo de origem, código hexadecimal de cor ou até mesmo **textos contidos dentro de imagens (OCR / Live Text)**.
- **Janela Flutuante Estilo `Windows + V` / Maccy (`Cmd + K` ou `Option + V`)**:
  - Modo compacto sobreposto com lista rápida à esquerda e pré-visualização imediata à direita, com suporte a clique direto para colagem.
- **Suporte Avançado a Imagens e Screenshots**:
  - Pré-visualização com controle de zoom (`50%` a `200%`), alternância de fundo de contraste (escuro, claro ou grade), leitura de resolução e peso do arquivo, **extração automática da paleta de cores dominantes** (clique para copiar o `#HEX`) e download direto.
  - Captura imediata ao pressionar `Cmd + V` em qualquer área da aplicação ou enviando arquivos do Mac.
- **Widget de Tempo de Leitura e Métricas de Extensão**:
  - Exibe automaticamente no painel inspetor o **tempo estimado de leitura** (baseado em `200 PPM`), barra de densidade textual, contagem de **palavras**, **caracteres** (com e sem espaços) e **linhas**.
- **Fixação de Itens (`Cmd + P`) e Animações Suaves**:
  - Fixe recortes recorrentes no topo da lista com transições fluidas (`motion/react`), mantendo-os protegidos quando o histórico geral for limpo.
- **Transformações Rápidas de Texto (Maccy Actions)**:
  - Limpeza de espaços extras, conversão para `MAIÚSCULAS`, `minúsculas`, `kebab-slug` e formatação automática de `JSON` (`Prettify`).
- **Privacidade por Aplicativo (Ignore Rules)**:
  - Bloqueio configurável para ignorar recortes vindos de gerenciadores de senhas como *1Password*, *Acesso às Chaves (Keychain Access)*, *Bitwarden* e *KeePassXC*.
- **Exportador Nativo Swift (`MenuBarExtra` + `CGEvent` Auto-Paste)**:
  - Inclui código-fonte completo em SwiftUI/AppKit capaz de sintetizar eventos `CGEvent` para colar no app ativo com 1 clique (requer permissão em *Ajustes do Sistema > Privacidade e Segurança > Acessibilidade*).

---

## Atalhos de Teclado

| Atalho | Ação | Equivalente / Inspiração |
| :--- | :--- | :--- |
| **`Cmd + K`** | Abre/fecha a Janela Flutuante Compacta | `Windows + V` (Windows) / `Cmd + Shift + C` (Maccy) |
| **`Cmd + F`** | Foca na barra de busca rápida *fuzzy* | Busca instantânea |
| **`↑` / `↓`** | Navega entre os recortes do histórico | Navegação rápida |
| **`Enter`** | Copia o recorte selecionado para a área de transferência | Colagem imediata |
| **`Cmd + 1` .. `Cmd + 9`** | Copia diretamente os itens de 1 a 9 da lista atual | Atalhos numéricos do Maccy |
| **`Cmd + P`** | Fixa ou desafixa o item selecionado no topo | Fixar item do `Windows + V` |
| **`Cmd + V`** | Captura imediatamente o conteúdo atual do clipboard do Mac | Captura direta (Texto ou Imagem) |
| **`Esc`** | Fecha modais ou a janela flutuante compacta | Fechamento rápido |

---

## Como Instalar e Utilizar no macOS

Existem **3 maneiras** de instalar e usar o MacClip no seu Mac após clonar o repositório do GitHub:

### Pré-requisitos
- **macOS** (Monterey, Ventura, Sonoma ou Sequoia)
- **Node.js 18+** instalado (caso não tenha, instale via Homebrew com `brew install node`)
- **Xcode Command Line Tools** (opcional, apenas para compilar o binário nativo Swift: `xcode-select --install`)

---

### Opção 1: Rodar Localmente e Instalar como Aplicativo no Dock do macOS (Recomendado)

1. **Clone o repositório do GitHub e instale as dependências:**
   ```bash
   git clone https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   cd SEU-REPOSITORIO
   npm install
   ```

2. **Inicie a aplicação em modo de produção (ou desenvolvimento):**
   ```bash
   npm run build
   npm start
   ```
   *(Para desenvolvimento rápido, você também pode usar `npm run dev`).*

3. **Transforme em um Aplicativo Dedicado no Dock do Mac (macOS Sonoma / Sequoia):**
   - Abra o endereço `http://localhost:3000` no **Safari** (ou no Google Chrome).
   - No **Safari**: clique na barra de menus superior em **Arquivo (File) → Adicionar ao Dock... (Add to Dock...)** e confirme o nome **MacClip**.
   - No **Chrome / Edge**: clique no ícone de instalação na barra de endereços (**Instalar MacClip**) ou vá em **Mais Ferramentas → Criar Atalho (Abrir como janela)**.
   - Pronto! O **MacClip** ficará disponível como um aplicativo independente no seu **Dock** e no **Spotlight (`Cmd + Espaço`)**.

---

### Opção 2: Instalar o Utilitário Nativo na Barra de Menus do macOS (`MacClip.app` em Swift)

Se você deseja que o MacClip rode diretamente na **barra de menus superior do macOS** (ao lado do relógio e Wi-Fi) monitorando o `NSPasteboard` em segundo plano exatamente como o Maccy:

1. **Execute o instalador automatizado para macOS incluído no projeto:**
   ```bash
   chmod +x scripts/install-mac.sh
   ./scripts/install-mac.sh
   ```
2. O script irá compilar o código nativo `SwiftUI + AppKit` usando o compilador `swiftc` do próprio macOS, criar o pacote **`MacClip.app`** e instalá-lo automaticamente na sua pasta **`/Applications` (Aplicativos)**.
3. Abra o **MacClip** pelo Spotlight (`Cmd + Espaço` → digite `MacClip`) e um ícone de clipe aparecerá na barra de menus do seu Mac!

---

### Opção 3: Gerar um Aplicativo Desktop `.app` Standalone (via Nativefier)

Caso queira empacotar a interface completa do MacClip Workspace em um executável `.app` para macOS:

```bash
# Com o servidor rodando ou apontando para a URL onde você hospedou o app:
npx nativefier "http://localhost:3000" --name "MacClip" --platform mac --arch arm64 --single-instance
```
Isso gerará a pasta `MacClip-darwin-arm64/MacClip.app`, que pode ser arrastada diretamente para a pasta **Aplicativos (`/Applications`)** do seu Mac.

---

## Execução dos Testes Automatizados

O motor de busca *fuzzy*, detecção automática de tipos (`image`, `code`, `color`, `url`, `text`), cálculo de tempo de leitura e deduplicação possui testes unitários integrados:

```bash
npx --yes tsx --test lib/clipboard-engine.test.ts
```

---

## Tecnologias Utilizadas

- **Next.js 15 (App Router) & React 19** — Arquitetura modular e rápida.
- **TypeScript** — Tipagem estrita no motor de histórico e inspeção de metadados.
- **Tailwind CSS v4** — Interface escura inspirada no macOS Sequoia (`#0F172A`).
- **Motion (`motion/react` / Framer Motion)** — Animações de layout ao fixar (`Cmd + P`) e remover itens.
- **Swift 6 (`SwiftUI MenuBarExtra` + `AppKit NSPasteboard`)** — Código nativo integrado para a barra de menus do macOS.
