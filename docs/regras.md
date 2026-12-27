# regras.md — FlowDeck Sketchbook Landing (`docs/`)

Direção de arte travada a partir dos mascotes **Klak** & **Pisca** (giz de cera + canetinha de criança de 6 anos) e do fluxo `/human-craft-frontend`.

## 1. Sensação & Superfície
- **3 adjetivos:** Artesanal · Bagunçado-de-propósito · Direto.
- **Superfície:** Papel de desenho off-white levemente amassado (`assets/paper-crumpled.jpg` sobre `#F6F2E7`), pauta azul sutil + margem vermelha vertical de caderno escolar, tiras de fita crepe translúcida (`rgba(235, 224, 188, 0.78)`), bordas orgânicas tortas desenhadas à mão e sublinhados/setas em SVG.
- **Proibições:** Zero gradientes roxo/azul neon, zero glassmorphism SaaS, zero grid bento de 3 cards idênticos, zero métricas falsas, zero emojis soltos como ícone.

## 2. Paleta (2 neutros + 1 acento + marca-texto)
- Papel base: `#F6F2E7`
- Papel rasgado secundário: `#EFE9DA`
- Tinta canetinha (texto principal): `#171614`
- Grafite (texto secundário): `#4B473F`
- Acento giz vermelho: `#D93829` (sempre texto `#FFFFFF` sobre fundo sólido)
- Marca-texto amarelo: `#F6D258` (sempre tinta `#171614` por cima)

## 3. Tipografia
- **Títulos:** `Gaegu` (`700`) — fallbacks: `"Comic Sans MS", cursive`
- **Corpo:** `Space Grotesk` (`400`, `500`, `700`) — fallbacks: `system-ui, sans-serif`
- **Código / CLI:** `JetBrains Mono` (`400`, `600`) — fallbacks: `ui-monospace, monospace`

## 4. Movimento (Stop-Motion 3 FPS + `/reanimate`)
- Transições e hover de mascotes/botões usam `steps(3)` para conversar diretamente com o ritmo 3 FPS de `klak-blink.gif` e `pisca-dance.gif`.
- **RoughNotation (`roughnotation.com`):** `@keyframes rough-notation-dash` (`stroke-dashoffset` → `0`, `ease-out forwards`) com duração proporcional por segmento somando `800ms` por anotação (`0–800ms` marca-texto amarelo 2 passadas no eyebrow, `800–1600ms` sublinhado vermelho 2 passadas em "Google Flow"). Setas de `#como-funciona`, ênfase de `#seguranca` e sublinhado de `#sem-ai-slop` disparam via `IntersectionObserver` (`threshold: 0.25`).
- **PaperCSS (`getpapercss.com`):** `.paper-press` aplica `transition: transform 235ms ease-in-out, box-shadow 235ms ease-in-out`, pressionando `translate3d(0, 0, 0)` → `translate3d(0, 2px, 0)` e fechando a sombra (`15px 28px 25px -18px` → `2px 8px 8px -5px`).
- **Parallax sutil (desktop `>900px`):** `Klak` (`-0.06 * scrollY`, clamp `±18px`) e `Pisca` (`+0.08 * scrollY`, clamp `±22px`) via `--scroll-y` em `requestAnimationFrame`.
- Tudo respeita `@media (prefers-reduced-motion: reduce)`.

## 5. Mapa Estrutural (ASCII)
```text
[ fita crepe ]   FlowDeck.  |  Instalar · Como funciona · Segurança · GitHub
-------------------------------------------------------------------------------
  HERO ASSIMÉTRICO (caderno aberto)
    [ESQUERDA]                                   [DIREITA]
    H1 em Gaegu + sublinhado vermelho torto      [ fita crepe ]  [ fita crepe ]
    Pitch curto em 2 linhas                      +-------------+ +-------------+
    [ npx -y flowdeck-studio   [copiar] ]        | klak-blink  | | pisca-dance |
    Botão vermelho "Instalar" + link GitHub      +-------------+ +-------------+
-------------------------------------------------------------------------------
  CONFIGURADOR COM ABAS DE FICHA
    [Antigravity] [Claude Desktop] [Claude Code] [Cursor] [VS Code]
    +-------------------------------------------------------------------------+
    | JSON / comando real do src/cli.ts                      [ copiar trecho ] |
    +-------------------------------------------------------------------------+
-------------------------------------------------------------------------------
  COMO FUNCIONA (3 passos ligados por setas tortas em SVG)
    (1) Cola o MCP   --seta-->   (2) Faz login no Chrome   --seta-->   (3) Gera na conversa
-------------------------------------------------------------------------------
  CADERNO PAUTADO (3 backends + 6 tools MCP)
    flow · gemini_api · mock   |   status · login · generate_image · ...
-------------------------------------------------------------------------------
  CARIMBO DE SEGURANÇA (giz vermelho)
    Sem token reCAPTCHA · Sem RPC privada · Credit guard travado (5 img / 20 vid)
-------------------------------------------------------------------------------
  CALLOUT /human-craft-frontend (fita crepe + botão giz vermelho)
    Quer fazer sites sem AI slop? -> GitHub santanaluiz181-cell/human-craft-frontend
-------------------------------------------------------------------------------
  RODAPÉ FOLHA RASGADA
    /human-craft-frontend · Licença MIT · NOTICE · DISCLAIMER · 404.html · GitHub
```
