# Auditoria de design do site (graobase.com.br) — 2026-12-02

Feita pelo Claude com as skills `web-design-guidelines` (Vercel) e `ui-ux-pro-max`. Só leitura: nenhum arquivo do site foi alterado.
Escopo: código em `src/renderer/` e `web/`, e a tela de login em produção (computador e celular, 375 px). As telas internas não foram vistas no navegador porque exigem login.

## 1. Estrutural (maior impacto)

1. **O visual do site é uma camada de correções por cima do visual do programa.** `web/site-theme.css` e `web/site-layout.css` reescrevem as telas com `html.site ...` e somam **654 `!important`** (384 + 270); com o resto, são 738 nos CSS carregados. Cada ajuste novo precisa vencer o anterior, e é por isso que mudanças visuais quebram coisas em outros lugares. Proposta: tokens únicos (cores, espaços, raios, sombras) em um arquivo, e componentes que leiam os tokens, em vez de sobrescrever.
2. **CSS morto: cerca de 5.900 linhas não carregadas.** Só `src/renderer/styles/index.css` é importado (`App.tsx:5`). Não são usados: `src/renderer/index.css` (4.781 linhas, cópia antiga do anterior), `styles/ui-polish.css`, `ui-refinement.css`, `visual-polish.css`, `visual-refresh.css` e `dev-visible-polish.css`. Confundem quem for mexer (Claude ou Codex) e podem ser apagados depois de confirmado.
3. **Paleta sem controle:** 255 cores hexadecimais diferentes nos CSS. Um sistema enxuto tem uns 20 tokens (verde da marca, dourado, neutros, sucesso/alerta/erro).
4. **Nome do produto inconsistente:** a tela mostra "GRÃONEX", a aba do navegador diz "Operações Café" (`web/index.html:10`) e o cartão diz "Sistema de operações de café". Escolha um nome e use em todos os lugares (título, ícone, login, menu).

## 2. Tela de login (vista em produção)

- `src/renderer/pages/auth/AuthPages.tsx:79` — senha com `autoComplete="off"`: o gerenciador de senhas do navegador e do celular não salva nem preenche. Usar `username` / `current-password`.
- `AuthPages.tsx:157-162` — não há `<form>`; "Entrar" é `type="button"` e o Enter só funciona no campo de senha. Envolver em `<form onSubmit>` (o Enter passa a funcionar nos dois campos e o celular mostra o botão "Ir").
- O botão "Entrar" não mostra que está carregando nem fica desativado durante o envio (risco de clique duplo).
- Celular: o texto de apresentação passa por cima do grão desenhado no fundo e algumas letras perdem contraste ("confirmações", "financeiro"); o "GRÃONEX" também some no degradê. Escurecer ou desfocar o desenho atrás do texto.
- Celular: o cartão termina na metade da tela e sobra um bloco vazio grande embaixo; centralizar no espaço ou subir o cabeçalho.
- Computador: boa base (verde escuro + dourado, fonte serifada no título). Os dois logos das empresas ficam pequenos e grudados no texto "Sistema de operações de café".

## 3. Diretrizes de interface (Vercel) — por arquivo

### Acessibilidade e foco
- `web/site-theme.css:575` — `input/select/textarea:focus` com `outline: none !important` usa `:focus`, não `:focus-visible` (há substituto por sombra, ok; trocar para `:focus-visible` onde couber).
- `src/renderer/styles/index.css:6871` — `.xml-notes-block input:focus` idem.
- Nenhum link "Pular para o conteúdo" no layout (`src/renderer/layouts/AppLayout.tsx`).
- `AuthPages.tsx:58-59` — `alt="Grao e Grao"` → "Grão & Grão".

### Confirmações destrutivas
- `window.confirm` nativo (visual do navegador, fora do padrão do site) em `ProductsPage.tsx:74`, `DocumentSequencesPage.tsx:43,68`, `TransferReconciliationsPage.tsx:209,215`. Já existe um diálogo de confirmação próprio em `app/providers.tsx`; usar o mesmo.

### Tipografia
- "..." em vez de "…" em ~50 textos de carregamento: `providers.tsx:74`, `LoadingState.tsx:1`, `AppStatePages.tsx:229,790`, `AssistantPage.tsx:155`, `ChargePartnerVersionModal.tsx:162-163`, `ChargesPage.tsx:1308-1309,1622,1631-1632,1687` e outros.
- Valores em colunas sem `font-variant-numeric: tabular-nums` (só 4 usos no projeto): nas tabelas de cobranças, notas e financeiro os números não alinham verticalmente.
- Títulos sem `text-wrap: balance` (nenhum uso).
- Textos sem acento em telas: "Previa interna", "periodo", "configuracoes da instalacao".

### Tema, toque e celular
- Sem `<meta name="theme-color">` em `web/index.html` (barra do navegador do celular fica branca em vez do verde da marca).
- Sem `color-scheme` (campos e barras de rolagem nativos não seguem o tema).
- Sem `touch-action: manipulation` nem `env(safe-area-inset-*)` (cantos de iPhone).
- `prefers-reduced-motion` tratado só em `site-layout.css:1251` e `styles/index.css:516,2268`; conferir as animações novas da revisão do Codex.

### Desempenho
- Listas grandes (cobranças, notas) renderizadas inteiras com `.map()`, sem virtualização nem `content-visibility: auto`.

## 4. Ordem sugerida

1. Rápido e sem risco: login (`<form>`, autocomplete, carregamento), `theme-color`, "…", acentos, `tabular-nums` nas tabelas. Meio dia.
2. Limpeza: apagar os 6 CSS mortos (após conferência).
3. Decidir o nome do produto e o tom visual (a `ui-ux-pro-max` e a `frontend-design` ajudam a fechar paleta e tipografia).
4. Tokens únicos e redução gradual dos `!important` do site, tela por tela.

**Antes de qualquer mudança:** juntar ou commitar o trabalho visual não commitado em andamento (revisão do Codex de 30/11 e Fase 2 do Claude de 23/11), que mexe nos mesmos arquivos.

Pendente nesta auditoria: ver as telas internas no navegador (requer login).
