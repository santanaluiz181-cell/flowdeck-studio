# FlowDeck (`flowdeck-studio`)

<p align="center">
  <img src="assets/mascots/klak-blink.gif" width="220" alt="Klak — mascote claquete em stop-motion 3 FPS" />
  &nbsp;&nbsp;
  <img src="assets/mascots/pisca-dance.gif" width="220" alt="Pisca — mascote projetor dançando em stop-motion 3 FPS" />
</p>
<p align="center"><sub>Klak &amp; Pisca — stop-motion 3 FPS desenhado à mão (anti-AI-slop) · <a href="https://santanaluiz181-cell.github.io/flowdeck-studio/">Ver página do projeto</a></sub></p>

Servidor **MCP App** + CLI para gerar imagens e vídeos com **Google Flow** (Veo, Omni, Nano Banana) e **Gemini API**, exibindo galeria, progresso e player interativos direto dentro da conversa (`ui://flowdeck/app.html`).

- **Visual sóbrio** inspirado no próprio Google Flow (`#0c0c0d`, CTAs brancos em pill, vidro escuro sobre mídia, suporte a tema claro/escuro).
- **Automação 100% UI via Chrome CDP** (`playwright-core`): **sem** mint de tokens reCAPTCHA, **sem** endpoints privados (`aisandbox`/`batchexecute`), **sem** bypass de desafios.
- **Credit Guard embutido:** lê a cotação exibida na interface antes de clicar em gerar e aborta se passar de `max_credits` (padrão: `5` imagem, `20` vídeo).
- **Três backends:** `flow` (sua conta Google Flow), `gemini_api` (`gemini-nano-banana-3` + `gemini-omni-1.2-flash` via `@google/genai >= 3.8.0`), e `mock` (preview local grátis).

---

## Instalação rápida

Requer **Node.js >= 20.11** e **Google Chrome** instalado (para o backend `flow`).

```bash
# Ver ajuda e comandos
npx -y flowdeck-studio --help

# Gerar snippets de configuração para seu cliente MCP
npx -y flowdeck-studio setup --client all
npx -y flowdeck-studio setup --client cursor
npx -y flowdeck-studio setup --client vscode
npx -y flowdeck-studio setup --client claude
npx -y flowdeck-studio setup --client claude-code

# Instalar o plugin pronto no Antigravity
npx -y flowdeck-studio setup --write antigravity
```

### Primeiro login no Google Flow

```bash
# Abre uma janela dedicada do Chrome com perfil isolado
npx -y flowdeck-studio login

# Confere sessão, plano, saldo de créditos e seletores
npx -y flowdeck-studio status
npx -y flowdeck-studio doctor
```

> Os cookies e arquivos gerados ficam em `FLOWDECK_HOME` (padrão: `~/.flowdeck`), isolados do seu Chrome pessoal.

---

## Ferramentas MCP

### Visíveis para o modelo (6)
- `flowdeck_status` — mostra disponibilidade, plano e saldo de créditos de cada backend (`flow`, `gemini_api`, `mock`).
- `flowdeck_login` — abre o Chrome dedicado em `flow.google.com/?hl=en` para login manual.
- `flowdeck_generate_image` — gera 1–4 imagens (`16:9`, `9:16`, `1:1`, `4:3`, `3:4`) com limite `max_credits`.
- `flowdeck_generate_video` — dispara geração assíncrona de vídeo (retorna `job_id`).
- `flowdeck_job` — consulta/aguarda progresso de um job e retorna o card com player.
- `flowdeck_studio` — abre a galeria completa com biblioteca local (painel auxiliar ou chat).

### Internas da UI (4)
- `app_job_status`, `app_get_media` (chunks <= 4 MiB), `app_list_library`, `app_delete_item`.

---

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `FLOWDECK_HOME` | `~/.flowdeck` | Pasta de perfil do Chrome, biblioteca e arquivos gerados |
| `FLOWDECK_CDP_PORT` | `9333` | Porta CDP do Chrome dedicado |
| `FLOWDECK_CDP_URL` | — | URL CDP customizada (se já houver um Chrome aberto) |
| `FLOWDECK_CHROME` | auto | Caminho explícito do executável do Chrome |
| `FLOWDECK_MAX_IMAGE_CREDITS` | `5` | Limite padrão de créditos por geração de imagem |
| `FLOWDECK_MAX_VIDEO_CREDITS` | `20` | Limite padrão de créditos por geração de vídeo |
| `GEMINI_API_KEY` | — | Habilita o backend oficial `gemini_api` |

---

## Segurança e conformidade

- O teste estático `test/safety.test.ts` bloqueia o uso de `grecaptcha`, `aisandbox`, `batchexecute` e qualquer menção a `recaptcha` fora de `src/backends/flow/challenge.ts` (usado apenas para detectar desafios visíveis e pedir ação manual).
- Erros da `gemini_api` passam por sanitização que mascara `GEMINI_API_KEY`, `AIza...`, `AQ....`, tokens `Bearer` e parâmetros `?key=`.

---

## Desenvolvimento

```bash
npm install
npm run build      # Compila servidor (tsc) e UI singlefile (vite)
npm test           # Suite Vitest (core, flow, gemini_api, cli-setup, safety)
npm run smoke      # Testa servidor MCP real via stdio
```

---

## English summary

**FlowDeck (`flowdeck-studio`)** is an unofficial open-source MCP App server + CLI for **Google Flow** (pure UI Chrome CDP automation, zero reCAPTCHA token minting, zero private RPCs) and the official **Gemini API** (`gemini-nano-banana-3` and `gemini-omni-1.2-flash` via `@google/genai >= 3.8.0`). Run `npx -y flowdeck-studio setup --client all` for plug-and-play snippets across Antigravity, Claude Desktop, Claude Code, Cursor, and VS Code.

See [LICENSE](LICENSE), [NOTICE.md](NOTICE.md), and [DISCLAIMER.md](DISCLAIMER.md).
