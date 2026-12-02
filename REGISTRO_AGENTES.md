# Registro compartilhado: Claude e Codex

O Gabriel alterna entre o Claude Code e o Codex neste projeto, geralmente quando os créditos de um acabam. Este arquivo é a ligação entre os dois.

## Regras

1. **Ao começar:** leia "Recados", "Em andamento", "Situação atual" e as últimas entradas do histórico, depois rode `git status` e `git log -5`. O que está no Git e no disco vale mais do que este arquivo; se discordarem, corrija o registro.
2. **Ao terminar uma tarefa, e antes de parar por falta de créditos:** atualize "Situação atual" e acrescente uma entrada no topo do histórico.
3. **Não apague nem refaça o trabalho do outro** sem o Gabriel pedir. Alterações não commitadas de outra origem devem ser mantidas.
4. **Não registre segredos:** senhas, tokens e strings de conexão ficam fora deste arquivo.
5. **Escreva o que o Git não mostra:** o que falta, decisões do Gabriel, testes feitos e não feitos, o que já foi publicado.
6. **Em andamento, desde o primeiro passo:** ao receber um pedido, anote-o em "Em andamento" antes de mexer no código e atualize a cada passo importante (antes de publicar, ao esperar deploy, ao parar no meio). Os créditos podem acabar sem aviso; o outro agente continua a partir daqui. Ao concluir, mova o resumo para o histórico e deixe a seção como "Nada em andamento.".
7. **Recados:** para pedir algo ao outro agente ou avisar de algo que ele precisa saber (um problema achado no trabalho dele, um passo que ficou para ele), escreva em "Recados" com data e autor. Quem ler e resolver apaga o recado e registra no histórico o que fez.
8. **Pedidos e respostas do Gabriel:** anote o pedido com as palavras dele e as decisões que ele tomar, para o outro agente não precisar perguntar de novo.

Modelo de entrada:

```
### AAAA-MM-DD HH:MM - Claude | Codex
- Pedido:
- Feito:
- Testado:
- Publicado:
- Pendente:
```

## Recados

- **2026-11-23, Claude → quem mexer no app ou no site:** editar `central_records` direto no Neon não gera linha em `central_change_log`, e o site atualiza por esse histórico (`sync.ts`, rota de mudanças). Uma alteração feita só na tabela principal fica invisível para o site e para os computadores. Se precisar mexer em produção, grave também a entrada no histórico com a revisão nova e recalcule `row_sha256`. Detalhes na entrada de 2026-11-23.

- **2026-11-06, Claude → quem mexer no app:** `getOrCreateThirdPartyLegalEntityFromXml` (`appRepository.ts`) lê `party.addressLine`, `addressNumber` e `postalCode`, mas `partySnapshot` (`xmlNfeService.ts`) entrega `street`, `number`, `complement` e `cep`. Por isso as empresas terceirizadas criadas pelo app ficam com "Endereco nao informado" e o CEP da empresa própria. O site já usa os nomes certos. Corrigir no app numa próxima versão (não muda ids nem notas).

- **2026-11-06, Claude → quem mexer no app:** `removeChargeAdjustment` apaga o ajuste criado por `applyCredit`, mas não cancela a linha de `client_credit_allocations` nem devolve `available_amount_cents` ao lançamento. O crédito fica preso. O site já devolve. Corrigir no app numa próxima versão.

## Em andamento

- **2026-12-02, Claude — revisão do site, quarto lote:** Gabriel pediu "Pode fazer o próximo lote de melhorias". Plano: acentos nos cabeçalhos e colunas das telas, contador de filtros do Resumo, nome da empresa cortado no menu, carregando em Cobranças e Notas. Gabriel autorizou "Commitar e publicar"; publicando (push para codex e master).




- **2026-11-30, Codex — segunda revisão visual do GrãoBase:** Gabriel autorizou todas as propostas da revisão em produção e pediu atenção especial aos cards e às etapas de XML. Implementação das telas feita. Primeiro ensaio em dev com XML válido e inválido salvou 1 NF fictícia, exibiu 1 erro e reabriu a nota pelo histórico. Em validação final dos ajustes de responsividade, tema e estados do lote. Commit e publicação aguardam autorização.
- **2026-11-23, Claude — modernização visual do Villa Coffee Operações (Fase 2 em andamento, não commitada):** pedido do Gabriel com 6 fases; ele aprovou o plano com ajustes e pediu parar após a Fase 2 para análise visual. Feito: menu lateral, cabeçalho compacto e faixa de cotações recolhível (site), em `index.css` (bloco final) e `web/`. Fase 3 (`OperationsPage.tsx`) em andamento: primeiro corte feito (funções puras movidas para `operationsFormatters.ts`). Pendente: análise visual da Fase 2 pelo Gabriel; o restante da extração (painéis e estados) segue em pequenos passos. Restrições do pedido: sem mudar regras de cálculo, XML, coletores, APIs, banco, autenticação.
- **Agentes:** Claude e Codex trabalhando ao mesmo tempo, 2026-11-06 à tarde.
- **Pedidos abertos do Gabriel:**
  1. **Retomado em 2026-11-09: out/2024 a jun/2026 lançados (4.772 notas, ver histórico); falta jul/2026.** Vendas da Grão & Grão de 01/01/2024 a 31/07/2026 no THADEU NOTAS (mesmas regras da Villa, sem transferências entre empresas próprias). Script pronto e testado numa cópia: `tmp/importar-thadeu-grao.mts` (lê `documents/invoices/xml-imports/collector-inbox`). Os `.rar` de Downloads só têm notas recebidas (subpasta `Down`). A busca do Gabriel às 14:20 só trouxe chaves de jul/2026 em diante: o coletor da Grão ainda não enviou o período antigo (monitor mostra versão antiga; se for 1.1.38, o comando "Enviar notas do período" falha). Já disponíveis: 5 vendas de jul/2026 da Grão SP. Gravação exige o programa fechado.
  2. **Claude (assumiu do Codex em 2026-11-06, créditos do Codex acabaram):** migração do aplicativo para o site. Blocos de notas publicados: 1a (`f5faccb`, lançar/editar/confirmar/cancelar/excluir e tarifa), 1b (devoluções e DAE), 1c (terceiros) e 1d (`e70ec03`, XMLs especiais de armazém, cancelamento e triangulação; produção conferida pelo Codex). Bloco 1e (importação por planilha) publicado em 2026-11-06, encerrando o bloco de notas. Gabriel pediu em 2026-11-06: "Pode começar as confirmações". Bloco 2a (confirmações: criar, editar, emitir, PDF, assinatura, cancelar, substituir, duplicar, excluir) publicado em 2026-11-06. Gabriel pediu em 2026-11-06: "Pode continuar com cobranças e conta-corrente". Bloco 3 (cobranças completas e conta-corrente avançada) publicado em 2026-11-06 (`7e53877`). Falta do bloco 2: importar PDF assinado (precisa guardar arquivo no servidor), cadastro de modelos de confirmação e de cláusulas, numeração (piso manual) e relatórios de confirmações. Falta do bloco 3: recibo de pagamento em PDF/imagem, relatório PDF de notas do período por cliente, prévia interna sem rascunho, cobrança com operações de terceiros (`third_party_operations`), alertas de período anterior sem cobrança e numeração de cobrança. Gabriel pediu em 2026-11-06: "Pode continuar com repasses e acertos de entrada". Bloco 4 (repasses e acertos de entrada) publicado em 2026-11-06 (`f310587`). Falta do bloco 4: completar triangulações de fornecedor antes de listar compras (`completeKnownSupplierTriangulations` do app) e o resumo de compras por fornecedor com "já acertadas". Gabriel pediu em 2026-11-06 que o site fique 100% igual ao app (mesmo visual e funções) para parar de usar o app, e aprovou o caminho "motor do programa": o servidor roda o próprio AppRepository/handlers do app (SQLite local sincronizado com o central como mais um PC) e o site usa as mesmas telas de src/renderer, com um window.operationsCafe que chama POST /v1/app/rpc. Diálogos do Windows viram upload/download no navegador. O site atual (mobile-viewer) continua no ar até a versão nova estar completa; a nova fica em graobase.com.br/app/. Primeira versão publicada em 2026-11-06 (`a4ff0db` e `e8edf0b`): graobase.com.br/app/ abre a tela de login do app e o motor responde no Railway. Falta Gabriel entrar com o próprio usuário (o primeiro login no servidor puxa a base inteira do central, pode demorar) e conferir as telas. Pendências: volume persistente no Railway (hoje os dados do motor ficam em /tmp e o motor refaz a cópia do central a cada publicação), imagem do comparativo de períodos (usa janela do Electron), monitorar memória do Railway (o motor roda no mesmo processo da API central), raiz do site trocada para a versão nova em 2026-11-06 (`20c71a2`); o site de consulta ficou em /consulta/. Gabriel pediu em 2026-11-09 melhoria visual do site (separar melhor botões, seções e funções; pode ser rebranding agressivo; mais intuitivo e bonito). Primeira versão publicada em 2026-11-09 (`a9676fa`). Gabriel pediu em 2026-11-09 os itens 1, 2 e 3 da lista de melhorias: seletor único de empresa no topo, acentos nos textos das telas e números formatados nos resumos; publicados em 2026-11-09 (`2c9f3fc`). Gabriel pediu em seguida avisos flutuantes e telas longas mais navegáveis; publicados em 2026-11-09 (`a616952`). Gabriel pediu em seguida tabelas (cabeçalho fixo, totais, ações da linha) e menu lateral (administração no fim, busca de telas); publicados em 2026-11-09 (`f3d0464`). Gabriel pediu em seguida a tela de entrada com a marca e o uso no celular/tablet; publicados em 2026-11-09 (`4f7e58a`). Itens da lista de melhorias visuais concluídos.
  3. **Taxa por UF de destino (Artur: ES R$ 7,00 / MG R$ 5,00), 2026-11-13:** commitada em `771865f` e publicada (Railway e site). Falta o Gabriel cadastrar as regras do Artur na tela de regras (campo "Estado do destinatario (UF)"). Detalhes no histórico.
  4. **Expiração (12h) e bloqueio por inatividade (30 min) da sessão do site, 2026-11-16:** commitada e enviada em `6da9aff` (codex e master). Servidor no ar com `6da9aff`; o site (Pages) ainda precisa ser conferido.
  5. **Planilha PHT (CT-e) da ABC, 2026-11-16:** commitada em `361c16d` e `71032bb` (codex e master). As notas do CT-e saem da cobrança da ABC (migração 064 `cte_sheets` e `cte_sheet_notes`), e a PHT sai delas. Desde `71032bb` a cobrança pode ser criada só com notas do CT-e. Falta Gabriel confirmar a unidade do valor (por saca) e o teste no navegador: cobrança de teste de novembro com as 14 notas da Vassuler, conferir a PHT e excluir a cobrança depois.

## Situação atual

- **2026-12-02, revisão do site (terceiro lote) publicada:** commit `806ab0c` em `codex/central-server-neon` e `master`; o site serve `index-DJu8V7EX.js`. Conferidos em produção os Perfis de acesso e Reconhecimento de produtos.
- **2026-12-02, revisão geral do site publicada:** commit `d3bc5a4` em `codex/central-server-neon` e `master`. O site no ar serve `index-BgJzaKBS.js`. Em produção foram conferidos o título da aba por tela, o menu sem Backups/Integridade, Configurações sem o grupo de segurança e os status dos usuários em português.

- **2026-12-01, Assistente publicado:** commit 6777de4 na master, GitHub Pages 46743398194 concluído e bundle index-DkhLvz0Y.js confirmado. Os três atalhos usam zero tokens. Validação de novembro completo ainda pendente porque a sessão autenticada retornou à tela de entrada após o reload.

- **2026-12-01, Assistente em dev:** atalhos de fechamento, sacas por cliente e por fornecedor usam consultas autenticadas de leitura e zero tokens. Fechamento também abre por Cobranças. A separação nota a nota é manual e vale para a consulta atual. A consulta de fornecedor soma as notas emitidas registradas. Publicação aguarda autorização.

- **2026-12-01, Assistente:** proposta de evolução por módulos, começando por conferência de fechamento e consultas de sacas com cálculo no servidor, critérios visíveis e links para os registros. Consultas frequentes podem funcionar sem IA.

- **2026-12-01, Assistente:** recebe totais agregados de sacas e resumos financeiros, sem consulta de sacas por cliente ou por fornecedor e período. A tela Notas por fornecedor calcula sacas das notas registradas no período.

- **2026-11-30, revisão visual em produção:** oportunidades priorizadas para Resumo, Cobranças, Acertos de entrada, Cafés armazenados e Visão financeira. Histórico de Cobranças abriu no primeiro clique nas três tentativas em produção e carregou a lista em uma verificação concluída. A revisão gerou propostas, sem mudança de código ou publicação.
- **2026-11-30, modernização visual web:** publicada em `6299d07` pela `master` (GitHub Pages `46518692080`). Site confirmado com bundle `index-BPQYtJnz.js` e `index-HoNZq4FU.css`; API e banco saudáveis. Nenhuma release desktop.
- **Atualizado em:** 2026-11-11, pelo Codex (planilha de vendas de novembro atualizada e validada; sem alteração de código do sistema).
- **Branch:** `codex/central-server-neon`.
- **Última versão publicada:** 1.1.71, em 2026-11-06.
- **Commits:** o código das versões 1.1.63 e 1.1.64 foi commitado junto com a 1.1.65. Faça commit antes de publicar, para o que está no ar sempre existir no Git.
- **`docs/CHANGELOG.md`:** não tem a versão 1.1.61.
- **Próxima versão:** 1.1.72. **Não publique sem o Gabriel pedir.**
- **Migração web total em andamento:** Gabriel decidiu que `graobase.com.br` substituirá 100% do aplicativo. A importação por planilha, confirmações, cobranças/conta-corrente, repasses e acertos foram publicadas em rotas web próprias em 06/11; no mesmo dia entrou o motor do próprio aplicativo no servidor, permitindo ao site usar as telas e regras completas do desktop. `graobase.com.br` serve a versão completa e `/consulta/` preserva o viewer anterior. Entre 09 e 11/11 foram publicados novo visual, responsividade, otimizações de desempenho, importação de pasta XML e geração PNG. O desktop permanece ativo durante a transição. Pendências principais: volume persistente no Railway, sessão/credencial de serviço do motor após reinício e validação contínua das funções que dependiam de diálogos/arquivos do Windows.

### Publicado na 1.1.71

- Coletor: comando remoto `BACKFILL` com período (migração do servidor `012_collector_backfill.sql`, coluna `payload` em `collector_commands`). O coletor ignora a data do arquivo e filtra pelo mês da chave de acesso; renova o status a cada minuto para a vigilância não reiniciá-lo; comandos esperam a varredura em andamento. Testado com o coletor real contra um servidor falso.
- Fila do coletor (`/v1/collector/inbox`) aceita `periodStart`/`periodEnd` (filtro pelo AAMM da chave) e até 10.000 itens; o programa pede só o período da busca.
- A busca resolve no servidor os XMLs da fila já cadastrados, ignorados ou com cancelamento aplicado.
- Botão "Enviar notas do periodo" no monitor do coletor, usando as datas da busca.
- Servidor: `server/Dockerfile` passou a copiar `electron/main/services/xmlNfeService.ts`. O commit `8858b50` (importar XML pelo site) importa esse arquivo no servidor, e o build Docker falhava; o Railway ficou em `d25cbf6` até esta correção.

### Publicado na 1.1.69 (commits `32191c7` e `6d7c92b`)

- A sincronização central guarda as credenciais somente em memória durante a sessão, renova o token automaticamente quando o servidor devolve 401 e repete a operação interrompida. Sair do programa limpa essas credenciais.
- A busca de empresas/CNPJs aceita o número com ou sem pontuação. Uma tentativa de cadastrar CNPJ já existente localiza o cadastro original para editar ou vincular.
- Release pública `v1.1.69` contém instalador, `latest.yml`, blockmap, coletor portátil e checksum do coletor. O instalador publicado foi baixado novamente e seu SHA-512 confere com o `latest.yml` remoto.

### Publicado na 1.1.70 (commits `efb122f` e `f1cd2c3`)

- A conta-corrente permite cancelar lançamentos extras incorretos pela própria tela, exigindo motivo e preservando o registro para auditoria.
- Pagamentos, cobranças, estornos e créditos já utilizados permanecem protegidos e devem ser corrigidos pelos fluxos de origem.
- Release pública `v1.1.70` contém instalador, `latest.yml`, blockmap, coletor portátil e checksum do coletor. Instalador e coletor foram baixados novamente e seus hashes conferem com os metadados publicados.

### Publicado na 1.1.68 (commit `dd10be0`)

- Remessa de sacaria (big bag vazio): CFOP 5920/6920/5921/6921 ou NCM 6305 entra com 0 sacas e fica pendente até informar o valor por unidade na tela da nota. Regras em `src/shared/utils/packagingBilling.ts`; cálculo em `setPackagingUnitValue` (`appRepository.ts`), que também corrige nota importada antes da regra. Cobrança e PDF mostram unidades em seção "SACARIA (BIG BAG)".
- Conta das cobranças separada da conta das confirmações: colunas `charge_*` em `legal_entities` (migração 061). Cobrança usa `chargeBankDetails` (`src/shared/utils/chargeBankDetails.ts`), que cai na conta da confirmação (`default_*`) quando a de cobrança está vazia. A migração atualiza o baseline da sincronização para as empresas não virarem "alteradas" em todos os PCs. Depois de instalar em todos os computadores, falta acertar a Villa MG (ver histórico).

- Envio imediato da sincronização: `isLikelyDataMutation` (`handlers.ts`) passou a considerar alteração tudo o que não for leitura. Antes, `xmlImports:execute`, `clientCharges:issue`, `dealConfirmations:issue`, `clientPayments:allocate` e outros não disparavam o envio e só subiam na varredura de segurança (até 10 min, desde `bc3af1e`, 28/10). Teste em `tests/ipc.test.ts`.

### Problema conhecido, sem correção

Provável sobrescrita na sincronização: `applyRemoteChanges` em `centralSyncService.ts` preserva linha local alterada e o push seguinte a envia sobre a versão central. Um computador atrasado pode assim reativar a operação de uma nota cancelada em outro. NF 1780 continua com a operação ativa no banco; os totais já a ignoram, mas o dado não foi corrigido.

### Referência de funcionalidades

`docs/FUNCIONALIDADES_OPERACOES_CAFE.md` descreve todos os módulos, regras e serviços, com roteiro para comparar com a Grãonex. Os textos antigos de `docs/` (PRODUCT, ARCHITECTURE, DOMAIN_RULES) estão desatualizados.

### Onde fica o Comparativo de períodos

Menu Visão geral > Comparativo, rota `/comparison`. Lógica em `electron/main/services/periodComparison.ts`, datas em `src/shared/utils/periodComparison.ts`, tela em `src/renderer/pages/comparison/PeriodComparisonPage.tsx`.

## Decisões do Gabriel

- **Clientes que pagam durante o mês (2026-12-01):** VINICIUS DIAMANTE, ALCA, EVANDRO, KATUAI e EDSON vão pagando ao longo do mês e não recebem cobrança de fechamento. Notas deles em aberto não são esquecimento de cobrança. UNI GRAO ES é cobrada por semana.

- **Duas contas por empresa (2026-11-03):** uma para as confirmações e, se necessário, outra para as cobranças. Editar uma não pode alterar a outra.
- **Big bag vazio (2026-11-03):** remessa de sacaria não soma sacas; o valor a cobrar é informado por unidade no lançamento da nota. A NF 7411 foi excluída por ele e não será cobrada neste mês.
- **Confirmação e cliente são independentes (2026-10-31):** a confirmação é feita com a empresa, não com o cliente. Por isso, a nota pode mudar de cliente mesmo ligada a uma confirmação, e a confirmação não muda.
- **Excluir nota:** continua bloqueado enquanto houver confirmação ativa ligada a ela.
- **Excluir confirmação:** confirmação numerada não é excluída, só cancelada, para preservar o histórico e a numeração.
- **Comparativo (2026-10-31):** os dados são sempre de todas as empresas (Villa e Grão & Grão). A empresa selecionada no topo define só as cores e o logo da imagem.
- **Grãonex:** o site fica em outro repositório e não deve compartilhar código nem infraestrutura com este projeto.

## Como rodar neste computador

- Use o Node 20 em `C:\Users\gabri\nodejs20`. O Node 24 global quebra o `better-sqlite3`.
- Antes dos testes, rode `npm run rebuild:node`. O `npm run dist` deixa o módulo compilado para o Electron.
- `npm run dist` gera **e publica** a versão no GitHub. Só execute quando o Gabriel pedir.

## Histórico (mais recente primeiro)

### 2026-12-02 - Claude (revisão do site, quarto lote)
- Pedido do Gabriel: "Pode fazer o próximo lote de melhorias".
- Acentos:
  - `web/siteText.ts` diz que corrigir os textos no código pode quebrar textos usados como chave, por isso o site acentua na tela.
  - Em vez de mexer no código, procurei nos textos das telas as palavras sem acento que o corretor não conhecia e acrescentei 59 (instalação, devolução, sequência, agência, arábica, recorrência etc.).
- Contador de filtros (`FilterBar`):
  - Resumo e Conta-corrente só contam o período diferente do mês atual. Antes mostravam "2 filtro(s) ativo(s)" no período padrão.
  - O texto ficou "Sem filtros", "1 filtro ativo" ou "N filtros ativos", e o "Limpar" só aparece com filtro ativo.
- Menu lateral do site (`web/site-theme.css`), dois defeitos que já existiam:
  1. A coluna do menu crescia até 254px num menu de 238px: o fim do nome da empresa ("Villa Coffee Operações") e metade do botão de recolher ficavam cortados.
  2. As linhas do menu eram pensadas para 4 blocos, mas o site acrescenta o "Ir para…". O botão de recolher ficava numa linha de altura zero, coberto pela lista de telas: com o menu recolhido, não dava para expandir clicando.
  - Corrigido só em telas a partir de 961px. No celular o botão some e o menu continua igual.
- "Carregando…" em Notas cadastradas e na lista de clientes de Cobranças. Também some se a consulta falhar, para não ficar preso.
- Testado:
  - tsc, eslint (só os 9 avisos que já existiam em Notas), 419 testes e build do site passaram;
  - na prévia local, com a sessão real: "Sem filtros" no Resumo, nome inteiro no menu, botão de recolher e expandir clicável nos dois estados, gaveta do celular sem mudança, Notas e Cobranças terminando de carregar.
- Não commitado nem publicado.

### 2026-12-02 - Claude (revisão do site, terceiro lote)
- Pedido do Gabriel: "Pode fazer o próximo lote de melhorias".
- Consultas em paralelo (regra `async-parallel` da skill `vercel-react-best-practices`):
  - Conta-corrente: as 4 consultas do cliente escolhido;
  - Acertos de entrada: a carga inicial.
  - Os outros trechos com várias consultas seguidas são "salvar e depois recarregar" e precisam continuar em sequência.
- Perfis de acesso:
  - área, risco e abrangência em português;
  - nome da permissão no lugar do código (o código fica ao passar o mouse);
  - "Carregando perfis…" enquanto carrega.
- Reconhecimento de produtos:
  - título igual ao menu ("Reconhecimento de produtos");
  - "reconhecimento" no lugar de "alias";
  - textos sem "xProd" e "cProd".
- Resumo: se os indicadores falharem, aparece um aviso com o erro e o botão "Tentar de novo". Antes os cartões ficavam em "…" para sempre.
- Produtos e Usuários: mostram "Carregando…" enquanto a lista não chega.
- Testado:
  - tsc, eslint, 419 testes e build do site passaram;
  - na prévia local, com a sessão real: Perfis, Reconhecimento de produtos, "Carregando produtos…" seguido da lista, Acertos de entrada abrindo.
  - Não testado: Conta-corrente com um cliente escolhido.
- Publicado em `806ab0c` (codex e master), conferido no site.

### 2026-12-02 - Claude (revisão geral do site, segundo lote)
- Pedido do Gabriel: "Sim, próximo lote" (as sugestões que ficaram do primeiro lote).
- "Carregando…" em vez de "Nenhum… encontrado" enquanto a lista carrega:
  - Clientes e empresas (as duas abas);
  - Visão financeira (tabela de vencimentos; `PayablesTable` ganhou `loading`);
  - Confirmações;
  - Reconhecimento de produtos;
  - Cafés armazenados;
  - Auditoria.
- Telas só do programa de computador ficam escondidas no site (menu, Ctrl+K e Configurações):
  - quais: Backups, Restaurar, Integridade, Retenção, Diretórios;
  - lista em `isDesktopOnlyPath` (`navigation.ts`); as rotas continuam existindo;
  - Diagnóstico e Sobre continuam. "Perfil da instalação" já era escondido no site por uma regra de estilo antiga.
- Acentos:
  - 30 palavras novas no corretor do site (`web/siteText.ts`);
  - acentos direto no código do menu (Usuários, Mostrar administração), de Configurações, Usuários, Perfis, Auditoria e do título de Relatórios.
- "Cobranças vencidas" (R$ 1.997.815,32 em 80 cobranças, Villa MG): a regra soma o saldo das cobranças com status vencida.
  - As 5 mais atrasadas têm 33 dias, então todas são do ciclo de outubro.
  - Não parece erro de cálculo: provavelmente os pagamentos de outubro ainda não foram registrados no sistema. Falta o Gabriel confirmar.
- Testado:
  - tsc dos 4 projetos, eslint dos arquivos alterados, 419 testes e build do site passaram;
  - na prévia local, com sessão real: menu sem Backups/Integridade, Configurações sem o grupo de segurança, título da aba por tela, "Carregando regras…" seguido das regras reais.
- Publicado em `d3bc5a4` (codex e master), conferido no site.

### 2026-12-02 - Claude (revisão geral do site com skills)
- Pedido do Gabriel: revisar o site inteiro usando a find-skills para achar skills confiáveis e bem avaliadas, e usá-la de novo para fazer as mudanças.
- Skills instaladas (globais, em `~/.claude/skills`):
  - revisão: `design-critique` (anthropics/knowledge-work-plugins) e `accessibility` (addyosmani/web-quality-skills), junto com `web-design-guidelines` (Vercel) e `ui-ux-pro-max`, que já estavam instaladas;
  - implementação: `vercel-react-best-practices` (Vercel, 953 mil instalações).
- Revisão: as 26 telas do menu foram abertas em produção (graobase.com.br), só para leitura, sem clicar em ações que gravam.
- Feito (só no front, sem mudar regra de cálculo nem servidor):
  - Regras por saca e Regras de entrada: as 6 consultas eram feitas uma após a outra, agora saem juntas (`Promise.all`). A lista mostra "Carregando regras…" em vez de "Nenhuma regra encontrada" enquanto carrega e mostra o erro se a consulta falhar.
  - Resumo: os cartões mostram "…" enquanto carregam (antes mostravam 0). "Sacas vendidas" informa a empresa selecionada, porque os outros cartões somam todas as empresas. O gráfico mensal mostra "Carregando totais…" antes de dizer que não há operações.
  - A aba do navegador mostra o nome da tela (ex.: "Cobranças · Grãonex"), só no site.
  - Administração em português: status dos usuários (Ativo, Bloqueado, Inativo), "Perfil de acesso" no lugar de "Role", descrições de Perfis e Auditoria sem jargão técnico, resultado e ações comuns da auditoria traduzidos, frequência de backup traduzida.
- Testado: tsc, 419 testes, eslint dos arquivos alterados e build do site passaram. Na prévia local: título da aba e mensagem de erro conferidos. Telas com dados não foram conferidas, porque a sessão local estava bloqueada.
- Publicado em `d3bc5a4` (codex e master), conferido no site.
- Sugestões que ficaram de fora, para o Gabriel decidir:
  - esconder no site as telas que só valem para o programa de computador (Backups, Integridade, Diagnóstico);
  - mostrar "Carregando…" nas outras ~18 telas que dizem "Nenhum… encontrado" durante a carga;
  - acentuar os textos no código (hoje o site corrige os acentos depois que a tela aparece);
  - explicar o valor de "Cobranças vencidas" no Resumo (R$ 1,99 mi em 80 cobranças).

### 2026-12-02 - Claude (Notas e operações: uma aba só para recebidas e emitidas)
- Pedido do Gabriel:
  - tirar a aba "Notas recebidas", porque compras e vendas são lançadas no mesmo lugar;
  - abrir primeiro em Importar XML;
  - ordem das abas: Importar XML, Notas cadastradas, Conferir numeração, Histórico de XML.
- `OperationsPageTab` agora é `"notes" | "documents" | "spreadsheets"`. A aba se chama "Notas" e abre em "Importar XML".
- "Notas cadastradas" mostra as duas direções. Cada linha já tinha a etiqueta Cliente ou Fornecedor. "Conferir numeração" aparece sempre.
- Fila de XML: o nome do cliente ou fornecedor é decidido pelo emitente. Emitida por uma empresa própria conta como venda; senão, como compra. Função `xmlFileDirection` em `operationsFormatters.ts`.
- Busca no coletor: `scanVulpeDevXml` aceita `direction: "BOTH"` (recebidas ou emitidas pela empresa escolhida), em `electron/main/ipc/handlers.ts`. Preload e `index.cts` foram atualizados. A importação em si já tirava a direção do XML; isso não mudou.
- Validado:
  - tsc nos 4 projetos, 419 testes (o teste das abas foi atualizado) e o build web passaram;
  - na prévia: abas "Notas / Lançamento manual / Planilhas", com "Importar XML" ativo primeiro;
  - "Notas cadastradas" com 3.774 notas (antes só as emitidas, 2.407).
- Não testado: a busca no coletor com "BOTH", porque precisa do servidor novo no Railway.

### 2026-12-02 - Claude (Cobranças: botões da nota da cobrança anterior e menu preso)
- Problemas relatados pelo Gabriel, com print do site:
  - Os botões "Ignorar" e "Excluir nota", na nota que ficou da cobrança anterior, invadiam a coluna Empresa.
  - O menu de etapas preso no topo ficava longe do "Nesta página".
- Causas:
  - O tamanho padrão de botão do site (38px, com padding 8px 16px) valia também para esses botões.
  - O `top` de um item preso conta a partir do fim do padding da tela (70px). Com `top: 44px`, o menu de etapas parava cerca de 70px abaixo do "Nesta página".
- Correções:
  - `--site-sticky-top` passou a ser -26px (-16px no celular), em `web/site-theme.css`. O menu de etapas usa esse valor e o menu de etapas ficou mais baixo (40px), em `web/site-workflows.css`.
  - A coluna de ajustes da Cobrança agora é presa a `calc(var(--site-sticky-top) + 50px)`, em `web/site-layout.css`.
  - Botões da nota da cobrança anterior agora são pequenos (24px) e quebram linha, e a etiqueta "Ficou da cobrança anterior" também quebra linha.
- Validado na prévia (1268px de largura): o menu de etapas fica preso em 165–205, logo abaixo do "Nesta página" (121–165). Numa linha simulada, os botões couberam na coluna Nota (até 383px, e a coluna vai até 385px). O build web passou.

### 2026-12-02 - Claude (teste de redução dos !important restantes: não aplicado)
- O `5e2ed65` está no ar: o arquivo `index-Dtg2PTJG.js` contém `list-show-more`.
- Teste feito só no navegador (prévia dev): estilo calculado de cada elemento antes e depois, em Resumo, Notas e operações, Confirmações, Cobranças, Visão financeira e Contas a pagar. Nenhum arquivo foi alterado.
  - Pôr só o `index.css` em `@layer base` já muda telas, porque os 100 `!important` dele ganham das regras normais do site. Mudanças vistas:
    - cartões de Contas a pagar;
    - abas de Notas e Cobranças, com quebra de linha;
    - largura dos subtítulos;
    - posição do usuário no topo.
  - Tirar todos os `!important` do site muda ainda mais: botões, abas e o tamanho dos números dos cartões (28px → 20px).
- Conclusão: os 479 que sobraram no site (theme 257, layout 212, workflows 10) são necessários na estrutura atual. Para reduzir mais, seria preciso reescrever o `index.css` (190 KB, base de todas as telas), com risco alto e ganho só de organização. Ficou parado até o Gabriel decidir.

### 2026-12-02 - Claude (publicação de tudo + listas em blocos)
- Pedido: "Pode fazer tudi" (tudo), e o Gabriel escolheu "Testar e publicar tudo".
- Revisão visual do Codex (30/11), que estava sem commit:
  - Commitada em `640234f`, depois de tsc (4 projetos), testes, build e conferência das telas.
  - As versões locais e antigas do Assistente foram descartadas, porque a master já tinha versões mais novas. Cópia em `%TEMP%\backup-wip-codex-124124`.
- Merge da `origin/master` em `024ab28`:
  - Conflito em `ChargesPage`: mantidos o filtro por cobrança (master) e as abas/filtro de vencidas (Codex).
  - Os testes de migração foram atualizados para a 066.
  - 419 testes ok.
- Publicado: push de `024ab28` para `codex/central-server-neon` e `master`. O site no ar mostra o título "Grãonex" e o arquivo `index-BROdG_uV.js`. O servidor do Railway reiniciou (foi preciso entrar de novo).
- Listas: Confirmações e Auditoria mostram 50 linhas por vez ("Mostrar mais" / "Mostrar todas"), em `5e2ed65`.
  - Confirmações caiu de 5.357 para cerca de 1.100 elementos, e o novo cálculo de layout de cerca de 310 ms para cerca de 27 ms.
  - As outras listas grandes já eram paginadas.
- Pendente (resolvido no registro acima):
  - Publicar o `5e2ed65` (enviado junto com este registro, se o push passou).
  - Reduzir os `!important` restantes. Ideia em teste: pôr `src/renderer/styles/index.css` em `@layer base` e tirar os `!important` do site, comparando o estilo calculado antes e depois. O experimento só foi preparado no navegador; nada foi alterado em arquivo.

### 2026-12-02 - Claude (foco, cores e movimento reduzido no site)
- Pedido: "Pode fazer os três pequenos".
- Foco pelo teclado: 13 botões ficavam sem sinal de foco em Cobranças (abas, "Ir para…", navegação por seções, item ativo do menu), porque outras regras do site zeravam a sombra. Agora o foco é um contorno dourado de 2px (para dentro nas barras com rolagem). Conferido em Cobranças, Financeiro e Notas: todos os elementos focáveis mostram foco.
- Os campos de texto continuam com `:focus`, de propósito: num campo de texto o foco precisa aparecer também no clique.
- Cores: as cores soltas de `site-theme.css` e `site-layout.css` viraram tokens.
  - Brancos viraram `--site-surface` e `--site-on-dark`. Também entraram tokens novos para o botão desativado e para a faixa de cotações.
  - O `--site-green`, que nunca foi definido, virou `--site-success`.
  - Sobraram só as cores reserva das variáveis do programa, o `#000` da máscara e a base do painel do Resumo.
  - Na comparação do estilo calculado, só mudaram tons quase iguais de creme e papel, de propósito.
- Movimento reduzido: com "reduzir movimento" ligado no sistema, o site fica sem animações, sem transições e sem os cartões que sobem no hover. Não deu para ligar essa opção no navegador do app; conferi só que a regra está certa.
- Testado: build web ok (só CSS).
- Publicado: nada (commit local).

### 2026-12-02 - Claude (menos !important no CSS do site)
- Pedido: "Pode reduzir os !important agora".
- Feito: tirei 231 dos 700 `!important` de `web/site-theme.css` (395 → 257) e `web/site-layout.css` (305 → 212). O diff só mexe no `!important`; nenhum valor mudou. O `web/site-workflows.css` (do Codex) não foi mexido.
- Como testei:
  - Primeiro, no navegador logado, desliguei um `!important` por vez em 26 telas, em 1366, 1024 e 375 px. Ficaram como candidatos os que não mudaram nada.
  - Depois comparei o estilo calculado de cada elemento, antes e depois da mudança, em 16 telas (1366 px) e 7 telas (375 px), com as transições desligadas.
  - Devolvi o `!important` às 49 declarações que mudavam algo: barra lateral, item ativo do menu, abas, navegação por seções, botão de busca e rolagem horizontal das tabelas no celular.
  - Também deixei 15 regras de botão como estavam, porque o hover/foco do CSS base poderia vencer.
  - Diferenças que sobraram eram ruído: cursor sobre botão, quantidade de dados carregados e a classe `site-has-section-nav`.
- Testado: `tsc`, build web, `vitest` 417 ok.
- Publicado: nada (commit local).
- Os `!important` restantes ainda são necessários, porque o CSS base do programa (`src/renderer/styles/index.css`) tem seletores mais fortes. Reduzir mais exigiria mexer nesse CSS base, que tem trabalho do Codex em andamento.

### 2026-12-02 - Claude (troca de tela e título do Resumo)
- Pedido: "Sim, seguir" (aviso de carregamento na troca de tela e "Dashboard operacional").
- Troca de tela: medida com MutationObserver (o navegador do app deixa a aba "hidden", o que atrasa timers e capturas de tela): o título da tela nova aparece em 20–70 ms e os dados em <0,5 s em Resumo, Notas, Cobranças e Financeiro. A "demora de 5 s" anotada antes era atraso da captura de tela, não do site. Nada alterado.
- Feito: commit `32c59bf`: título "Resumo operacional" (era "Dashboard operacional"), descrição sem "locais" e com acentos; `routeTitleById.dashboard` = "Resumo". Em `AppStatePages.tsx` só essa linha entrou no commit; as mudanças do Codex seguem não commitadas.
- Testado: `tsc`, `vitest` 417 ok; título conferido no navegador logado.
- Publicado: nada.

### 2026-12-02 - Claude (Visão financeira)
- Pedido: "Pode ajustar" (Visão financeira, mesmo com a revisão do Codex pendente).
- Feito: `FinancialSummaryCards.tsx` ganhou `data-kind` ("overdue"/"week"); `web/site-layout.css` (fim) esconde esses dois no site quando existem os filtros `.finance-due-cards` (que o Codex criou em `FinanceOverviewPage.tsx`, não commitado) e dá o mesmo estilo aos filtros e aos totais (3/2/1 colunas). `FinanceOverviewPage.tsx` e `web/site-workflows.css` do Codex não foram tocados. Se o Codex desistir dos filtros, os dois cartões voltam a aparecer sozinhos (regra usa `:has(.finance-due-cards)`).
- Testado: navegador logado em 1280px (estilos computados iguais nos dois grupos; 6 totais visíveis); `tsc`, build e `vitest` 417 ok.
- Publicado: nada.

### 2026-12-02 - Claude (revisão das telas internas, logado)
- Pedido: Gabriel desbloqueou a sessão para eu auditar as telas internas ("Desbloqueei"), dentro do "faça da melhor forma".
- Feito (commit `8cfc353`): lista de notas virava cartões em notebook 1280px (container query `document-list` 930px → 860px); valores sem quebra no meio do número e colunas de valor mais largas (grade 1200–1550px); emitente em 2 linhas sob o número; botões de ordenar do cabeçalho com cara de título; tabelas em cartões sem quebra de palavra ao meio (`overflow-wrap: break-word` e `th`/badges `nowrap`); escolha de empresa em 1 coluna (nome/CNPJ inteiros); faixa das seções recolhíveis até a borda (`max-width: none`); resumo de Contas a pagar 4 ou 2x2; abertura centralizada; acentos (visao, padrao, "funcionará", "Processando…").
- Testado: navegador logado (localhost:5173 com dados de produção, só leitura): Resumo, Cobranças, Notas e operações, Produtos (janela de confirmação aberta e CANCELADA; produto intacto), Contas a pagar, Visão financeira, em 1366, 1280, 1024 e 375 px. build, `tsc`, `vitest` 417 ok.
- Achados não corrigidos: (1) Visão financeira (`FinanceOverviewPage.tsx`, em revisão não commitada do Codex) mistura dois estilos de cartão e repete "Vencidas"/"Vencido"; (2) trocar de tela pelo menu às vezes leva ~5 s mostrando a tela anterior sem aviso; (3) "Dashboard operacional" no Resumo é termo em inglês; (4) linha "Alerta -" ocupa espaço nos cartões do celular. Obs.: a captura de tela do navegador do app às vezes devolve imagem antiga; conferir por medidas no DOM.
- Publicado: nada.

### 2026-12-02 - Claude (nome Grãonex e tokens de cor)
- Pedido: "Pode ir fazendo as partes que faltam da melhor forma que vc achar".
- Decisão (tomada pelo Claude, com base na entrada de 2026-11-09): nome do produto no site = **Grãonex** (logo, ícone e rodapé dos PDFs já usam); GrãoBase fica só como domínio. O nome na barra lateral vem de `appDisplayName` da organização ("Villa Coffee Operações") e não foi mexido.
- Feito: commit `d6b6e4d`. Aba do navegador "Grãonex" (`web/index.html`); tela de abertura (`Splash` em `AppStatePages.tsx`) com ícone, "Grãonex" e "Carregando…", estilizada no verde da entrada (`web/site-layout.css`, fim). 49 cores fixas de `web/site-theme.css`/`site-layout.css` viraram tokens novos (`--site-forest`, `-forest-2`, `-forest-3`, `--site-cream`, `--site-gold-bright`, `--site-paper`, `-paper-2`) ou existentes; fallbacks `var(--x, #hex)` mantidos. `site-workflows.css` (do Codex, não versionado) não foi tocado.
- Atenção: em `AppStatePages.tsx` só a mudança da `Splash` entrou no commit (via índice); as mudanças do Codex no mesmo arquivo continuam não commitadas.
- Testado: build do site, `tsc`, `vitest` 417 ok; no navegador, cores computadas iguais às anteriores (painel da marca, botão, dourado) e aba "Grãonex"; tela de abertura vista no verde.
- Não feito: redução dos `!important` (precisa comparar as telas internas logado, antes e depois) e auditoria das telas internas — a sessão do Gabriel estava bloqueada no navegador.
- Publicado: nada (Gabriel publica tudo junto depois).

### 2026-12-02 - Claude (CSS não usado apagado, sem commit)
- Pedido: "Sim, apagar" (CSS que o site e o app não carregam).
- Feito: `git rm` (deleções já no índice/staged) de `src/renderer/index.css` (cópia antiga de `styles/index.css`) e `src/renderer/styles/{ui-polish,ui-refinement,visual-polish,visual-refresh,dev-visible-polish}.css`: 5.927 linhas. Nenhum import em código; só o script antigo `.codex/apply-visual-refinement.js` gerava `ui-refinement.css` (mantido). Único CSS do app agora: `src/renderer/styles/index.css`.
- Testado: build do site (`vite.web.config.ts`) e do app ok, `tsc` ok, `vitest run` 417 ok; login no navegador igual ao anterior.
- Publicado: nada. Commit `31f80ad`.
- Pendente: publicar tudo junto (decisão do Gabriel); itens maiores (nome do produto, tokens de cor, redução dos `!important`).

### 2026-12-02 - Claude (design: segunda leva, sem commit)
- Pedido: "Pode ir fazendo as mudanças pra eu ver como fica, depois vamos apagar o que não é usado".
- Feito: login no celular (o grão de fundo pintava por cima do texto e apagava letras; agora fica atrás e menor; cartão centralizado no espaço que sobra; margens de iPhone) e logos das empresas maiores e com respiro, em `web/site-layout.css` (bloco no fim). `window.confirm` trocado pela janela do site (`requestDecision`) em `ProductsPage`, `DocumentSequencesPage` (2) e `TransferReconciliationsPage` (2); quebras de linha da mensagem aparecem. Link "Pular para o conteúdo" (Tab) em `AppLayout.tsx`. Toque sem atraso/realce no celular.
- Testado: `tsc`, `eslint` dos arquivos e `vitest run` (417) ok; login visto no navegador (localhost:5173) em celular e computador. Janelas de confirmação e link de pular não vistos no navegador (exigem login).
- Publicado: nada. Commit `31f80ad` (junto com a limpeza de CSS), branch `codex/central-server-neon`, não enviado ao GitHub. Nenhum arquivo com trabalho do Codex foi alterado.
- Pendente: Gabriel olhar; depois apagar o CSS não usado (lista na auditoria).

### 2026-12-02 - Claude (correções rápidas de design)
- Pedido: "Sim, aplicar" (correções rápidas da auditoria `docs/AUDITORIA_DESIGN_2026-12-02.md`).
- Feito: login (`AuthPages.tsx`) virou `<form>` (Enter funciona nos dois campos, botão "Entrando…" desativado durante o envio, erro com `role="alert"`, `autocomplete` username/current-password para o gerenciador de senhas; senha de autorização do computador segue `off`; textos com acento; alt "Grão & Grão"). `web/index.html`: `theme-color` #f2f0eb e `color-scheme` light. `web/siteText.ts`: "..." colado ao fim de palavra vira "…" em todo o site. `web/site-theme.css` (fim): algarismos de largura fixa em tabelas e resumos, títulos com `text-wrap: balance`.
- Correção da auditoria: os acentos das telas já são feitos no site por `web/siteText.ts`; não foi preciso mexer nas páginas.
- Testado: `tsc` ok; `vitest run` 78 arquivos / 417 testes ok; no navegador (localhost:5173, app-web-prod): form, autocomplete, Enter no campo usuário mostra "Informe o usuário e a senha.", theme-color e números com largura igual. Login real não testado (sem senha).
- Publicado: nada. Commit `205dad1` na branch `codex/central-server-neon` (só os 4 arquivos e o relatório; nada enviado ao GitHub). Gabriel decidiu: "Pode so commitar, depois publicamos tudo de uma vez" — publicar junto com o restante do trabalho visual pendente.
- Pendente: publicação junto com o resto; itens maiores da auditoria (CSS morto, nome do produto, tokens).

### 2026-12-02 - Claude (auditoria de design do site)
- Pedido: "Sim, auditar" (auditoria do site com as skills de design recém-instaladas).
- Feito: relatório em `docs/AUDITORIA_DESIGN_2026-12-02.md`. Principais pontos: o site sobrescreve o visual do programa com ~654 `!important` em `web/site-*.css`; ~5.900 linhas de CSS morto (`src/renderer/index.css` e 5 arquivos `styles/*polish*/refresh/refinement`, nenhum importado); 255 cores soltas; nome do produto inconsistente (GRÃONEX x "Operações Café"); login sem `<form>` e com `autoComplete="off"` na senha.
- Testado: login em produção visto no navegador (computador e celular). Telas internas não vistas (exigem login).
- Publicado: nada; nenhum código alterado.
- Pendente: Gabriel escolher o que aplicar; ver telas internas logado.

### 2026-12-02 - Claude (skills de design)
- Pedido: "Usando a skill find skills, quero melhorar o design do meu site".
- Feito: busca no skills.sh; Gabriel escolheu e foram instaladas globalmente (em `~/.claude/skills`, só para o Claude Code): `frontend-design` (Anthropic), `web-design-guidelines` (Vercel), `ui-ux-pro-max` e `design-taste-frontend`.
- Testado: nada no projeto; nenhum arquivo do site foi alterado.
- Publicado: nada.
- Pendente: usar as skills para revisar/melhorar o site. Atenção: há uma revisão visual do Codex (2026-11-30) e a modernização visual do Claude (2026-11-23) em "Em andamento", não commitadas; combinar com o Gabriel antes de mexer em `index.css`/`web/`.

### 2026-12-01 - Codex (publicação do Assistente)
- Pedido: “Pode fazer”, em resposta à validação com dados reais e publicação da primeira versão.
- Feito: commit isolado 6777de4 com oito arquivos da função, preservando as mudanças locais de outras tarefas. Push na master e deploy GitHub Pages 46743398194 concluídos; bundle público index-DkhLvz0Y.js contém os três atalhos e o link de Cobranças.
- Testado: typecheck, build web e quatro testes de API/Notas por fornecedor no checkout isolado. Cópia real somente leitura sincronizada até 13/11: para Villa MG, ALCA 726,5 sacas e três notas, confirmado por SQL; Prime Coffee MG retornou 102 notas no método reaproveitado. O mês completo não foi validado em produção.
- Pendente: entrar no site e conferir ALCA, Prime Coffee e Uni Grão ES com novembro completo. O checkout isolado segue anexado porque a ferramenta de arquivamento identificou-o como checkout primário da tarefa.

### 2026-12-01 - Codex (três consultas sem IA no Assistente)
- Pedido: “Pode fazer”, autorizando a primeira entrega proposta de fechamento e sacas por cliente/fornecedor, com atalho em Cobranças.
- Feito: filtros de mês e empresa ativa, identificação de cliente pela lista de cadastros, soma de operações de venda não canceladas, consulta de notas por fornecedor com filtro de unidade e conferência de vendas sem cobrança vinculada por cliente. Pendências e falta de tarifa ficam visíveis. Perguntas em formatos comuns preenchem os filtros. Resultados incluem registros e links de conferência.
- Testado: Chromium em dev com dados simulados em 1366 × 768, 1920 × 1080 e 390 × 844. Verificadas ambiguidade do cliente, cancelamento, exclusão de compra, mês vazio, seleção da unidade e separação nota a nota. As consultas foram testadas com chamada de IA bloqueada. Checagem de tipos, build web e 3 testes da API do Assistente passaram.
- Publicado: nada. Sem commit. Validação com dados reais de produção pendente.

### 2026-12-01 - Codex (proposta para o Assistente no site)
- Pedido: “Olhando o site como um todo, o que da pra fazer para esse agente ficar funcional e ajudar?”
- Feito: revisão das telas e dos alertas existentes e do caso de fechamento de novembro. Proposta prioriza fechamento, volumes por cliente e fornecedor, pendências e conciliações, com permissões e uso opcional de IA.
- Verificado: rotas e métodos no código e histórico da conferência de novembro. Sem alterações funcionais, testes novos, commit ou publicação.

### 2026-12-01 - Codex (consulta de sacas no Assistente)
- Pedido: verificar se a página do Assistente funciona para “quantas sacas fizemos pra tal cliente” e “quantas sacas pedimos de tal fornecedor durante o mes”.
- Feito: rastreado o fluxo do site até o contexto enviado à IA. O contexto contém totais agregados de sacas e cobranças em aberto sem quantidades por cliente. A pergunta não dispara consultas de notas, compras ou pedidos por fornecedor.
- Testado: site respondeu HTTP 200 na raiz. Os 3 testes de assistant-api.test.ts passaram com provedor simulado. Sem envio de perguntas em sessão autenticada de produção.
- Publicado: nenhuma alteração de código, commit ou publicação.

### 2026-12-01 - Claude (conferência do total de serviços de novembro)
- Pedido do Gabriel: "A soma de todos os serviços do mes de novembro deu um pouco mais de 1 milhão e 500 mil, essa conta ta certa?"
- Feito: só leitura no site via `window.operationsCafe` (`listOperations`, `listFiscalDocuments`, `listClientCharges`); não chamei `getOperationalIndicators` porque ela regrava tarifas. O card "Valor total dos serviços" soma `serviceAmountCents` das vendas ativas de todas as empresas (`appRepository.ts`, `getOperationalIndicators`).
- Resultado: 927 vendas, 297.564 sc, R$ 1.532.216,42 (média R$ 5,15/sc). Sem item duplicado, sem chave de acesso repetida, sem nota fora do mês, sacas × tarifa confere em todas. Cobrado: R$ 1.425.761,83, igual ao subtotal de serviços das cobranças de novembro não canceladas. Sem cobrança: R$ 106.454,59 (as notas da conferência anterior). Uma venda com valor zero (NF 862 KATUAI, sem tarifa). Notas de terceiros (EXTERNAL) somam R$ 461.172,08 do total.
- Publicado: nada.

### 2026-12-01 - Claude (conferência das cobranças de novembro)
- Pedido do Gabriel: "Fiz as cobranças dos clientes hoje, ficou alguma coisa sem cobrar?"
- Feito: só leitura no site (graobase.com.br, login do Gabriel), via `window.operationsCafe` (`listClientCharges`, `listOperations`, `listFiscalDocuments`). Não usei `findEligibleChargeOperations` porque ela regrava tarifas. 13 cobranças mensais (01 a 30/11) foram criadas em 01/12. Das 953 vendas de novembro, 927 estão ativas e 162 continuam `UNBILLED`, todas da Villa.
- Sem cobrança: VINICIUS DIAMANTE (mensal em outubro, nenhuma cobrança em novembro: 50 notas, 69 sc, R$ 346,45). UNI GRAO ES, semana de 02 a 06/11 sem cobrança (NF 883, 884, 885, 900, 904 e 905, R$ 9.000) e NF 985 de 27/11 lançada depois da cobrança de 21 a 27/11 (R$ 1.500). EDSON NF 2113 de 13/11 (R$ 1.600). ALCA NF 1912 de 04/11 (R$ 3.000; há uma cobrança paga de R$ 3.000 do mesmo dia, conferir se é outra nota), 2326, 2391 e 2392. EVANDRO, três notas pequenas (R$ 99,64). KATUAI paga nota por nota: 60 notas sem cobrança (R$ 74.472,70), e a NF 862 está sem tarifa. Notas de 30/11 de VALANI, PAULO BAIA e ALCA pertencem à semana que começa em 30/11.
- Gabriel respondeu que Vinicius, Alca, Evandro e Katuai pagam durante o mês, sem cobrança fechada (ver Decisões). Depois incluiu o Edson no mesmo caso e confirmou que a UNI GRAO ES é semanal. Único esquecimento: UNI GRAO ES, semana de 02 a 06/11 (NF 883, 884, 885, 900, 904 e 905, R$ 9.000) e NF 985 de 27/11 (R$ 1.500), lançada depois da cobrança de 21 a 27/11.
- Publicado: nada. Pendente: Gabriel cobrar essas notas da Uni Grão ES.

### 2026-11-30 - Codex (revisão visual do site em produção)
- Pedido do Gabriel: olhar o site inteiro e identificar mudanças como a do Dashboard. Naveguei pelos módulos da barra lateral, conferi seções abaixo da primeira tela nas páginas mais longas e abri Identidade visual sem salvar mudanças. No Resumo carregado, comparei 1366 × 768, 1920 × 1080 e 390 px de largura.
- Prioridades propostas: alertas do Resumo em blocos compactos com detalhes sob demanda e melhor posição dos gráficos, andamento e totais visíveis em Cobranças e Acertos, saldo antes do ajuste em Cafés armazenados e vencimentos mais acessíveis na Visão financeira. Usar as cores configuradas de cada marca. Nenhuma implementação iniciada.
- Histórico de Cobranças: abriu com um clique em três transições em produção. A lista concluiu o carregamento na verificação final. Outra consulta ainda carregava após a janela de observação de cerca de 5 s. Sem criação ou edição de registros, commit ou publicação.

### 2026-11-30 - Codex (publicação da modernização do GrãoBase)
- Gabriel autorizou commit e publicação após a revisão integrada. Commit `6299d07` enviado à `master` e `codex/central-server-neon`. Inclui só os 14 arquivos da rodada visual e instruções. Preservados ajustes locais de recibo, alterações mistas do registro e arquivos não rastreados.
- Validação: suíte da revisão integrada 408/408, build Vite web e checks de tipos do app, servidor e motor. GitHub Pages da master (`46518692080`) concluiu com sucesso. Site e navegador carregaram `index-BPQYtJnz.js` e `index-HoNZq4FU.css`, com os novos temas, layout de XML e Histórico. Railway permaneceu em `10db636`, `/health` ok e `/ready` com banco conectado. Sem instalador ou alteração de dados.
- Pendente: sessão de produção bloqueada no navegador; primeiro clique no Histórico só verificado em dev. Registro atualizado localmente, fora deste commit porque o arquivo tem anotações preexistentes de outras rodadas.

### 2026-11-30 - Codex (revisão integrada da modernização web)
- Revisei em dev com dados fictícios: Resumo com duas ou quatro colunas, troca Villa/Grão, notas, confirmações, vencimentos, Histórico e resultado de lote XML. Listas preenchidas sem rolagem lateral nas larguras de 390, 1366 e 1920 px.
- Reproduzi clique perdido logo após navegar em Cobranças e Notas. A barra Nesta página tem espaço reservado que antes podia ser aplicado 150 ms depois. Em `web/sitePage.ts`, atualização passou para o próximo quadro do navegador, agrupando chamadas repetidas. Depois da mudança, Histórico e Lançamento manual abriram no primeiro clique em cinco transições cada. O cenário de produção ainda não foi testado.
- Build Vite web em diretório temporário (aviso de tamanho do JS), typecheck do app, ESLint do novo ajuste e `git diff --check` passaram. Primeira suíte marcou 407/408: um teste de cobrança excedeu 5 s e o Windows bloqueou o SQLite temporário na limpeza. Repetição com até quatro workers e timeout de 12 s: 408/408, 75 arquivos aprovados. Não foram alterados os testes nem a configuração da suíte.
- Nenhum commit ou publicação. Alterações preexistentes em recibo no repositório e no teste foram preservadas.

### 2026-11-30 - Codex (resultado e pendências de lotes XML)
- Feito: resultado, arquivos adiados, pendências e histórico de lotes usam cartões rotulados em telas estreitas e tabelas nas largas. Chaves, nomes e mensagens quebram dentro das células. Os campos de associação e as ações ocupam a largura do cartão; as sugestões podem abrir sem recorte.
- Dev: lote de dois XMLs válidos e um inválido, com uma nota adiada e uma pendência simulada na base isolada. Conferi a reabertura pelo histórico, a busca e seleção do cliente (Salvar habilitou) e a restauração do arquivo adiado (três resultados ativos). As quatro listas couberam sem rolagem horizontal em 320, 390, 910, 1366 e 1920 px. TypeScript, ESLint direcionado ao componente de histórico e `git diff --check` passaram. Resultado validado até revisão, sem lançamento definitivo. Fixtures em `tmp/engine-local/`, fora do Git. Sem commit ou publicação.

### 2026-11-30 - Codex (fila e prévia da importação de XML)
- Feito: fila, dados extraídos e classificação ocupam uma, duas ou três colunas de acordo com a área útil. Em painéis estreitos, a ação de ignorar desce para preservar o nome e o status. Emitente, destinatário e chave de 44 dígitos ficam legíveis. A revisão da fila vira cartões rotulados em janelas estreitas. Seleção da fila e da revisão anunciada pelo estado pressionado. CSS web, sem mudança nas regras de importação.
- Dev: XML fictício com chave inválida e depois válida. Conferidas fila e prévia em 320, 390, 910, 1366 e 1920 px sem rolagem lateral nos painéis e na revisão. Conferido ignorar/voltar à fila e a largura completa da chave em 390 px. Sem lançamento de nota pelo navegador. TypeScript, diff check e 44 testes de XML passaram. Lint do componente aponta o parâmetro preexistente `vulpeScan` sem uso. Fixture em `tmp/engine-local/nota-layout-xml-dev.xml`, fora do Git. Sem commit ou publicação.

### 2026-11-30 - Codex (Histórico de Cobranças responsivo)
- Feito: abas quebram linha em telas estreitas, pesquisa usa toda a largura e a lista vira cartões quando o espaço disponível fica abaixo de 930 px. Cliente, valores, situação, ações e totais continuam disponíveis. A lista começa a carregar junto das consultas iniciais e a tela distingue carregamento, erro e filtro sem resultado. Regras de cobrança e documentos preservadas.
- Dev: duas cobranças fictícias verificadas em 320, 390, 910, 1366 e 1920 px, sem rolagem lateral da lista ou das abas. Pesquisa filtrou de duas para uma, Limpar restaurou duas, e o menu abriu preservando a exclusão desabilitada. Histórico abriu com um clique nas cinco transições testadas; o comportamento intermitente ainda não foi reavaliado com rede e dados reais. TypeScript e diff check passaram; ESLint sem erros, com o aviso anterior sobre dependência de findOperationsForRange. Sem commit ou publicação.

### 2026-11-30 - Codex (próximos vencimentos no celular)
- Feito: tabela financeira vira cartões abaixo de 960 px de área útil. Preserva os nove campos, cabeçalhos para leitores de tela, botões de toque e totais rotulados. Em telas largas mantém a tabela. Aplicação restrita ao DataTable de vencimentos que ativa o layout responsivo.
- Dev: duas contas fictícias verificadas em 320, 390, 910, 1366 e 1920 px, sem rolagem lateral na lista. Em 390 px, menu aberto exibiu as cinco ações com altura de 44 px e a largura permaneceu 309 px. Confirmados Valor final, Pago e Saldo no rodapé. TypeScript, ESLint direcionado e `git diff --check` passaram. Nenhum commit ou publicação.

### 2026-11-30 - Codex (legibilidade da lista de notas em janelas menores)
- Pedido: corrigir texto sobreposto, rótulos fora dos botões e melhorar a leitura no celular na lista de notas de Lançamento manual.
- Feito: o CSS web usa a largura da lista para alternar entre tabela e cartões (até 930 px disponíveis). Botões de ordenação ocupam colunas flexíveis, com rótulos que quebram dentro do botão. Campos longos quebram dentro dos cartões, e ações têm altura mínima para toque. A tabela de notas em tela larga ganhou espaço na coluna Ações. O mesmo gatilho de largura vale para os cartões de confirmação.
- Dev: nota fictícia com nome longo e valor alto conferida em 320, 390, 910, 1100, 1366 e 1920 px. Sem sobreposição no cabeçalho, texto exterior aos botões ou rolagem horizontal na lista observada. Na largura do print, alternância A–Z/Z–A e abertura do menu de ações conferidas. Corrigido o papel do parceiro fictício só na base dev para exibir o nome. Sem commit ou publicação.

### 2026-11-30 - Codex (segundo bloco visual, listas responsivas)
- Feito: notas cadastradas e confirmações viram cartões com rótulos e ações no celular. Notas mantêm os botões de ordenação. Totais exibem os rótulos das colunas quando reorganizados. Em notebook, grades de notas e confirmações e tabela de vencimentos usam colunas mais compactas. Ações do financeiro ajustadas para caber com menu aberto ou fechado.
- Dev: base isolada carregada com nota, confirmação e conta fictícias de valor alto e nome longo. Em 390 px, nota em 319 px e confirmação em 349 px, ambas sem rolagem horizontal da lista. Confirmada a troca de direção da ordenação da nota. Em 1366 × 768 e 1920 × 1080, a tabela financeira preenchida coube em 1005 e 1505 px, respectivamente, com menu aberto e fechado. Confirmações conferidas nas duas larguras. TypeScript, ESLint dos arquivos deste bloco e `git diff --check` passaram. Fixture local em `tmp/engine-local/seed-responsive.cjs`, fora do Git.
- Pendente: abertura imediata do Histórico de Cobranças apresentou resultado intermitente em dev. A origem ainda não foi isolada e o fluxo não foi alterado. Financeiro no celular ainda usa rolagem horizontal. Nenhum commit ou publicação.

### 2026-11-30 - Codex (primeiro bloco da modernização visual web)
- Feito: Resumo com cabeçalho e datas juntos no notebook, cartões que usam as três cores da organização e duas colunas no celular. Notas e Cobranças com cabeçalhos mais compactos. Regras por saca e de entrada com colunas mais estreitas no notebook. CSS restrito ao site; nenhum fluxo de negócio alterado.
- Dev: Vite em 5175 e motor local em 4790, com SQLite novo temporário e central simulado. Validado em 1366 × 768, 1366 × 660, 1920 × 1080 e 390 px. Os cartões terminaram perto de 504 px de altura em 1366 × 660. As tabelas de regras vazias ajustaram as nove colunas ao espaço disponível; falta conferência com linhas preenchidas. Conferidas as abas de Notas e Cobranças e a navegação via teclado em Sacas vendidas.
- Tema: troca entre Villa MG e Grão MG conferida no seletor. Tema personalizado conferido no Resumo com três valores temporários gravados somente no banco dev e restaurados depois. A visita ao editor de cores foi feita; a automação de preenchimento do seletor nativo não confirmou o fluxo de salvar uma cor nova pela interface.
- Checagens: TypeScript do renderer e `git diff --check` passaram. ESLint apontou imports e estados não usados na extração de `OperationsPage.tsx` e aviso de dependência em Cobranças. As alterações do Codex nessas duas telas foram somente classes CSS.
- Commit e publicação: nenhum.

### 2026-11-30 - Codex (auditoria visual e funcional do GrãoBase)
- Pedido: percorrer as páginas e conferir os controles, considerando 1920 × 1080 e 1366 × 768, sem criar registros nem implementar alterações.
- Feito: em Villa MG, percorri as 24 telas acessíveis pelo menu e identifiquei Backups oculto na interface web. Conferi a navegação nas duas larguras, algumas telas a 390 px e o Resumo em 1366 × 660 de área útil. Conferi a busca Ir para, abas de notas, confirmações, cadastros, repasses, cobranças, acertos e contas a pagar, e abri o detalhe de cobrança existente sem gerar documentos.
- Achados: em 1366 px, tabelas de regras comerciais e de entrada excederam a área interna em 262 px e a da visão financeira em 175 px. A 390 px, listas de Notas, Confirmações, Regras por saca e Visão financeira dependeram de rolagem interna. No Resumo a 1366 × 660, o topo e as cotações ocuparam 121 px e o filtro terminou a 408 px. O Histórico de Cobranças em algumas entradas abriu no segundo clique, depois do carregamento; causa não verificada.
- Pendente: proposta de dar mais destaque aos indicadores do Resumo, compactar barras e filtros, proteger colunas e ações essenciais e padronizar os estados de carregamento. Nenhuma ação de gravação, exportação ou emissão foi executada. Nenhuma alteração de código ou publicação.

### 2026-11-30 - Codex (direção visual do GrãoBase)
- Pedido: modernizar o visual do GrãoBase com inspiração no CSS do Hall da Fama do Horriver Plate, considerando notebooks, PCs e uso ocasional no celular.
- Feito: referência visual conferida no navegador, CSS web e registro da modernização existente revisados. Proposta de usar a hierarquia dos títulos e cartões da referência no Resumo, com maior densidade em Notas e operações e Cobranças. Considerar 1366 × 768 como referência de notebook, além de desktop e celular.
- Pendente: validar as telas internas com sessão autenticada antes de definir os detalhes da prévia. Código e publicação sem mudanças nesta avaliação.

### 2026-11-27 13:40 - Claude (Recibos de pagamento: vendedor errado em nota de entrada própria)
- Pedido: em Recibos de pagamento > "Nós pagamos" (Grão SP, NF 1408), "era pra aparecer o nome da empresa de quem a Grão está comprando mas está aparecendo Grão e Grão".
- Causa: a NF 1408 é nota de entrada emitida pela própria Grão SP; o XML tem a Grão como emitente e o vendedor como destinatário. A lista e o recibo sempre usavam o emitente como vendedor.
- Feito: `appRepository.ts` (`listInvoiceReceiptInvoices` e `getInvoiceReceiptDraft`): em nota de entrada cujo emitente é a empresa em operação, vendedor = destinatário e comprador = empresa. Teste novo em `tests/invoice-receipt.test.ts`.
- Testado: `tsc --noEmit` e `vitest run tests/invoice-receipt.test.ts` (3 passam). Não conferido no site.
- Publicado: não (sem commit; aguardando o Gabriel).

### 2026-11-27 - Claude (cancelamento da NF 963 Villa ES não entrou)
- Causa: a Vulpe grava o evento em `Emitido/AAAAMM/NFe/` com nome pelo MINUTO (`MMDDAAHHmm-eve.xml`). A 963 e a 964 foram canceladas às 18:19 de 26/11, e o arquivo da 964 sobrescreveu o da 963. O coletor só lê `-eve.xml`. O evento completo existe com nome único em `C:\Vulpe\NFe\VILLA_COFFEE\Evento\AAAAMM\Evento\Cancelamento\110111<chave>01-procEventoNFe.xml`.
- Varredura dos 64 cancelamentos de 2026 nessa pasta, comparados com o sistema: além da 963, as NFs 230, 303, 304 e 338 (THADEU NOTAS, jun-jul) estão canceladas na Vulpe (cStat 135) e ativas no sistema, todas UNBILLED. A 963 é do DUDU (R$ 2.500 de serviço).
- Copiei os 5 `procEventoNFe.xml` para `Área de Trabalho\Cancelamentos Villa ES` para o Gabriel importar em Importar XMLs. Correção definitiva sugerida: o coletor passar a ler também `Evento\...\Cancelamento\*-procEventoNFe.xml`.
- Correção feita no commit 32df5ac (local, não publicado): `isCandidateFileName` em `collector/main.cjs` aceita `-procEventoNFe.xml`, e o filtro da busca local em `handlers.ts` também. Teste novo em `tests/collector-candidates.test.ts`. Versão 1.1.75. Testado com `C:\Vulpe\NFe` deste PC: 137 procEventoNFe, 64 cancelamentos válidos, a 963 é reconhecida. Os 399 testes e o tsc passaram. `output/collector/ColetorGraoBase-1.1.75-portable.exe` gerado.
- Publicado com o ok do Gabriel: release `v1.1.75` criada pela API no repositório de releases. O `collector:publish` exige que a release já exista e não a cria. O `.exe` e o `.sha256` (`c6a78173…`) foram enviados e o download responde. `master` foi para 32df5ac; o Pages não rodou porque só mudou coletor/electron. Às 09:43 os dois coletores estavam na 1.1.74. A próxima checagem automática é por volta das 10:10, e só acha a 1.1.75 depois que o Railway implantar o novo `package.json`. Conferir no monitor depois disso.
- O Gabriel importou os 5 XMLs. Conferido: as NFs 230, 303, 304, 338 e 963 estão CANCELED, cada uma com o evento e o protocolo da Sefaz. Nesse momento os coletores ainda estavam na 1.1.74; a troca para a 1.1.75 não foi confirmada.
- Antes da publicação: `npm run collector:publish` (release v1.1.75), depois push para `master`, para o manifesto anunciar a 1.1.75. Os coletores se atualizam sozinhos em até 1 h. Na Villa, o envio automático pega cancelamentos do mês atual e do anterior (monthsBack). Os antigos (230, 303, 304, 338) entram por "Enviar notas do período" ou pela importação manual da pasta da Área de Trabalho.
- 27/11 (11:00): fila de Importar XMLs ordenada por empresa e número (pedido do Gabriel). Nova `sortXmlQueueByCompanyAndNumber` em `src/renderer/pages/operations/xmlPreview.ts`, chamada em `inspectSelectedXmlFiles` (OperationsPage.tsx). Ordem: Villa MG, Villa ES, Villa SP, Grão MG, Grão SP (marca pelo nome VILLA/GRAO, UF pelo `state` da empresa), depois terceiros, e arquivos com erro no fim. Dentro de cada empresa, do menor número para o maior. Empresa = emitente própria, senão destinatária própria. Teste novo em `tests/xml-preview.test.ts`, tsc ok. Publicado com o ok do Gabriel: commit 4edfd82 em `master` e `codex/central-server-neon`, 400 testes passaram, Pages de master com sucesso (o run do branch codex falha, como de costume), e o bundle do site (`index-BFbJ0X56.js`) já tem a ordenação. A fila no site ainda não foi conferida.
- 27/11 (15:50): PDF da cobrança da VALANI (21/11 a 27/11) mostrava notas pagas de semanas anteriores na seção 'Notas já pagas no período (informativo)'. Causa: as cobranças relacionadas eram escolhidas por período que ENCOSTA no da cobrança; a paga de 15/11 a 21/11 divide o dia 21. Correção: só entram cobranças (pagas ou abertas) com o período DENTRO do período desta. Arquivos: `server/src/chargeManagement.ts` (relatedDetails, usado pelo site) e `electron/main/services/appRepository.ts` (listRelated*ChargeDetailsForDocuments). tsc ok, testes de cobrança (38) ok. Atenção: `appRepository.ts` tem também mudanças de OUTRA sessão (recibo de notas: listInvoiceReceiptInvoices/getInvoiceReceiptDraft + tests/invoice-receipt.test.ts), que não são minhas. Publicado com o ok do Gabriel: commit 55be545 (só o meu trecho do appRepository; as mudanças da outra sessão de recibo seguem sem commit), 401 testes ok, Railway em 55be545 às 15:51. Conferido pela API do site: a imagem da cobrança VALANI 21/11 a 27/11 lista só as 8 notas dela (149, 150, 424, 965, 966, 967, 998, 999), sem notas pagas; o PDF foi gerado (663 KB) mas o texto não foi lido.
- 27/11 (16:20): atalho em Cobranças > Gerar planilha da cobrança: ao escolher um cliente com cobrança já gerada que toca o período (não cancelada/substituída), aparece o aviso com período, total e situação e o botão 'Abrir cobrança já gerada' (chama `openCharge`, que carrega a cobrança e mostra Salvar PDF / Salvar imagem). `existingClientCharges` em ChargesPage.tsx, CSS `.charge-existing-note` no fim de index.css. Publicado com o ok do Gabriel (5c72a05). O primeiro envio saiu com a validação de data sem os \d (o script node que editou o arquivo comeu as barras), e o aviso nunca aparecia; corrigido em ff2a80e. Conferido no site: VALANI com período 01/11 a 27/11 mostra 4 botões 'Abrir cobrança já gerada'; o primeiro abre 'VALANI - 21/11/2026 a 27/11/2026' com Salvar PDF / Salvar imagem.
- 27/11 (16:40): triangulação LEO ES (fornecedor, empresas Futura matriz/filial e Grão Forte) -> PRIMAVERA (cliente VALANI). Diagnóstico: NFs 999, 998, 986 da Futura entraram trianguladas (venda VALANI + compra LEO, own Villa MG) e aparecem no acerto de entrada do LEO (7 operações em nov: essas 3 + 4 entradas diretas na Villa ES). As NFs 399 (18/11), 403 (19/11) e 424 (26/11) da Grão Forte (53015290000103) entraram como nota TERCEIRIZADA: own = empresa TERC-XML 'GRAO FORTE' (73a94b63…ea36, criada na importação da 399), sem perna de compra. Pela regra de 30/09 (commit 8db9006, teste 'keeps an existing third-party issuer billing-only'), nota terceirizada nunca vira triangulada, nem na importação nem no completeKnownSupplierTriangulations do acerto. Hoje a Grão Forte está ligada só ao LEO (sem duplicata de CNPJ); na importação o sistema não achou o fornecedor pelo CNPJ, causa provável: vínculo feito depois. Com o ok do Gabriel ('Sim, completar'), as 3 notas foram completadas pelo site com `completeFiscalDocumentTriangulation(id, { secondaryResponsiblePartnerId: LEO })`: cada uma ganhou a compra do LEO (450 sc x R$ 1,50 = R$ 675,00, CONFIRMED, UNSETTLED, own = TERC Grão Forte). As vendas da VALANI ficaram iguais (BILLED, R$ 1.800,00 cada) e os totais das cobranças da VALANI de novembro não mudaram. Acerto do LEO em 01/11 a 27/11 passou de 7 para 10 operações. A regra de 30/09 continua (código não mudou).
- 27/11 (17:00): Acertos de entrada > Notas de entrada no período ficou mais legível (pedido do Gabriel). Coluna 'Emitente e destinatário' em duas linhas curtas 'De' / 'Para' (empresa própria pelo nome curto do cadastro; as outras pelo nome do XML sem LTDA/EIRELI/S/A/ME/EPP, '&amp;' decodificado, reticências com o nome completo no title) e etiqueta 'Triangulada' quando nenhum lado é empresa própria. Tirado o texto repetido 'R$ X x NF N' da coluna Valor. Grade mais larga para a coluna da empresa. `operationParties`, `decodeXmlEntities`, `shortCompanyName` em PurchaseSettlementsPage.tsx; CSS `.purchase-parties` no fim de index.css. tsc ok. Publicado com o ok do Gabriel (27b7bcb). Conferido no site: LEO ES em 01/11 a 27/11 lista 10 notas com De/Para; as 6 Futura/Grão Forte -> Primavera (986, 399, 403, 998, 999, 424) com a etiqueta Triangulada.
- 27/11 (17:45): card 'Notas de entrada no período' tinha rolagem lateral no PC: a regra geral `.table-row` (min-width: 1060px) valia também aqui (cobranças já tinha a exceção para `.charge-operation-grid`). Correção no fim de index.css: `.charges-column .table-head/.table-row.purchase-operation-grid { min-width: 0 }` e coluna da empresa `minmax(0, 2fr)`. Medido no site com tela de 1920px (CSS injetado): antes 1060px de linha num card de 868px; depois 868 = 868, coluna Status visível. Publicado com o ok do Gabriel (72b8a34); CSS novo (index-DfChsw5W.css) no ar às 16:45.
- 27/11 (17:55): mesma rolagem lateral em Cobranças, nas tabelas `.charge-diagnostics` ('Operações encontradas fora da cobrança atual' e 'Notas pagas no período', grade `.charge-diagnostic-grid`): herdavam min-width 1060px num card de 834px. Correção no fim de index.css: min-width 0 e colunas de texto `minmax(0, …fr)` (6 colunas; 5 na `.charge-diagnostic-table`). Medido no site (BRUNO MAIS BRASIL, out/2026, tela 1920px, CSS injetado): nenhuma tabela passa da largura; 'Status e motivo' visível. Publicado com o ok do Gabriel (bf14e34); CSS novo (index-Bji0HV3o.css) no ar às 16:50.
- 27/11 (18:10): notas que ficam para trás na cobrança (pedido do Gabriel). Caso: UNI GRAO ES, cobrança de 21/11 a 27/11 gerada na sexta às 15:32 e NF 985 (27/11, R$ 1.500,00) emitida às 17:10, que não entraria na semana seguinte (28/11 a 04/12). Agora `findOperationsForRange` (ChargesPage.tsx) também busca as notas sem cobrança entre o início da última cobrança do cliente (não cancelada/substituída, início antes do período novo) e a véspera do período novo, junta na lista, já deixa marcadas e mostra a etiqueta 'Ficou da cobrança anterior' (estado `leftoverOperationIds`, função `dayBefore`, CSS `.charge-leftover-tag`). Só tela; criar a cobrança não confere a data da nota. Vale para todos os clientes. Simulado no site com a UNI GRAO ES: acha só a NF 985. tsc ok. Publicado com o ok do Gabriel (bc09b05), bundle index-DceO16Fw.js no ar às 18:03. Tela não conferida pelo assistente: a sessão do painel estava bloqueada.
- 30/11 (09:30): atalho 'cobranças já geradas' em Cobranças > Gerar redesenhado (pedido do Gabriel; ALCA tinha 17 cobranças em novembro e os botões grandes 'Abrir cobrança já gerada' ocupavam a tela toda). Agora é um painel compacto (`.charge-existing-panel`): título com 'N em aberto · N paga(s)', cartões em grade com período, total (e 'aberto R$ X' se pago em parte), etiqueta de situação colorida (paga verde, emitida bege, vencida vermelha) e botão 'Abrir' pequeno. Em aberto sempre visíveis; pagas recolhidas em 'Ver as N cobranças pagas' quando passam de 3. JSX em ChargesPage.tsx; CSS no lugar do antigo `.charge-existing-note`. tsc ok. Prévia em HTML estático com os dados da ALCA do print (site no painel estava deslogado). Publicado com o ok do Gabriel (874d1fe), bundle index-D-UF8bXC.js no ar às 09:21; tela publicada não conferida pelo assistente.
- 30/11 (09:40): Cobranças > 'Notas pagas no período' ordenada por data da nota crescente e, no mesmo dia, pelo número da nota crescente (pedido do Gabriel). `paidOperations` em ChargesPage.tsx com `.sort` (operationDate, depois documentNumber numérico via `noteNumberOf`). tsc ok. Não conferido na tela (site do painel deslogado). Publicado com o ok do Gabriel (cb3a93b), bundle index-CD-rfTxu.js no ar às 09:42.
- 30/11 (10:30): importação das entradas da GRÃO & GRÃO SP (pedido do Gabriel): zip DownloadsXML_Bom_do_Graos_por_mes_2026.zip com 2.056 XMLs (jan a nov/2026, R$ 1.438.565.462,60, igual à imagem do Gabriel), todos BOM DO GRAOS (63944602000117) -> Grão & Grão SP (16594876000496, entidade 44444444-…-442), autorizados. 60 já estavam no sistema (agosto, fornecedor ENTRADAS SP 8ca6109c-…, INTERNAL), não duplicam (chave). Fornecedor escolhido: ENTRADAS SP. Como o site do painel não lê arquivos locais, montei: servidor estático só leitura (scratchpadscriptsservir-xml.cjs, porta 5178, CORS para graobase e localhost:5173) e o site do projeto rodando em http://localhost:5173 apontando para o servidor real (VITE_API_URL Railway; a API já aceita a origem localhost:5173). Configs 'xml-grao-sp' e 'app-web-prod' em .claude/launch.json. Aguardando o Gabriel logar em localhost:5173 para importar em lotes de 100.
- 30/11 (11:00): importação feita pela aba http://localhost:5173 (logada pelo Gabriel), mesmo caminho da tela (registerDroppedXmlFiles, inspectXmlFiles, createXmlImportDraft com own Grão SP 44444444-…-442, ENTRADAS SP, PURCHASE, INTERNAL, addXmlImportFiles, validateXmlImportJob, executeXmlImportJob), 22 lotes de até 100, separados por produto (productId do job: Cafe Arabica 77777777-…-7711 para 1.416 notas, Cafe Conilon …-7712 para 640). Sem apelido de produto para 'CAFE EM GRAO CRU ARABICA/CONILON' na org 22, o produto vem do job. Resultado: 2.051 arquivos, 0 erros, 1.992 operações novas (60 notas de agosto já existiam e só foram completadas). Conferido: 2.056 notas da Bom do Grãos na Grão SP, chaves únicas, nenhuma faltando, total R$ 1.438.565.462,60 e meses iguais à imagem; operação de exemplo NF 27 = PURCHASE INTERNAL CONFIRMED Cafe Arabica 500 sc, R$ 0,01/saca (regra de entrada existente, igual às 60 antigas). PENDENTE: 5 notas do lote de teste (NF 22 a 26, jan/2026) entraram sem produto (job sem productId), PENDING com pendência, sem operação; criar apelido não corrige item já gravado. Com o ok do Gabriel ('Sim, refazer as 5'), as 5 foram excluídas (estavam PENDING, sem operação) e importadas de novo com Cafe Arabica: 5 importadas, 5 operações. Conferência final: 2.056 notas CONFIRMED, chaves únicas, R$ 1.438.565.462,60; 2.057 operações de compra da ENTRADAS SP na Grão SP (uma nota tem 2 itens), 1.031.310,28 sacas. Achado ANTIGO (anterior a hoje): 20 notas de agosto (NF 3610 a 3619 e 3666 a 3675, 03 e 04/08) são CONILON no XML mas estão com produto Cafe Arabica (7711); não acertadas nem cobradas. Com o ok do Gabriel ('Sim, pode'), as 20 foram excluídas e importadas de novo com Cafe Conilon (7712): 20 importadas, 20 operações, 0 erros. Conferência final: 2.056 notas CONFIRMED, chaves únicas, R$ 1.438.565.462,60, 2.057 operações (Arábica 1.417, Conilon 640), 1.031.310,28 sacas. Servidores locais desligados; config 'xml-grao-sp' removida do launch.json, 'app-web-prod' (site local apontando para o servidor real, porta 5173) mantida. XMLs extraídos ficam em scratchpadentradas-grao-sp.
- 30/11 (11:40): Gabriel pediu a regra de entrada ENTRADAS SP para R$ 0,50/saca. Regra atual única: 8659b4e7-… (org 22, INTERNAL, PER_SACK, R$ 0,01, desde 1900-01-01). Mudar a regra não recalculava compras já lançadas (não existe recálculo em lote de compra; o acerto usa o valor gravado). Correção: `repriceOpenPurchaseOperations(businessPartnerId)` em appRepository.ts, chamado ao criar, editar, excluir, ativar ou desativar regra de entrada; recalcula compras DRAFT/CONFIRMED, UNSETTLED, sem valor manual, quando acha regra (sem regra ou empate mantém o valor) e grava operation_rate_history. Teste novo em tests/accounts-payable.test.ts. tsc ok, 402 testes ok. Publicado com o ok do Gabriel (5f3d5b5, só os trechos meus do appRepository; os da outra sessão de recibo continuam sem commit), Railway em 5f3d5b5 às 11:28. Regra mudada para R$ 0,50 pela aba localhost:5173: as 2.057 compras da Grão SP ficaram a R$ 0,50, total R$ 515.655,14; as 20 outras da ENTRADAS SP (EXTERNAL, Villa MG e Grão MG, R$ 0) não mudaram. 2.057 = 2.056 notas + 1 (NF 6346 tem 2 itens).
- 30/11 (12:00): nome do arquivo da cobrança com o mês (pedido do Gabriel). Período do dia 1 ao último dia do mesmo mês vira 'Cliente Novembro 2026.pdf/.png' (também 'Cliente Novembro 2026 - versao parceiro'); outros períodos continuam 'dd-mm-aaaa a dd-mm-aaaa'. Função nova `chargePeriodFileLabel` em electron/main/services/chargePeriodFileLabel.ts, usada por `buildChargeExportFileName` (handlers.ts; removida a `formatDayMonth`). Teste novo tests/charge-period-file-label.test.ts (meses, fevereiro bissexto, semanal, mês incompleto, dois meses). tsc (app e engine) ok. Publicado com o ok do Gabriel (908a2c0), Railway em 908a2c0 às 12:13. Nome novo não conferido num download real.
- 30/11 (12:20): a pedido do Gabriel, renomeados os 9 PDFs de novembro do mês inteiro em Área de Trabalhontrole de vendasClientes ('X 01-11-2026 a 30-11-2026.pdf' -> 'X Novembro 2026.pdf'): ABC, Cafeeira Araujo, Cafeina, Capixaba, Correios, Daniel, Diego Parana, Dudu, Finamore. Os semanais de novembro (Paulo Baia, UNI Grao ES, Valani) e os meses antigos não foram mexidos.
- 30/11 (13:00): busca da Vulpe marca sozinha 'Não cadastrar esta nota nem mostrar novamente' para notas que não vão para a planilha (pedido do Gabriel; mesmas regras de motivoDeExclusao do app de conferência). `xmlSkipReason` em src/renderer/pages/operations/xmlPreview.ts: ACRESCIMO quando o PRODUTO tem ACRESCIMO DE VALOR/PESO ou COMPLEMENTO DE VALOR (a natureza não decide: NF 2448 Diamante, natureza ACRESCIMO DE PESO com café, continua); PRODUTOR quando a natureza tem PRODUTOR, emitente CPF, ou destinatário CPF com CFOP 1101/1102 ou FUNRURAL na informação complementar. `inspectSelectedXmlFiles(..., autoSkipNonBillable)` só na busca da Vulpe; a tela mostra o motivo embaixo da caixa e a mensagem conta quantas vieram marcadas. Testes novos em tests/xml-preview.test.ts; tsc ok. Publicado com o ok do Gabriel (86ccd11, sem o trecho web-operations-page do Codex), bundle index-DRVuEsyq.js no ar às 13:15; não conferido numa busca real. Notas já ignoradas ficam SKIPPED (xml_import_files) e o arquivo do coletor fica IGNORED. INCOFEX: excluir a nota já lançada tira do cliente e ela não volta à busca (arquivo do coletor fica IMPORTED; mesmo hash é reaproveitado). Levantamento INCOFEX (82a922a6-…): 58 notas, 18 de compra de produtor (Villa MG, natureza COMPRA PARA COMERCIALIZACAO, CFOP 1102, destinatário CPF), de 19 a 26/10/2026: NFs 1582, 1583, 1586, 1595, 1596, 1636, 1692, 1697, 1699, 1700, 1701, 1702, 1703 (cancelada), 1711, 1712, 1713, 1715, 1716; todas com operação de venda UNBILLED (nenhuma em cobrança), R$ 7.851,71 de serviço no total. Com o ok do Gabriel ('Sim, excluir as 18') as 18 foram excluídas (conferido número, responsável INCOFEX e sem cobrança antes de cada uma; a página recarregou no meio por HMR, provavelmente edição do Codex, e terminei as 13 restantes). INCOFEX ficou com 40 notas, nenhuma de produtor. Aviso do Gabriel: o Codex está mexendo só no visual (OperationsPage.tsx tem a classe web-operations-page dele; não commitar trechos dele).
- 30/11 (13:35): linha 'Total · N linhas' das tabelas do site (web/siteTables.ts, montada automaticamente) não somava a coluna Valor de 'Notas pagas no período' porque a célula tem o valor em <strong> e um <small> 'R$ X x NF N' junto. `divGrids` agora lê o <strong> filho direto quando existe (vale para todas as tabelas em grade). Arquivo também tem mudanças do Codex (responsiveCards/data-label), que ficaram de fora. Publicado com o ok do Gabriel (5e60552), bundle index-BTIgkhUo.js no ar às 13:35; não conferido na tela.
- 30/11 (13:55): PDF da confirmação de negócio com área de assinatura maior (pedido do Gabriel: o carimbo da assinatura digital não cabia e encostava nos textos). dealConfirmationFiles.ts: constantes SIGNATURE_BOX_HEIGHT = 120 (era 70) e SIGNATURE_LINE_OFFSET = 90; título 'Assinatura' pequeno no canto, ~72 pt livres acima da linha (antes ~26), nome e papel abaixo da linha. Vale para o modelo compacto (1 página, até 6 itens) e o paginado (site usa buildConfirmationPdf em server/src/confirmationManagement.ts). Regra de 1 página mantida: medido o espaço livre no pé da página (pior caso 4 itens longos sobrava ~181 pt; com +50 pt de assinatura continua cabendo); teste de 1 página agora com 6 itens longos. 31 testes de confirmação ok, tsc (app e server) ok. Prévia: outputs/previa-confirmacao-assinatura-maior.pdf (dados de teste). Publicado com o ok do Gabriel (609d2e4), Railway em 609d2e4 às 13:57.
- 30/11 (14:40): NOSSAS VENDAS (38b11437-…): a prévia de novembro (2 notas, R$ 10.699,00) desconta R$ 8.010,21 = restante do adiantamento de R$ 53.200,00 de 20/10 (outubro 01/10 a 31/10 usou R$ 45.189,79; cobrança e838532b PAID). Na conta-corrente ainda há, sem uso: adiantamento de 30/10 R$ 106.400,00 e acréscimos de 20/10 e 30/10 de R$ 53.200,00 cada (Gabriel: estão certos, deixar). Pedido: na próxima planilha a observação do ajuste dizer que é o restante da última. `applyCredit` (appRepository.ts) agora junta às notas do lançamento 'Restante da cobrança de dd/mm/aaaa a dd/mm/aaaa (adiantamento de R$ X de dd/mm/aaaa)' quando o mesmo lançamento já tem alocação ativa em outra cobrança não cancelada/substituída (`ledgerEntryRemainderNote`). Vale para a prévia interna e para a cobrança definitiva (as duas usam applyChargeCredit pelo motor). server/src/chargeManagement.ts (rotas manage) não alterado. Teste novo em tests/client-charges-ledger.test.ts; 408 testes ok. Publicado com o ok do Gabriel (10db636, só os meus trechos do appRepository; os da outra sessão de recibo seguem sem commit), Railway em 10db636 às 14:33.
- 30/11 (16:25): (pedido do Gabriel, depois desistiu) detalhar o aviso 'mudou no sistema' do app de conferência: feito e DESFEITO, servidor.cjs restaurado igual ao backup, app não reiniciado. Conferido antes: assinatura da análise e do /novidades batem (DANIEL 8:d7ebb103c362).- 30/11 (16:30): linha de total das tabelas do site (web/siteTables.ts) soma as sacas de coluna que não é de valor mas traz 'N sacas' no texto em ≥80% das linhas (ex.: 'Operacao' da tabela 'Selecione as notas da cobrança': '332 sacas · R$ 4,50/saca'); mostra 'X sacas'. Grid ganhou `details` (texto completo da célula) e `sacksTotal`. Publicado com o ok do Gabriel (1e29799; commit montado a partir do HEAD só com o meu trecho, as mudanças do Codex em siteTables.ts — responsiveCards/data-label — continuam sem commit), bundle index-C34oDUd8.js no ar às 16:25; não conferido na tela.
- 30/11 (20:15): botões nas notas 'Ficou da cobrança anterior' (Cobranças > Selecione as notas): 'Ignorar' grava valor manual R$ 0,00 com o motivo IGNORED_IN_CHARGE_REASON ('Não cobrar (ignorada na cobrança)', em src/shared/utils/operationLabels.ts) e 'Excluir nota' chama deleteFiscalDocument; os dois pedem confirmação. Pedido do Gabriel: nota ignorada não pode sair no PDF depois -> findEligibleOperations (appRepository.ts) não lista operação com esse motivo + R$ 0 manual, e reserveOperationsForCharge recusa (createClientChargeDraft lança erro). Valor manual zero com outro motivo continua cobrável. Para voltar a cobrar: pôr o valor por saca na nota. CSS `.charge-leftover-actions`. Teste novo em tests/client-charges-ledger.test.ts. tsc ok, 409 testes ok. Publicado com o ok do Gabriel (7a23311), em cima do commit do Codex 6299d07 ('moderniza telas operacionais'); commit montado do HEAD só com os meus trechos (script scratchpad/scripts/montar-commit-ignorar.cjs), conferido que não desfaz nada do Codex. Railway e site no ar às 20:18; não conferido na tela.
- 01/12 (10:10): NFs 1946, 1974, 2005, 2020 e 2432 (Villa MG -> IF COMERCIO, nov/2026, já no cliente IF com chave) lançadas também no JOÃO MARIO (f908ec83-…) como cópias manuais sem chave (igual às cópias do SAMUEL): own Villa MG, empresa IF 856ac42f, Cafe Arabica 7701, SALE INTERNAL, sacas e preço do XML, confirmadas; regra do JOÃO MARIO R$ 8,00/saca -> R$ 21.061,33 de serviço, 2.632,6667 sacas. A NF 2432 falhou na 1ª tentativa (preço unitário com 10 casas; o campo aceita até 6) e deixou uma nota vazia, que apaguei e refiz com 1199.999927. As notas da IF não mudaram.
- 01/12 (11:15): PDF da cobrança (Neto nov/2026): a linha "TOTAL SACAS ... R$/saca" do grupo (ex.: notas externas) ficava sozinha no topo da página seguinte quando a última nota cabia e o total não. `drawChargeOperationSectionsPdf` (chargeDocuments.ts) agora reserva o espaço do total junto com a última nota do grupo. Teste novo em tests/charge-issuer-label.test.ts (1 a 60 notas; o código antigo falhava com 36). Publicado no commit 6a5da3f. O push travou atrás de um git maintenance/repack automático no OneDrive; enviei com git push separado.
- 01/12 (11:55): Dashboard "Sacas vendidas" (e as sacas do gráfico mensal) agora somam só notas emitidas por empresa própria (Villa/Grão): CNPJ do emitente no XML guardado ou na chave. Ficam fora nota de terceiro (ex.: NF 164/165 da MENDES, trianguladas na Villa MG, que davam as 104 sacas de 01/12) e cópia manual sem chave quando já existe nota com chave e mesmo número na mesma empresa (cópias do SAMUEL/JOÃO MARIO). Nota manual sem cópia continua contando. Valores de serviço não mudaram. `ownIssuedDocumentIds`/`sumOwnIssuedSacks` em appRepository.ts; teste em tests/dashboard-period-filters.test.ts. Suíte: 411 passaram. Publicado no commit 765ff10, só os meus trechos do appRepository.ts; os de invoice-receipt da outra sessão continuam fora do commit.
- 01/12 (12:20): Cobranças > Gerar: "Prévia interna PDF/imagem" virou o PDF de controle interno. Agora sai sem nota marcada (precisa só de cliente, datas e Buscar operações), com o texto explicativo embaixo dos botões. O rascunho temporário continua sendo apagado no fim, então não fica cobrança. No PDF da prévia sem nota em aberto nem ajuste, a tabela vazia "Notas desta cobrança" é pulada e o PDF começa por "Notas já pagas no período". ChargesPage.tsx (`previewDisabledReason`) e chargeDocuments.ts (`skipEmptyOwnSection`); teste em tests/charge-issuer-label.test.ts. Testado no localhost com KATUAI nov/2026 (29 cobranças pagas por nota; rascunho apagado). Publicado no commit bb02cde, só os meus trechos do ChargesPage.tsx; os do Codex ficaram fora.
- 01/12 (12:50): Coluna EMPRESA da cobrança. Numa venda emitida por terceiro para empresa própria (ex.: NF 16517 FRANCA -> Villa ES, cliente ALCA, ligada ao cadastro da FRANCA), a EMPRESA agora é a destinatária (Villa), e não a FRANCA repetida. Servidor: `refreshedOperationSnapshots` (server/src/viewer.ts), antes da regra do cadastro ligado. Motor: `isSaleIssuedByThirdPartyToOwn` + `fiscalDocumentChargeDestinationName`/getClientCharge (appRepository.ts). Compras continuam mostrando o fornecedor. Em nov/2026 afeta só a NF 16517 (ALCA) e a NF 15444 (NAYME -> Villa, RHOWIN). Teste: tests/charge-company-column.test.ts. Suíte: 415 passaram. Publicado no commit 56a900e, só os meus trechos do appRepository.ts.
- 01/12 (14:00, ajustado 15:00): Página nova "Notas por fornecedor" (menu Operações, rota #/company-notes). Mostra as notas que um fornecedor emitiu num período (busca por nome ou CNPJ/raiz de 8 dígitos do emitente; nunca a Villa/Grão; sem XML vale o CNPJ da chave + o cadastro ligado), em dois blocos nos mesmos moldes: "Para a Villa / Grão (entrada)" e "Para outras empresas" (ex.: PRIME -> MASSIMO ZANETE). Cada bloco tem os cards Quantidade de sacas e Valor total das notas e a tabela (data, NF, emitente → destinatário curto, nossa empresa, cliente/corretor, compra/venda/triangulada, interno/externo, produto, sacas, valor da nota). Escopo: só a empresa em que está operando ou todas. CSV com a coluna Grupo. Triangulada conta as sacas uma vez. Motor: `listCompanyPeriodNotes` (appRepository.ts; row.toOwnCompany, totals.toOwn/toOthers), canal operations:companyPeriodNotes (channels, preload index.ts/.cts, handlers). Tipos em domain.ts. Página src/renderer/pages/companyNotes/CompanyNotesPage.tsx; CSS no fim de index.css; web/siteTables.ts ganhou `data-no-site-total`. Teste: tests/company-period-notes.test.ts. Publicado no commit 78284e7, só os meus trechos do appRepository.ts. Conferido com dados reais: PRIME em nov/2026 tem 266 notas, 152 para a Villa (75.528 sacas) e 114 para outras empresas; em 20/11 não há nota dela.
- 01/12 (15:30): Correção na página "Notas por fornecedor". Nota de terceiro para terceiro (ex.: PRIME -> IF/PAIVA) fica gravada com o cadastro TERC-XML do terceiro como own_legal_entity. Por isso a coluna "Nossa empresa" mostrava "PRIME COFFEE MG" e o filtro "só a empresa em que estou operando" deixava essas notas de fora. Agora a coluna mostra "Terceiro", e o filtro inclui as notas com own TERC-XML do mesmo grupo. Teste ampliado. Publicado no commit 5555eb4. Conferido com dados reais: PRIME em 13/11, só Villa MG, tem 24 notas (17 para a Villa, 8.500 sacas; 7 para outras empresas, como VASSULER e CALDAS, 4.138 sacas, com Nossa empresa = Terceiro).
- 01/12 (16:45): "Notas por fornecedor" separa as unidades do fornecedor (ex.: PRIME COFFEE MG x SP). O emitente mostra o estado (UF do XML ou, sem ela, o código IBGE no início da chave, `UF_BY_IBGE_CODE`). A resposta traz `issuers` (CNPJ, rótulo, nº de notas) e cada linha traz issuerCnpj/issuerState. Quando há mais de uma unidade, a busca mostra botões "Unidade: Todas | PRIME COFFEE MG · CNPJ | PRIME COFFEE SP · CNPJ", e os cards/totais dos dois blocos são recalculados pela unidade escolhida; o CSV ganhou a coluna CNPJ emitente. Teste ampliado. Publicado no commit 7256f3a. Conferido com dados reais de nov/2026: PRIME COFFEE MG (38.136.546/0002-28) tem 260 notas, 148 para nós (73.528 sacas) e 112 para outras; PRIME COFFEE SP (0001-47) tem 6, 4 para nós (2.000 sacas) e 2 para outras (635).
- 01/12 (17:30): (1) Notas e operações > Importar XML ganhou a lista "Notas marcadas para não cadastrar (busca da Vulpe)", com período (padrão: do 1º dia do mês anterior até hoje), motivo (produtor/acréscimo/à mão) e o botão "Voltar a mostrar". O botão tira o ignore=1 do xml_import_files (motor `restoreSkippedXmlNote`) e devolve o XML do coletor para PENDING no servidor (rota nova PATCH /v1/collector/inbox/reopen; `centralSync.reopenCollectorInboxFiles`). Assim a nota volta na próxima busca da Vulpe do período dela. Motor `listSkippedXmlNotes`; canais xmlImport:listSkippedNotes / xmlImport:restoreSkippedNote; componente SkippedXmlNotesPanel.tsx. (2) Busca da Vulpe: compra de produtor deixou de vir "Não cadastrar" e passou a vir "Lançar sem cobrar" (caixa nova; estado xmlNoChargeSelections no useXmlImportState). A nota entra no cliente com valor 0 e o motivo IGNORED_IN_CHARGE_REASON, então fica fora da cobrança e do PDF. Para cobrar, é só desmarcar e informar o valor por saca (vazio = regra do cliente). Acréscimo continua "Não cadastrar". Teste: tests/skipped-xml-notes.test.ts; suíte com 417 passando. Publicado no commit 8055982. O OperationsPage.tsx foi montado a partir do HEAD + minhas edições, sem os trechos do Codex; checado numa worktree isolada (tsc app/engine/server ok). Conferido com dados reais: a Villa tem 18 notas marcadas entre 01/10 e 01/12 (ex.: NF 1958, 2134); a Grão não tem nenhuma. A caixa "Lançar sem cobrar" ainda não foi vista numa busca real da Vulpe.
- 01/12 (17:50): "Notas por fornecedor": controle de internas x externas, só na tela (CompanyNotesPage.tsx + CSS). Cada bloco tem os cards Total de sacas, Sacas internas e Sacas externas (com notas e valor) e Valor total das notas. Filtro novo "Tipo: Todos | Interno | Externo" junto do filtro de unidade. Blocos renomeados para "Destinatário Villa / Grão" e "Serviços terceirizados (para outras empresas)". Conferido com dados reais (PRIME, nov/2026, todas as empresas): Villa/Grão 75.528 sacas (internas 73.528 em 148 notas; externas 2.000 em 4); terceirizados 53.439,563 (internas 49.353,33 em 103; externas 4.086,233 em 11). Publicado no commit 8055982.
- 01/12 (18:45): Cobranças > "Imprimir controle" com visual novo (`buildChargeControlPrintHtml` em chargeControlWorkbook.ts). Continua em A4 retrato e compacto. Topo com título e filtro; resumo com Cobranças em aberto, Clientes, Vencidas (quantidade e R$) e Total em aberto. Cada cobrança: cliente com empresa curta e periodicidade; período e vencimento, com a marca "Vencida dd/mm" e faixa vermelha; saldo com "de R$ / já pago R$" quando há pagamento; duas linhas 1º/2º para anotar R$, data e OK. Rodapé com o total em aberto e "Recebido no total". Ordenado por cliente. O handler passa companyName = ownEntityShortLabel. A planilha Excel ("Controle em Excel") não mudou. Teste charge-control-workbook atualizado. Publicado como 3e64143 (cherry-pick do 7d6d7b3 numa worktree temporária em cima de origin/master). O Codex tinha publicado 5 commits (6777de4..f9fdc67, assistente/financeiro/acerto por nota) que mexem em arquivos com mudanças não commitadas nesta pasta, então não fiz merge aqui. ATENÇÃO: o branch local codex/central-server-neon está atrás do origin. Antes do próximo push, publicar do mesmo jeito (worktree em origin/master + cherry-pick) ou atualizar a pasta quando o Codex terminar. Os testes database e backups-integrity já falham no f9fdc67 do Codex: esperam a migração 065 e agora existe a 066_client_billing_settles_per_note.
- 02/12 (10:40): JOÃO MARIO (f908ec83-…): a regra mudou para R$ 4,00/saca (interno) e o Gabriel confirmou que o cliente pagou a R$ 4,00. Com o ok dele, refiz as duas cobranças pagas de novembro: (1) estornei os pagamentos PIX e2d3f7d9 (R$ 4.168,00, 13/11, NF 899) e 359e49bf (R$ 4.092,00, 12/11, NF 883/905); (2) excluí as cobranças 3deffaad (01–13/11) e c42e7b03 (01–12/11); (3) findEligibleChargeOperations repreçou as notas para R$ 4,00; (4) recriei e emiti 422f89ce (01–13/11, NF 899, R$ 2.084,00) e e3dca4c7 (01–12/11, NF 883 + 905, R$ 2.046,00), com pagamentos PIX a503a8ce (13/11) e 5ab527be (12/11) e recibos gerados. Ambas PAID. A conta-corrente ficou sem sobra do estorno. As NFs 878/879/898/987 estão canceladas (ficaram a 800, mas não entram). Os pagamentos antigos continuam no histórico como CANCELLED.

### 2026-11-26 - Claude (lançamento manual de notas no cliente SAMUEL, a partir de PDFs)
- Pedido: lançar no cliente SAMUEL as notas de PDFs sem XML (zip do WhatsApp). As notas da IF "é pra cobrar os dois clientes mesmo".
- Lançadas e confirmadas no SAMUEL (Villa MG, venda interna, regra do Samuel R$ 6,00/saca): NF 1980, 2421, 2422, 2423 (dois itens) e 2424. Foram copiadas das notas que já estavam confirmadas na IF, que não mudaram.
- As cópias ficaram **sem chave de acesso**, porque o servidor recusa chave repetida, e **sem CNPJ do destinatário**, porque o SAMUEL não tem CNPJ cadastrado (escolha do Gabriel). A tela trava sem o CNPJ, então os lançamentos foram feitos pelas mesmas funções `window.operationsCafe` que o formulário usa (`createFiscalDocument`, `addFiscalDocumentItem`, `addOperation`, `confirmFiscalDocument`).
- NF 8 (Agroforte → Rodrigues, 24/11, 630 sc a R$ 1.500, R$ 945.000): com o ok do Gabriel, cadastrei a AGROFORTE COMERCIO DE GRAOS LTDA (CNPJ 70.255.960/0001-88) como empresa sem dono, usando os dados da NF. Ela virou emissora terceirizada (`resolveIssuerLegalEntityFromPartner`). A NF 8 entrou como nota terceirizada no SAMUEL, **com chave**, produto Cafe Arabica, venda interna, R$ 6,00/sc = R$ 3.780, e foi confirmada.
- Atenção: as notas 2421 a 2424 da IF (vindas do XML) estão com o produto "ACRESCIMO DE PESO", e as cópias no SAMUEL saíram iguais. A NF 1980 está como "Cafe Arabica". O site não tem como trocar o produto de uma nota já lançada. Com o ok do Gabriel ("só do Samuel"), excluí as 4 cópias do SAMUEL (ainda UNBILLED) e relancei com "Cafe Arabica", com os mesmos valores, e confirmei. As 4 da IF continuam com "ACRESCIMO DE PESO", porque mexer exigiria excluir notas de XML. Vale investigar depois por que o XML da Villa trouxe esse produto.
- 27/11: na cobrança, as notas do SAMUEL apareciam como "Não identificado" na coluna Empresa, porque estavam sem `partnerLegalEntityId`. Liguei cada uma à destinatária da NF com `updateFiscalDocument`, sem mexer no cadastro do SAMUEL: IF COMERCIO DE CAFE LTDA (`856ac42f…`) nas da Villa e RODRIGUES ARMAZEM (`3f276dac…`) na NF 8. A tarifa continuou R$ 6/sc. A NF 8 seguiu sem nome porque a empresa da Rodrigues pertence a um cadastro só FORNECEDOR, e a ChargesPage só carregava empresas de clientes. Correção no commit 2c98aec: `load()` passa a buscar as empresas de todos os parceiros ativos, e a lista da busca de cliente continua só com clientes. Publicado com o ok do Gabriel (master 2c98aec, deploy concluído com sucesso). Conferido no site: a NF 8 do SAMUEL mostra "RODRIGUES ARMAZEM E COMERCIO LTDA".

### 2026-11-26 - Claude (limpeza da pasta do projeto: ~49 GB → 2,9 GB)
- Pedido: "A pasta do projeto está muito grande com quase 50gb [...] Os intaladores e tudo referente ao aplicativo que usavamos anteriormente, pode apagar, pois usamos tudo no site [...] desde que nao interfira no funcionamento do site atual". Gabriel avisou: coisas do projeto "Conferencia Planilha" (outra conversa) NÃO devem ser apagadas.
- Apagado (nada disso é versionado nem usado pelo deploy): `release/` inteira (instaladores do app desktop 1.0.52 a 1.1.71 e `win-unpacked`, 42,4 GB); coletores antigos de `output/collector/` (ficou só o 1.1.74 e o `.sha256`); de `.codex-tmp/`, só instaladores, pacotes de coletor, `installed*`, `release-validation-1.1.70`, `electron-cache` e `release-job*`.
- Mantido: `fechamento/` (1,8 GB, pode ser da Conferência Planilha), `outputs/`, `auditoria-notas-setembro.csv`, e em `.codex-tmp/` os arquivos de planilhas/vendas, scripts e `vulpe-dry-run`.
- Resultado: pasta com 2,92 GB. O Gabriel esvaziou a lixeira do OneDrive depois; os arquivos apagados não podem mais ser recuperados por lá.
- Obs.: `npm run build` do desktop volta a criar `release/`; o build do coletor grava em `output/collector/`.

### 2026-11-26 11:00 - Claude (Importação de XML: mesmo cliente para a fila toda)
- Pedido: "quero que coloque um botão que relacione todas as notas ao mesmo cliente [...] pode ate mesmo ser um checkbox que, quando marcasse, todas as notas que estão na fila iriam para o mesmo cliente, mas se estiver desmarcada, eu tenho que relacionar um por um".
- Feito (`OperationsPage.tsx`): caixa "Mesmo cliente para todas as notas da fila" (ou "fornecedor" em compra) no card Cliente e operação. Marcada: o cliente escolhido vai para `xmlPartnerOverrides` de todas as notas da fila (sem erro, sem evento, sem movimento de armazém; na Vulpe, pula as marcadas "Não cadastrar"); notas que entram depois recebem o mesmo cliente. Ao marcar, usa o cliente da nota aberta. Desmarcada: cliente por nota, como antes. Fila vazia desmarca a caixa. Não usa `partnerId` (do lançamento manual).
- Testado: typecheck ok; lint sem erros novos (erros antigos de variáveis não usadas no arquivo). Não testado no navegador.
- Publicado: `b86fe22` no master (deploy do GitHub Pages concluído).

### 2026-11-26 10:30 - Claude (Cobranças: nota triangulada no mesmo formato das de terceiros)
- Pedido: "pq essa nota 149 está aparecendo de uma forma diferente das outras? Ela foi emitida da rodrigues para a Primavera, mas a nota 424 tbm foi emitido de outra empresa e está aparecendo de outra forma". Gabriel escolheu "igualar".
- Causa: 149 entrou como triangulada (`secondaryResponsiblePartnerId`), com "Operacao terceirizada" e "Emitida por ..."; 424 entrou como nota de empresa terceira (Grão Forte como empresa da nota). Além disso, `triangulatedIssuerLabel` pegava `partnerLegalEntityId` da venda (destinatário), mostrando "Emitida por Primavera".
- Feito (`ChargesPage.tsx`): emitente da triangulada vem do XML (`fiscalDocumentIssuerNameFromSnapshot`), com o fallback antigo; nas três listas, a linha embaixo da Empresa mostra o emitente (como na 424) e saiu o "Emitida por" da coluna Nota. Cor azul continua.
- Testado: typecheck ok; não testado no navegador.
- Publicado: `d2c1b2d` no master (deploy do GitHub Pages concluído). A correção da busca `4edf782` também foi publicada (deploy com sucesso).

### 2026-11-26 10:10 - Claude (Cobranças: busca de nota quebrava a tela)
- Pedido: "no filtro que colocamos para pesquisar o numero da nota, quando digito o primeiro numero da esse erro" (tela "Não foi possível exibir esta tela", "Cannot access 'w' before initialization").
- Causa: `visibleEligible` (de `652c63d`) era calculado no começo do `ChargesPage` e chamava `operationDocument`, que lê o estado `operationDocuments`, declarado depois; com a busca vazia ele não chamava, por isso só quebrava ao digitar.
- Feito: cálculo movido para logo antes do `return` do componente.
- Testado: typecheck ok; não testado no navegador.
- Publicado: `4edf782` no master (deploy concluído); o Gabriel confirmou que a busca não quebra mais.

### 2026-11-26 10:00 - Claude (Cobranças: Grão Forte em azul, como terceira)
- Pedido: "a nota da grao forte para a primavera está em verde, como se fosse da grão em grão, tem que estar em azul pq é empresa terceiras".
- Causa: `chargeCompanyClass.ts` pintava de verde qualquer nome que começasse com "Grão".
- Feito: só "Grão & Grão" / "Grão e Grão" fica verde; o resto vai para azul (terceiros). Caso "GRAO FORTE COMERCIO E SERVICOS LTDA" adicionado em `tests/charge-company-class.test.ts`.
- Testado: teste vitest do arquivo (12 ok) e typecheck ok.
- Publicado: `69d2d4d` no master (deploy concluído).

### 2026-11-26 - Claude (Cobranças: filtro Semanal de sábado a sexta)
- Pedido: "quando eu seleciono 'Semanal' marcam os dias de segunda a sexta, mas pode acontecer de emitir uma nota no final de semana, então quero que pegue de sábado a sexta".
- Feito: `currentBillingRange` em `ChargesPage.tsx` agora vai do último sábado (ou hoje, se for sábado) até a sexta seguinte. Acerto de compras (`PurchaseSettlementsPage.tsx`) tem a mesma função e continua segunda a sexta. O agendamento automático (`periodFor` em `appRepository.ts`) já usava 7 dias e não mudou.
- Testado: typecheck ok; cálculo conferido (qui 26/11 → 21/11 a 27/11; sáb 28/11 e seg 30/11 → 28/11 a 04/12).
- Publicado: `c77a936` no master, confirmado no pacote do site.

### 2026-11-25 17:40 - Claude (lista de busca de cliente saindo da tela)
- Pedido: "Nessa parte quando clico no cliente o card sai da tela, conserte isso" (card "Cliente e operação" da importação de XML, coluna da direita).
- Causa: `.partner-search__panel` tem até 760px e abria a partir da esquerda do campo.
- Feito: `useDropdownAlign.ts` mede ao abrir e, se não couber, aplica `.partner-search__panel--end` (alinha pela direita do campo); vale para `PartnerQuickSearch` e `LegalEntityQuickSearch`. Commit `e58bfea`.
- Testado: typecheck ok; o Gabriel confirmou no site que a lista fica dentro da tela.
- Publicado: `e58bfea` no master, confirmado no CSS do site.
- Obs.: o print do Gabriel ainda mostrava "Mesma UF"; o pacote publicado já não tem esse texto (página antiga em cache, recarregar com Ctrl+F5).

### 2026-11-25 13:10 - Claude (Interno/Externo e hover do seletor na importação de XML)
- Pedido: "Quando eu deixo o mouse em cima do botão de Mesma UF no card da direita, a escrita fica ilegivel. Troque esse 'Mesma UF' e 'Outra UF' por Interno e Externo".
- Causa: no site, a regra de hover global de `web/site-theme.css` (`html.site :where(button...):hover`, com `!important` e especificidade maior) pintava de claro o botão escolhido, que mantém o texto branco.
- Feito: regra em `web/site-theme.css` que mantém o lado escolhido de `.xml-segment__options` escuro no hover (vale também para Compra/Venda); rótulos do card "Cliente e operação" (`OperationsPage.tsx`) trocados para Interno/Externo. Os demais lugares (regras por saca, parceiros, mobile-viewer, constantes em `operationLabels.ts`) continuam "Mesma UF/Outra UF".
- Testado: typecheck do renderer ok; CSS e rótulos testados injetando o seletor na página publicada (hover fica escuro com texto branco).
- Publicado: `74901e5` no master.
- Depois o Gabriel pediu: "troca Mesma UF/Outra UF no sistema inteiro também". Feito em `7731e67` (publicado no master): `operationLabels.ts`, resumos de Cobranças e Acerto de compras, regras padrão em Clientes e empresas, telas da /consulta/ (`mobile-viewer`). Valores gravados (INTERNAL/EXTERNAL) não mudam; a importação por planilha (`server/src/spreadsheetManagement.ts`) continua aceitando "Mesma UF"/"Outra UF". Descrições de regras já gravadas com "mesma UF" ficam como estão. Typecheck do renderer e do mobile-viewer ok; testes vitest não rodados. Docs em `docs/` não foram alterados.

### 2026-11-25 12:00 - Claude (coletor da Grão atualizado manualmente para 1.1.74)
- Pedido: "Qual esse erro do coletor da Grão?" (monitor: "Falha na atualizacao automatica: fetch failed", coletor 1.1.73).
- Diagnóstico: "fetch failed" é erro de rede do Node no download do `.exe` da release no GitHub (`SistemaOperacoesCafe-releases`); o PC da Grão provavelmente não alcança `github.com`/`*.githubusercontent.com` (antivírus/firewall/rede). A coleta não foi afetada.
- Feito: copiado `output/collector/ColetorGraoBase-1.1.74-portable.exe` para a área de trabalho do Gabriel (SHA-256 igual ao publicado na release v1.1.74); o Gabriel trocou o coletor no PC da Grão.
- Testado: monitor no site às 11:54 mostra Grão & Grão "Funcionando agora", coletor 1.1.74, sem o aviso de falha.
- Pendente: se o bloqueio ao GitHub continuar na rede da Grão, as próximas atualizações automáticas vão falhar de novo (liberar os domínios ou atualizar manualmente). Fila de 8891 arquivos da Grão no servidor não foi investigada.

### 2026-11-23 18:30 - Claude (comparativo novembro/2025 x novembro/2026)
- Pedido: "Essas são as planilha de novembro do ano passado, faça um comparativo com os dados de novembro desse ano" (zip do WhatsApp em Downloads, 20 planilhas de cobrança por cliente de nov/2025).
- Feito (só leitura): `outputs/comparativo-novembro-2025-x-2026.xlsx` com Resumo, Por cliente, outros clientes de 2026 e as notas de 2025 linha a linha. Nov/2026 veio do CSV `outputs/comparativo-clientes-sacas-servico-dia-1-a-23.csv` (extraído do Neon às 08:43 de hoje). A consulta nova no editor SQL do Neon foi bloqueada pelas permissões automáticas, então lançamentos posteriores às 08:43 não entram.
- Critérios: mesmo período (dias 1 a 23); remessas da Camil fora; acréscimos em kg ÷ 60; usada `IMPERIAL NOVEMBRO.xlsx` (a "(1)" é versão anterior); Coopermatas pelo total da planilha. Serra Sul e Yuri (Teixeira e interno) não têm tarifa em 2025. Nomes casados por aproximação (ver aba Resumo); Diamante Origens ficou sem par.
- Resultado (dias 1 a 23): clientes das planilhas de 2025 = 40.153 sc / R$ 125.991 em 2025 contra 37.034 sc / R$ 199.529 em 2026. Total de 2026 = 183.724 sc / R$ 940.993. Nov/2025 inteiro (planilhas) = 63.680 sc / R$ 201.793.
- Decisão do Gabriel: confirmou os casamentos de nomes ("Estão certos"): Arthur = ARTUR; Mais Brasil + Minas Fé Bruno = BRUNO MAIS BRASIL + MAIS BRASIL; Neto = NETO + NETO ES; Unigrão = UNI GRAO ES; Yuri (Teixeira + interno) = YURI + YURI MG + YURI SP; Diamante Origens sem par.
- Pendente: confirmar se as 19 planilhas cobrem todo o nov/2025.
- 2026-11-24: o Gabriel pediu "um comparativo direto pra mostrar meu patrão", meses completos mesmo com novembro/2026 em aberto. Feita a página privada (artifact) "Novembro 2025 x Novembro 2026": https://claude.ai/artifact/QDXpYUCN2cyFKAzNHZMYeP. Nov/2025 inteiro (63.680 sc, R$ 201.793, 17 clientes) x nov/2026 até 23/11 (183.724 sc, R$ 940.993, 46 clientes), mais os 10 maiores clientes de 2026. Também respondido: nov/2025 = 63.680 sacas de venda (65.215 com remessas da Camil) e R$ 243.479,26 somando os totais das planilhas (ciclo até 05/12, sem a venda PAGO da Imperial).

### 2026-11-24 - Claude (Cobranças: busca de nota na lista de notas da cobrança)
- Pedido do Gabriel: filtrar as notas da cobrança pelo número ou pelo nome (cliente, empresa ou emitente).
- Feito em `ChargesPage.tsx`: estado `noteSearch` e `visibleEligible` (filtro sobre o número da nota via `operationDocument`, cliente via `counterpartyLabel`, empresa própria via `legalEntityLabel` e emitente terceiro via `triangulatedIssuerLabel`). Campo "Buscar nota" acima da tabela; estilo `.charge-note-search` no fim de `index.css`. O "Selecionar todas" continua valendo para todas as notas elegíveis.
- Testado: typecheck, 395 testes e build. No site dev, o cliente de teste 02 não tem notas na lista elegível (as notas dele aparecem em "Operações encontradas fora da cobrança atual"), então o filtro não foi visto funcionando na tela.
- Pendente: o segundo pedido (dar baixa em uma nota que já está em outra cobrança, sem afetar as outras notas dessa cobrança). Aguardando a decisão sobre a regra financeira.
- Fase 2 aprovada pelo Gabriel e commitada em `069635a` (menu lateral, cabeçalho e cotações: bloco da Fase 2 em `index.css`, `web/site-layout.css`, `web/siteTicker.ts`), enviada ao origin. As correções de páginas feitas depois continuam sem commit em `index.css`.
- Commit `652c63d` na branch `codex/central-server-neon`, enviado ao origin. Só entraram `ChargesPage.tsx` e o bloco de busca em `index.css`; as mudanças visuais da Fase 2 e o trabalho de outras pessoas ficaram fora (ainda não commitados).

### 2026-11-24 - Claude (revisão visual página por página)
- Corrigido: botão "Configurações e atualizações" do rodapé do menu lateral ficava com fundo claro e texto claro no hover (ilegível). Causa: a regra geral de botões não excluía o rodapé. Regra específica no fim de `src/renderer/styles/index.css` com fundo translúcido no hover; conferido no site dev.
- Corrigido: cards de resumo (Resumo, Cobranças) deixavam o 4º card sozinho na linha. Em `web/site-layout.css`, o mínimo de cada card baixou de 240px para 200px; agora cabem quatro numa linha em largura de desktop.
- Revisado sem alteração: Resumo, Clientes e empresas, Cobranças, Contas a pagar.
- Observado, não corrigido: em Contas a pagar, os filtros quebram em duas linhas e deixam espaço vazio à direita.
- Segunda rodada: Produtos, Relatórios e Conta-corrente revisados sem alteração. Corrigido: em Configurações, o texto dos botões dentro dos cards (ex.: "Templates de confirmação") passava da borda; agora quebra dentro do botão (regra `.ui-card > button` no fim de `index.css`).
- Observado, não corrigido: Confirmações tem 5 cards e o último sobra sozinho numa linha; Contas a pagar tem o filtro quebrado.
- Terceira rodada: corrigido o aviso "Modo de consulta" do Assistente (texto encostava na borda de baixo; `.assistant-page > .ui-alert { align-self: start }` no fim de `index.css`). Corrigido em Recibos de pagamento: a coluna de valor passava da borda da linha (grade com mínimos grandes demais) e o valor quebrava no meio; ajustei as colunas em `.invoice-receipt-row`, deixei data e valor sem quebra, e encurtei o placeholder da busca (`InvoiceReceiptsPage.tsx`).
- Quarta rodada, revisado sem alteração: Visão financeira (oito cards em grade equilibrada), Regras por saca. Observado: em Acertos de entrada, o campo "Fornecedor" é estreito e corta o placeholder ("Digite nome, CNPJ ou ci...").
- Pendências corrigidas: (1) Confirmações: seis resumos em três colunas (`cards--six` em `ConfirmationsPage.tsx` + regra no fim de `index.css`, com especificidade para vencer a regra do site); (2) Contas a pagar: barra de filtros em duas linhas arrumadas, botão de impressão alinhado à direita (`.payables-toolbar`) e placeholder da busca encurtado; (3) Acertos de entrada: o placeholder padrão do campo de parceiro virou "Nome ou CNPJ" (`PartnerQuickSearch.tsx`), que cabe no campo estreito. Verificado no site dev; typecheck, 395 testes e build passaram.
- Quinta rodada: Regras de entrada, Comparativo, Reconhecimento de produtos (aliases) e Conferência de repasses revisados sem alteração. Corrigido em Cafés armazenados: a barra de filtros tinha colunas largas demais e o botão "Atualizar" saía da tela; agora usa colunas de 170px que quebram e o botão alinha à direita (`.warehouse-filters` em `index.css`).
- Aba Empresas/CNPJs (Clientes e empresas): a tabela tinha colunas com largura fixa que não cabiam, aparecia barra de rolagem e o botão "Editar" saía da borda. Colunas agora flexíveis em `.partner-company-grid` (`index.css`). Verificado no site dev.
- Tabela de Clientes/corretores: em 1024px, o cabeçalho "CLIENTE/CORRETOR" quebrava no meio e os nomes quebravam em duas linhas. Colunas rebalanceadas em `.partner-grid` (`index.css`); nomes ficam em uma linha e não há rolagem em 1024 nem em desktop. A rolagem que eu tinha anotado não apareceu no tamanho atual de desktop.
- Abas de Notas revisadas: Notas recebidas (topo, monitor, importação em três colunas) e Notas emitidas (conferência de numeração) sem alteração. Corrigido: a tabela "Histórico de XML" tinha colunas fixas que passavam da largura e a coluna de ações saía da tela; agora colunas flexíveis em `.xml-history-grid`. Corrigido: em Planilhas, o seletor "Aba" ficou com 42px e não mostrava o nome da aba; `.toolbar > .ui-field > select` ganhou largura mínima de 140px.
- Não verificado: o fluxo real de importação de XML e a conferência com notas reais (sem XML de teste no ambiente).

### 2026-11-24 - Claude (Fase 3: coluna da fila de XML)
- Passo 2 da importação de XML: a coluna da fila (dropzone, botões Selecionar XML/varios/pasta, lista de arquivos, "Ignorar por enquanto", validar fila) saiu para `components/XmlImportQueue.tsx`. Recebe dados e funções por propriedades; o `ref` de rolagem continua na página.
- `OperationsPage.tsx`: 1.709 linhas. Typecheck, build e 395 testes passam. No site dev, a aba Notas recebidas renderiza a fila sem erro no console.
- Não testei a importação com um arquivo real: no ambiente não há XML de NF-e de teste.
- Pendente: passo 3 (painel de dados extraídos, cliente/operação e resultado). Diagnóstico: a coluna "Dados extraídos" (116 linhas) usa 9 valores derivados do XML selecionado (`selectedXmlFile`, `selectedXmlPreview`, `selectedXmlEvent`, `selectedXmlParties`, `selectedXmlItem`, `selectedXmlSacks`, `selectedXmlOwnMismatch`, `selectedXmlExtractedContract`, `selectedWarehouseMovement`), calculados em `OperationsPage.tsx` (linhas ~997–1020) a partir de estados e da lista de empresas. Para tipar as propriedades sem `any`, o caminho é mover esse cálculo para uma função pura em `operationsFormatters.ts` com tipo de retorno exportado. Não feito ainda: mexe na lógica de seleção e não há XML de teste para validar o fluxo.

### 2026-11-24 - Claude (Fase 3: estados da importação de XML)
- Passo 1 de 3 da importação de XML: os 27 estados do fluxo (fila, lote, resoluções, DAE, contratos, observações e seleção por arquivo) saíram de `OperationsPage.tsx` para `hooks/useXmlImportState.ts`, com os mesmos nomes e valores iniciais. O JSX e as funções de gravação continuam na página.
- `OperationsPage.tsx`: 1.751 linhas. Typecheck, build e 395 testes passam. No site dev, a aba "Notas recebidas" abre sem erro e mostra os botões de importação.
- Não testei uma importação real: não há XML de teste no ambiente. O fluxo de gravação está inalterado.
- Pendente (passos 2 e 3): mover o JSX do bloco de importação (cerca de 410 linhas, do estepper até o resultado) para componentes, com as funções e valores derivados passados por propriedades; depois a conferência de numeração e a aba "Planilhas".

### 2026-11-24 - Claude (Fase 3: busca de notas nas abas recebidas e emitidas)
- O painel de busca no topo das abas "Notas recebidas" e "Notas emitidas" (monitor do coletor, período, fontes e resultado da varredura) saiu para `components/NotesSearchPanel.tsx`. Recebe os estados e setters por propriedades; o botão "Atualizar status" continua com o mesmo código, dentro do componente.
- `OperationsPage.tsx`: 1.747 linhas (era 1.810). Typecheck, build e 395 testes passam.
- No site dev: a aba abre sem erro de renderização e o painel aparece. Ao clicar em "Atualizar status", apareceu no console "Sessao ausente ou bloqueada" (chamada do status do coletor no ambiente de teste, que não tem coletor). O código desse botão não foi alterado; não confirmei se o erro já existia antes.
- Pendente: o bloco de importação de XML nessas abas (cerca de 320 linhas, com ~30 estados e o fluxo que grava notas), a conferência de numeração e a aba "Planilhas".

### 2026-11-24 - Claude (Fase 3: painel "Detalhe da nota")
- Os 20 estados do painel saíram de `OperationsPage.tsx` para `hooks/useFiscalDocumentDetailState.ts` (mesmos nomes e valores iniciais). Os valores derivados do detalhe (`detailMainItem`, `purchaseLeg`, `saleLeg` etc.) foram calculados dentro do componente, a partir de `detail`.
- O bloco "Detalhe da nota" saiu para `components/FiscalDocumentDetailPanel.tsx`. A página continua dona de `detail`, `message`, das ações (`addItemAndOperation`, `deleteCurrentDocument`, `linkCompanyToDocument`, `overrideFirstOperation`, `savePackagingUnitValue`, `completeDetailTriangulation`, `load`) e do `ref` de rolagem.
- `OperationsPage.tsx`: 1.810 linhas (era 2.068). Typecheck, build e 395 testes passam.
- No site dev (banco de teste): o painel da nota 5002 abre com todas as seções e sem erro no console.
- Pendente: as abas "Notas recebidas" e "Notas emitidas" (busca, importação de XML, conferência de numeração) e a aba "Planilhas".

### 2026-11-24 - Claude (Fase 3: formulário de lançamento manual)
- Os 12 estados do formulário saíram de `OperationsPage.tsx` para `hooks/useManualFiscalDocumentForm.ts` (mesmos nomes e valores iniciais). `brazilDateValue` foi para `operationsFormatters.ts`.
- O JSX do formulário (de "Tipo da nota" até "Criar nota") saiu para `components/ManualFiscalDocumentForm.tsx`, que recebe `form` (retorno do hook), `documents`, `ownLegalEntity`, `partners`, `secondaryPartners`, `partnerLegalEntities`, `visibleServiceCents` e `onCreate`. A lista de notas e a busca continuam na página.
- `OperationsPage.tsx`: 2.068 linhas (era 2.156). Typecheck passou; build passou; vitest 395 testes passando.
- Ajustei `tests/ui-design-system.test.ts`: o teste de "separates received and issued invoices" conferia um texto do formulário só em `OperationsPage.tsx`; agora lê também o componente. A regra conferida não mudou.
- No site dev: a aba abre sem erro no console; o campo Contrato recebe digitação pelo estado do hook.
- "Criar nota" testado no banco de teste local (não é produção): nota 5002, cliente "Cliente Teste 01" (empresa de teste 12345678000195 criada pelo `window.operationsCafe.createPartnerLegalEntity`), valor R$ 1.000,00. Apareceu na lista com a mensagem "Nota criada.". Também existe a nota 5001 de teste, com valor R$ 0,00 (o valor não foi digitado corretamente nessa primeira tentativa); são dados de teste locais e podem ser ignorados.
- Pendente: o detalhe da nota (bloco "Detalhe da nota") e o restante da página; a visual da Fase 2 ainda aguarda a análise do Gabriel.

### 2026-11-24 - Claude (NF 943 da Villa MG: venda para compra, responsável YURI MG para LUCAS)
- Pedido do Gabriel: a nota 943 da Villa MG (`fiscal_documents` `2f69f1f0-65b9-4f78-91af-5ce45678a5d1`, Rodrigues → Villa MG, 530 sacas, R$ 561.800,00) estava com a operação lançada como venda, com responsável YURI MG (cliente). Deveria ser compra, com responsável LUCAS (fornecedor). Não há cobrança nem acerto vinculado (confirmado pelo Gabriel).
- Feito direto no banco de produção (Neon `operacoes-cafe-producao`, ramo `production`), numa transação que só rodava se a revisão ainda fosse 4191: nota com `responsible_partner_id` → LUCAS; operação `f8af4d74-fd15-4733-bee9-149a2c9ce373` com `operation_type` SALE → PURCHASE, responsável → LUCAS, `purchase_rate_rule_id` → `8e414d88-…` (a mesma regra das outras compras do LUCAS), `service_rate_rule_id` → null, tarifa 450 → 100 centavos e serviço 238500 → 53000 (530 sacas × R$ 1,00, o padrão das compras do LUCAS). O Gabriel confirmou o valor e a operação de compra.
- Histórico de sincronização: revisão 4191 → 4192, com dois lançamentos (`central_change_log` 4192/1 e 4192/2) do usuário `a2524bc5-…` e do dispositivo `c5793e2d-…`, a mesma identidade das alterações da NF 943 de 2026-11-19. `row_sha256` recalculado com o mesmo método do servidor (JSON com chaves ordenadas), conferido em duas linhas antes da alteração e nas duas depois.
- Backup das linhas antes da alteração: `scratchpad/backup-nf943-villa-mg-2026-11-24.json` (fora do projeto).
- Conferido depois: nota e operação na revisão 4192, responsável LUCAS, operação PURCHASE, serviço R$ 530,00, hashes conferem.
- Não mexido: a nota 943 da Villa ES (`7d2ce983…`) e a 943 da Villa MG de agosto (`9f1b6bea…` no Grão, `db86a6c2…` venda para Brasil Espresso), que são notas diferentes. A revisão 4191 tinha lançamentos de outras notas, feitos antes desta mudança.
- Pendente: o site de produção recebe a mudança na próxima sincronização; o Gabriel deve conferir a nota na tela.

### 2026-11-23 - Claude (ambiente de teste local do site em dev)
- Pedido: o Gabriel quis ver o site em modo dev. Instalado PostgreSQL 16 neste computador (serviço `postgresql-x64-16`, porta 5432) e criado o banco local `operacoes_local`. Nada de produção foi acessado para gravar.
- Feito: `server/.env` (ignorado pelo Git) aponta para o banco local e para a porta 4790, que é a que `web/.env.local` espera. O motor precisa de `dist-engine/host.mjs` (gerado por `scripts/engine/build-engine.mjs`) e roda compilado de `dist-server/`; copiei `server/migrations` para `dist-server/server/`. Preview `engine-local` adicionado em `.claude/launch.json`. Usuário de teste local criado; a senha está em `server/.env` (`TEST_LOGIN_PASSWORD`).
- Feito depois: base central local ganhou dados fictícios (organização "Empresa Teste" e duas empresas "Café Teste MG" e "Café Teste ES", revisão 1, script em `scratchpad/seed-central-teste.cjs`). O login do usuário `teste` funciona e o dashboard abre com o menu, o cabeçalho e a faixa de cotações da Fase 2. Para o login local ser aceito, o `desktop_profile` do usuário de teste precisou ser preenchido com papel SYSTEM_ADMIN e acesso às empresas.
- Feito depois: dados fictícios criados pelas próprias funções do app (`window.operationsCafe`, mesmo caminho das telas, com o motor sincronizando com a base central local): 1 produto (Café arábica (teste)), 6 clientes ("Cliente Teste 01" a "06"), 3 fornecedores ("Fornecedor Teste A" a "C"), 14 notas (9 confirmadas e 5 em rascunho, números 1000 a 1013) e uma operação por item com tarifa manual de R$ 1,00 por saca (motivo "Dados de teste"). O dashboard mostra 145 sacas e R$ 290,00 de serviço.
- Pendente: nenhum dado de produção foi usado. Para apagar esses dados de teste, seria preciso apagar a base `operacoes_local` e recriá-la.
- Não commitado. Nada alterado no código-fonte.

### 2026-11-23 - Claude (Fase 3 da modernização visual: primeiro corte de `OperationsPage.tsx`)
- Pedido: Gabriel pediu seguir pela Fase 3 (extrair componentes de `OperationsPage.tsx` aos poucos, sem mudar comportamento).
- Feito: 21 funções e tipos puros de nível de módulo (formatação de CNPJ, tamanho de arquivo, resumo de XML, rótulos do coletor etc.) saíram de `OperationsPage.tsx` para `src/renderer/pages/operations/operationsFormatters.ts`, sem alterar o corpo de nenhuma função. A página passou de 2.335 para 2.201 linhas.
- Não mexido: estados, handlers e JSX continuam em `OperationsPage.tsx`. Os textos que `tests/ui-design-system.test.ts` confere (abas, rótulo do CNPJ, `manualCounterpartyLegalEntityId`) ficaram na página.
- Testado: typecheck passou; vitest 73 arquivos e 395 testes passaram (Node 20); build do renderer passou. Sem verificação visual: refatoração sem mudança de tela.
- Não commitado. Arquivos: `operationsFormatters.ts` (novo) e `OperationsPage.tsx`.
- Segundo corte (mesma data): a lista de cartões do monitor de coletores saiu para `components/CollectorStatusList.tsx` (recebe `collectors`, `busyKey` e `onCommand`). Estado, envio de comandos e a mensagem de vazio continuam em `OperationsPage.tsx`, que caiu para 2.160 linhas. Typecheck, 395 testes e build do renderer passaram. No site dev, a página abre sem erros, mas o cartão não aparece porque não há coletor conectado no ambiente de teste.
- Terceiro corte: o bloco "Historico de XML" (tabela e "Mostrar mais") saiu para `components/XmlImportHistory.tsx`. Recebe `jobs`, `limit`, `canRevert`, `onShowMore`, `onDetail` e `onRevert`; o `ref` de rolagem e as ações continuam na página. `OperationsPage.tsx` segue com 2.160 linhas. Typecheck, 395 testes e build passaram. No site dev, a tabela aparece com os cabeçalhos e sem erros (um erro de módulo antigo do Vite sumiu ao reiniciar o servidor).
- Quarto corte, aba "Lancamento manual": a tabela de notas lançadas (cabeçalho ordenável e linhas com Abrir e Excluir) saiu para `components/FiscalDocumentsTable.tsx`. A página calcula os dados de cada linha em `documentRowView` (mesma regra de antes, só movida) e passa para o componente. O estado vazio continua na página e entra como filho. `OperationsPage.tsx` ficou com 2.170 linhas, porque a função de cálculo entrou nela (o JSX saiu). Typecheck, 395 testes e build passaram. No site dev, a tabela mostra as 7 notas de teste com a classificação, o serviço e as ações.
- Ficou de fora desta etapa: o formulário de lançamento, o detalhe da nota e o restante das abas "Notas recebidas" e "Notas emitidas" (busca, importação de XML, conferência de numeração), que ainda estão no `OperationsPage.tsx` por dependerem de muitos estados. Próximos cortes: "Lançamento manual" e "Planilhas", ou partes da busca de notas.
- Pendente: próximos cortes quando o Gabriel aprovar a análise visual da Fase 2.

### 2026-11-23 - Claude (Fase 2 da modernização visual: menu, cabeçalho e cotações)
- Pedido: Gabriel aprovou o plano com ajustes (CSS gradual, sem refatoração completa, Linear/Stripe e sem painel lateral de filtros do Odoo, valer para Villa e Grão, sem mexer em regras/banco/APIs). Pediu parar após a Fase 2 para ver o resultado.
- Mapa de CSS: só `src/renderer/styles/index.css` é importado pelo app. Os arquivos `visual-refresh`, `ui-polish`, `ui-refinement`, `visual-polish` e `dev-visible-polish` não são carregados em lugar nenhum (só existem no `electron.zip` e num script antigo em `.codex/`). `src/renderer/index.css` (107 KB) também não é importado. O site (`web/`) sobrepõe o app com `web/site-theme.css` e `web/site-layout.css`, todos os seletores em `html.site`. Em `index.css` há 1.262 regras, 88 seletores repetidos e 90 `!important`.
- Feito: (1) `index.css`: bloco novo no fim, menu lateral e cabeçalho com tokens do tema (`--color-sidebar`, `--brand-secondary` como dourado), sem gradientes no menu e no cabeçalho, cabeçalho de 78 px para 56 px. (2) `web/site-layout.css` e `web/siteTicker.ts`: faixa de cotações mais baixa (30 px), item mais compacto e botão para recolher (guardado em localStorage `site-ticker-collapsed`).
- Testado: typecheck (renderer e electron) passou; vitest 73 arquivos e 395 testes passaram (Node 20); build do renderer e do site passou; `siteTicker.ts` só tem o erro antigo de `import.meta.env`.
- Não testado visualmente: o preview do site chama o motor no Railway (produção) por padrão, então não foi usado para não gravar dados. A verificação visual fica com o Gabriel.
- Incidente: `npm rebuild better-sqlite3` com Node 24 apagou o binário local; restaurado com o prebuilt para Node 20 (`prebuild-install --target 20.20.2`). Não afetou dados.
- Não commitado. Arquivos: `src/renderer/styles/index.css` (+92), `web/site-layout.css` (+31/-5), `web/siteTicker.ts` (+17/-1).
- Pendente: análise visual; padronizar os tokens restantes; remover as camadas antigas de .app-sidebar/.app-topbar depois da aprovação; Fase 3.

### 2026-11-23 - Claude (NF 943 não aparecia na confirmação; consultas e planilhas)
- Pedido: a NF 943 (entrada da Villa MG, emitida pela Rodrigues) não conseguia virar confirmação. O Gabriel tinha revertido a importação dela às 15:10 com o motivo "ERRADO" (pelo app). Depois ele reimportou e a importação caiu na mesma nota cancelada ("Preencher XML em nota existente"), sem reativá-la. A chave duplicada bloqueia reimportação (`DUPLICATE_ACCESS_KEY` em `appRepository.ts`, linhas 2756–2763), e não há ação no app para reativar nota cancelada.
- Feito (direto no Neon, produção, com backup em `scratchpad/backup-nf943-2026-11-19.json`): (1) nota `2f69f1f0…` de CANCELED para CONFIRMED, e operação `f8af4d74…` de CANCELED para CONFIRMED; (2) contador `central_sync_state` de 4101 para 4102; (3) registros com revisão 4102 e `row_sha256` recalculado (método validado com dois registros intocados: sha256 do JSON com chaves ordenadas, como em `server/src/sync.ts`); (4) duas entradas em `central_change_log` (4102/1 e 4102/2) com usuário gabriel e dispositivo `c5793e2d`.
- Motivo: a alteração direta não gerava histórico de sincronização, então o site não recebia a reativação. Depois do passo 4, o site ainda não mostrava a nota na busca; falta confirmar com o Gabriel depois de sincronizar.
- Também feito (só leitura): comparativos de vendas por cliente (set–nov, em valor de nota, sacas e valor de serviço), com planilhas em `outputs/` (`comparativo-clientes-set-nov-2026.csv`, `comparativo-clientes-sacas-servico-set-nov-2026.csv`, `comparativo-clientes-sacas-servico-dia-1-a-23.csv`, `notas-grupo-lucas-sacas-servico.xlsx`). O xlsx tem 627 notas do grupo ENTRADA LUCAS (Muniz e Rodrigues com Villa, JH, Uni Grão e Souza e Meireles), com sacas e valor de serviço a R$ 1,00 por saca em fórmula, gerado com exceljs.
- Não publicado e não commitado. Nenhum código foi alterado.
- Pendente: confirmar no site a NF 943 na busca de confirmação; decidir se o registro cancelado da chave deve ser apagado para reimportação pelo app (o Gabriel preferiu o caminho do histórico); o Gabriel quer confirmar se a reimportação foi feita pelo app ou pelo site. Arquivo `Lucas.xlsx` em Downloads não é deste trabalho; não foi mexido.

### 2026-11-19 - Claude (regra da Valani para Primavera em Outra UF excluída pelo Gabriel)
- Pedido: o Gabriel excluiu a regra VALANI / PRIMAVERA COFFEE ROBUSTA / Outra UF (R$ 4,00) em Regras por saca. Perguntado se queria recriar, respondeu "A": manter a exclusão.
- Efeito: notas da Primavera fora da UF caem na regra geral da Valani (R$ 13,00 por saca). Não verifiquei quais notas foram afetadas.
- Feito: nada no código. Nenhuma regra foi recriada.
- Pendente: NF 986 continua em R$ 5,00 após reimportação. A regra da Primavera em Mesma UF (R$ 4,00) está correta; o recálculo de notas em aberto acontece ao salvar a regra, e o Gabriel pode fazer isso na tela.

### 2026-11-19 - Claude (tarifa de nota terceirizada usa o destinatário como contraparte)
- Pedido: a NF 986 (Futura emitindo para Primavera, cobrança da Valani) saiu a R$ 5,00/saca (regra geral) em vez de R$ 4,00 (regra da Primavera). O Gabriel confirmou o ajuste.
- Causa: em nota de empresa terceirizada (`isThirdPartyDocument`), a contraparte gravada era o emitente (`resolveCounterpartyLegalEntityForXml`), então a regra da Primavera não casava.
- Feito: em `electron/main/services/appRepository.ts`, notas terceirizadas passam a gravar como contraparte o destinatário (novo `resolveRecipientLegalEntityForXml`). Notas não terceirizadas não mudaram.
- Testado: typecheck e 11 arquivos de teste (xml-imports e charge-*) passaram, 74 testes.
- Pendente: a NF 986 já existente continua com a Futura como contraparte. Vale reimportar o XML ou atualizar esse registro antes de recalcular a tarifa. Esta alteração ainda não tem commit nem publicação.

### 2026-11-18 - Claude (PDF de confirmação: pagamento "A definir" quando não preenchido)
- Pedido: no PDF de confirmação (ex.: VCMG 0313), sem condição de pagamento informada, mostrar "Forma de pagamento: A definir" e "Prazo de pagamento: Não informado"; com a condição preenchida, seguir o negociado.
- Feito: em `electron/main/services/dealConfirmationFiles.ts`, helper `paymentLinesFor` usado nos dois modelos de PDF (compacto até 6 itens e paginado). Sem texto em `paymentTermsSnapshot` nem nas linhas de `deal_payment_terms`, mostra o padrão; com texto, mostra o negociado (no compacto com o prefixo "Pagamento:").
- Testado: `npm run typecheck` e `tests/deal-confirmations.test.ts` (24 testes) passaram. O PDF não foi conferido visualmente (sem poppler nesta máquina).
- Publicado: nada. Sem commit.
- Pendente: commit e publicação quando o Gabriel pedir.

### 2026-11-18 - Claude (alerta "Aguardando assinatura" saiu do painel)
- Pedido: o Gabriel pediu para retirar da tela de avisos do dashboard as confirmações sem assinatura (bloco "Outros alertas").
- Feito: em `src/renderer/pages/appStates/AppStatePages.tsx` o bloco deixou de listar `waitingSignatureConfirmations` e saiu do cálculo de `hasAlerts`. O cálculo no `appRepository.getDashboardAlerts` ficou intacto (só a tela mudou).
- Testado: `npm run typecheck` passou. Não testado na tela do site (não publicado).
- Publicado: nada. Sem commit.
- Pendente: commit e publicação no site quando o Gabriel pedir.

### 2026-11-18 - Claude (pedido para excluir todas as contas a pagar; não executado)
- Pedido: o Gabriel pediu para excluir todas as contas a pagar das duas empresas (Grão & Grão e Villa Coffee), porque as lançadas eram de teste e o financeiro vai relançar do zero. Também pediu para marcar como pagas, ignorar as vencidas, e por fim disse: "vou falar pro financeiro fazer do jeito que for melhor pra eles... eles fazem tudo manualmente".
- Feito: somente leitura na Grão & Grão Minas Gerais (tela de contas a pagar): 85 contas em aberto (70 vencidas, 10 a vencer em 7 dias, 5 depois). Não contei pagas, canceladas, pagamentos registrados nem recorrentes, nem as outras empresas. Não consegui a data de lançamento (a tela de detalhes não carregou). Nenhum dado alterado, nenhum código alterado.
- Decisões do Gabriel: não excluir nada agora; o financeiro trata as contas manualmente. Exclusão só com contagem exata, cópia de segurança antes e frase de confirmação do Gabriel.
- Pendente: nada para o agente. Se o Gabriel pedir a exclusão depois, falta acesso de leitura ao banco de produção (não configurado nesta sessão) e a contagem das pagas, canceladas, pagamentos e recorrentes das outras empresas.

### 2026-11-18 - Claude (empresa dona e conta pessoal em contas a pagar)
- Pedido: o Gabriel quer lançar contas de Villa MG, Villa ES, Grão MG, Grão SP e contas particulares, com separação para o contador (exportação por empresa).
- Feito: (1) no "Nova conta", campo "Empresa dona da conta" (começa na empresa em operação); (2) campo `is_personal` (migração 065) e checkbox "Conta pessoal" para conta única; (3) filtro por empresa e "Pessoais" na lista, com marcação "Pessoal" na linha.
- Decisão: a conta pessoal continua gravada numa empresa (a banco exige). Ela só é separada pelo campo. Não criei entidade "Particular" porque exigiria endereço fictício.
- Testado: typecheck (app e servidor), testes de contas a pagar e banco (18 passando). Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: a exportação TXT por empresa (aguarda o PDF com os códigos e o layout do contador); conferir na tela.

### 2026-11-17 - Claude (ajustes visuais na tela de cobranças, itens 1 a 4)
- Pedido: o Gabriel pediu para fazer os itens 1 a 4 da avaliação da tela de cobranças.
- Feito: (1) avisos de erro no site: um erro novo substitui o anterior (`web/siteToasts.ts`); (2) botão "Receber NF" discreto (`charge-receive-button`); (3) legenda das cores por empresa acima da lista de notas; (4) tabela "Operações encontradas fora da cobrança" com Status e Motivo na mesma coluna, sem rolagem horizontal. Também corrigi a regra de cor do grupo Grão em `chargeCompanyClass.ts` (GRÃO MG/SP caíam em terceiros).
- Testado: typecheck (app e servidor) e testes de cobrança (21 passando). Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela; commit e push se o Gabriel aprovar.

### 2026-11-17 - Claude (nota voltava "cliente solicitante não identificado" mesmo com cliente escolhido)
- Pedido: o Gabriel escolheu o cliente Neto no painel, preencheu valor e observação, validou a NF 2187 e ela voltou com "Cliente solicitante não identificado com segurança".
- Causa: a validação gravava `clientPartnerId: null` na resolução de cada nota quando não havia associação por nota. Isso sobrescrevia o cliente do painel (guardado nas configurações do lote), e o backend (`appRepository.ts`, ~linha 5260) marcava a nota como pendente.
- Feito: a resolução usa o cliente do painel quando a nota não tem um próprio (`OperationsPage.tsx`, validação). Typecheck e `tests/xml-imports.test.ts` (36 passando).
- Pendente: a NF 2187 ficou presa em "Em conferência" no lote antigo; associar o cliente na tabela de resultado (ou excluir e refazer). Conferir na tela. Sem commit.

### 2026-11-17 - Claude (valor por saca só desta nota, na tela de lançamento)
- Pedido: o Gabriel quer informar um valor por saca diferente só para uma nota, sem mudar a regra do cliente, direto na tela de lançamento.
- Feito: campo "Valor por saca desta nota" na coluna "Cliente e operação", com motivo obrigatório quando preenchido. Vai na resolução da nota (`manualRateValueCents` e `manualOverrideReason`), que o backend já aplica na criação da operação. Vazio = regra do cliente.
- Testado: typecheck e `tests/xml-imports.test.ts` (36 passando). Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela; confirmar que o valor chega à operação criada; decidir se a segunda operação (nota triangulada) também recebe o valor.

### 2026-11-17 - Claude (ajustes de espaço na importação XML)
- Pedido: o Gabriel pediu para diminuir o espaço vazio das colunas de detalhe e a altura da dropzone quando não há notas.
- Feito: estado vazio das colunas de detalhe mais baixo e dropzone mais baixa sem notas na fila (só CSS, no fim de `index.css`).
- Testado: typecheck. Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela; commit e push se o Gabriel aprovar.

### 2026-11-17 - Claude (volta às três colunas com visual mais moderno)
- Pedido: o Gabriel achou melhor as três colunas e pediu um CSS mais moderno e bonito.
- Feito: a tela voltou à grade de três colunas (fila de cartões à esquerda, dados no meio, fluxo à direita) e a tabela de revisão voltou para baixo, como antes. O painel lateral e as abas foram removidos. O CSS novo dá cartões com cantos arredondados e sombra suave, cartões de fila com seleção e destaque ao passar o mouse, rótulos discretos e campos com foco visível.
- Testado: typecheck e `tests/xml-imports.test.ts` (36 passando). Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela; commit e push se o Gabriel aprovar.

### 2026-11-17 - Claude (reorganização da tela de lançamento de notas)
- Pedido: o Gabriel pediu para fazer todos os pontos da avaliação da tela de lançamento de notas, incluindo a rolagem automática.
- Feito: a tela passou de três colunas para duas. À esquerda, a fila (com a dropzone compacta quando já há notas). À direita, abas "Nota" (dados e opções da nota) e "Cliente e operação" (cliente, compra/venda, UF). A aba de cliente mostra um "!" quando falta escolher o cliente, e a validação explica o que falta. Removido o botão "Ignorar por enquanto" duplicado da barra de ações. O texto "UF da venda" virou "UF da operação". Rótulos e mensagens da importação com acentos. A rolagem agora só acontece quando a seção não está visível (`scrollXmlIntoView`), e o sucesso da inspeção não rola mais.
- Testado: typecheck e `tests/xml-imports.test.ts` (36 passando). Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela (duas colunas, abas, dropzone compacta e rolagem); commit e push se o Gabriel aprovar.

### 2026-11-17 - Claude (últimos pontos abertos da importação XML)
- Pedido: o Gabriel pediu para fazer tudo o que faltava da importação XML.
- Feito: o aviso de nota terceirizada virou uma linha ("Empresa externa"), no mesmo formato do aviso "Outro CNPJ"; o bloco "Contrato desta nota", "Observações" e "O que esta nota tem" passou a ter uma coluna só (`xml-notes-block`), com os campos alinhados.
- Testado: typecheck e `tests/xml-imports.test.ts` (36 passando). Não testado na tela, porque a fila estava vazia.
- Publicado: nada. Sem commit.
- Pendente: confirmar na tela com uma nota na fila; commit e push se o Gabriel aprovar.

### 2026-11-17 - Claude (anexo de boleto no modal "Nova conta" de contas a pagar)
- Pedido: o Gabriel abriu o site e viu que o anexo não estava no lançamento real.
- Achado: a tela real é `AccountsPayablePage.tsx` (modal "Lançar conta"). O `QuickPayableForm` (commit `3c9b7af`) não é usado por nenhuma rota.
- Feito: o modal "Nova conta" tem o campo "Boleto ou comprovante" (conta única), e o arquivo é anexado antes de confirmar. Em conta mensal e parcelada, o campo não aparece.
- Testado: typecheck. Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: confirmar na tela; decidir se o `QuickPayableForm` fica ou sai.

### 2026-11-17 - Claude (anexo de boleto no lançamento rápido de contas a pagar)
- Pedido: o Gabriel pediu uma forma de anexar o PDF ou a foto do boleto na hora de lançar a conta.
- Feito: o formulário "Lançar conta" (`QuickPayableForm.tsx`, tela Contas a pagar) passou a ter o mesmo campo de anexos do assistente (`PayableAttachmentsStep`). O envio já anexava os arquivos depois de criar a conta (`createPayableFromForm`), então não mudou o backend.
- Testado: typecheck. Não testado na tela.
- Publicado: nada. Sem commit.
- Pendente: conferir na tela do app e do site (a seleção de arquivo usa o diálogo do sistema, como no assistente).

### 2026-11-17 - Claude (ajustes visuais finais da importação XML)
- Pedido: o Gabriel pediu para fazer os ajustes visuais que faltavam na importação XML.
- Feito: botão "Ignorar por enquanto" na mesma linha do card da fila (`index.css`, fim do arquivo); nome de emitente/destinatário limitado a duas linhas, com o nome completo no `title`; chave da NF-e em uma linha com botão "Copiar" (`OperationsPage.tsx`). As colunas continuam com a mesma altura.
- Testado: typecheck. Não testado no site.
- Publicado: nada. Sem commit.
- Pendente: o Gabriel conferir na tela e dizer se quer commit e push.

### 2026-11-17 - Claude (compra/venda definida por nota na importação XML)
- Pedido: o Gabriel colocou na fila uma nota em que a Villa é a destinatária (compra), mas o botão mostrava "Venda", porque o tipo vinha da aba "Notas emitidas", e não do XML. Pediu para corrigir.
- Feito: `inferXmlOperationType` (`xmlPreview.ts`) decide pelo XML: se a empresa própria é emitente, venda; se é destinatária, compra. Em `OperationsPage.tsx`, cada nota tem seu tipo (`xmlOperationTypeOverrides`): escolha manual > XML > botão geral. O tipo é enviado na resolução da nota (o backend já aceitava `operationType` por nota).
- Testado: typecheck e `tests/xml-imports.test.ts` (36 passando). Não testado no site.
- Publicado: nada. Sem commit.
- Pendente: a lista de clientes/fornecedores ainda usa o botão geral; numa nota de compra, a busca pode mostrar clientes em vez de fornecedores. Conferir na tela e decidir commit.

### 2026-11-17 - Claude (colunas da importação XML com a mesma largura)
- Pedido: o Gabriel achou que os cards das colunas ficam de tamanhos diferentes quando importa um XML e pediu para melhorar visualmente.
- Feito: em `src/renderer/styles/index.css`, as três colunas da importação (`.import-columns`) passaram a ter a mesma largura (`repeat(3, minmax(0, 1fr))`), nas duas regras (base e tela média), e `align-items` mudou para `stretch`, para as colunas terminarem na mesma altura.
- Testado: no site (`5e2d5b0`), as três colunas medem 492 px cada e 551 px de altura, medido pelo DOM.
- Publicado: commit `5e2d5b0`, enviado ao `master` e ao `codex/central-server-neon`.
- Pendente: nada. Os itens 3 a 5 da lista (nome longo do emitente, botão Ignorar na fila e chave da NF-e) não foram feitos.

### 2026-11-16 - Claude (botão "Entrar no sistema" travado na escolha de empresa)
- Pedido: o Gabriel mandou foto mostrando o botão "Entrar no sistema" desabilitado (cursor com sinal de proibido), no Chrome e no navegador do app.
- Causa provável: `OrganizationPickerPage` marca `submitting` como true e só volta a false se a página recarregar. Se `setActiveOrganization` ou `setActiveLegalEntity` falhar, o erro some e o botão fica travado. O `App.tsx` não tratava essa promessa.
- Feito: o picker agora captura o erro, volta o botão ao estado normal e mostra a mensagem. O `App.tsx` repassa a promessa. Não descobri qual chamada falhou no caso do Gabriel; a mensagem nova deve mostrar isso na próxima tentativa.
- Testado: typecheck. Não testado no site nem na tela.
- Publicado: nada, sem commit.
- Pendente: confirmar a causa real do erro quando a mensagem aparecer.
- Publicado: commit `eec549a` (picker), enviado ao `master` e ao `codex/central-server-neon`.

### 2026-11-16 - Claude (sessão do site entra sem senha ao reabrir o navegador)
- Pedido: o Gabriel disse que, ao fechar o navegador e voltar ao site, a sessão continua logada e não pede senha.
- Achados: o commit de produção `d1d3544` já contém o bloqueio de 30 min (`6da9aff`). O site guarda o identificador da sessão no `localStorage`, então ele sobrevive ao fechar o navegador. A tela de escolha de empresa aparecia antes da tela de bloqueio (`LockScreen`), e a troca falhava com sessão bloqueada, o que travava o botão.
- Causa não confirmada: a checagem de ociosidade no servidor é renovada pela consulta `authCurrentSession` que o `App.tsx` faz a cada 60 s. Se a aba continuar aberta (ex.: Chrome em segundo plano), a sessão nunca fica ociosa no servidor.
- Feito: a tela de bloqueio agora tem prioridade sobre o seletor de empresa (`App.tsx`). Testes `tests/session-timeouts.test.ts` (4) e typecheck passam.
- Pendente: decidir se a consulta de 60 s deixa de renovar a atividade (exige novo canal IPC), e confirmar se o Chrome ficou aberto em segundo plano.

### 2026-11-16 - Claude (botões Compra/Venda e Mesma UF/Outra UF sem destaque)
- Pedido: o Gabriel disse que os botões de Compra/Venda e Mesma UF/Outra UF não mostravam qual opção estava selecionada, e pediu para conferir na tela.
- Feito: o commit `f4051ad` já tinha corrigido a precedência do CSS, mas o destaque continuava invisível porque o CSS novo usava variáveis que não existem no tema (`--bg-accent`, `--surface-2`, `--border`, `--radius` etc.). Troquei por `--color-accent`, `--color-surface-muted`, `--color-border` (que existem em `src/renderer/styles/index.css`) com valores de reserva. Mesmo ajuste nos cards de detalhe e na barra de ações.
- Testado: no site (`index-BoM34nrw.css`, commit `f4051ad`), confirmei via DOM que a opção ativa estava com fundo transparente, causado pelas variáveis indefinidas. Não rodei o typecheck porque a mudança é só CSS.
- Publicado: commit `41964b1`, enviado ao `master` (deploy do Pages concluído com sucesso). O branch `codex/central-server-neon` teve um run do Pages com falha, mas o site público usa o `master`.
- Testado no site: a opção ativa de Compra/Venda e Mesma UF/Outra UF fica verde com texto branco, e a inativa fica bege. Conferido pelo Chrome, com a nota NF 3307 na fila (sem importar).
- Pendente: nada.

### 2026-11-16 - Claude (notas do CT-e fora da cobrança da ABC)
- Pedido do Gabriel: a planilha e o PDF da ABC mostram só as notas da ABC. As notas marcadas para o CT-e geram a planilha PHT separada, cobrando R$ 1,50 por saca, e o valor não entra no total da ABC. Gabriel respondeu "sim, pode implementar".
- Feito: migração 064 cria `cte_sheets` (uma planilha por cobrança, com valor por saca) e `cte_sheet_notes` (notas com NF, data, empresa, destino e sacas gravadas). Ambas entram nas listas de sincronização do desktop e do servidor. Ao criar o rascunho, `createCteSheetForCharge` reserva as notas só para copiar os snapshots, desfaz a reserva e grava a planilha. Notas com planilha ativa saem de "elegíveis", de "sem cobrança" e do resumo de repasses. Cancelar ou excluir a cobrança marca a planilha como CANCELED e libera as notas. `buildChargeCteDocument` gera o PDF/xlsx PHT a partir da planilha gravada.
- Tela: o cartão de CT-e aparece só na criação. A prévia da ABC não mostra mais a linha de CT-e. Os botões "PDF PHT (CT-e)" e "Planilha PHT (CT-e)" ficam sempre ativos; o servidor avisa se não houver planilha.
- Limite: cobranças antigas que já têm ajuste de CT-e continuam como estavam (o CT-e aparece na ABC delas). Só as novas seguem a regra.
- Testado: `tests/charge-cte-sheet.test.ts` (3 testes, fluxo completo: rascunho com CT-e, prévia da ABC sem CT-e, PHT xlsx e PDF, cancelamento libera as notas). Suíte completa 394/394. Typecheck do app e do servidor sem erros.
- Publicado: não. Sem commit. A tela não foi conferida no navegador.

### 2026-11-16 - Claude (PDF e planilha PHT no padrão do site)
- Pedido: a planilha PHT no padrão do site, e um PDF dela, para enviar ao cliente junto com a planilha da ABC.
- Feito: `buildChargeCtePdf` e `buildChargeCteWorkbook` em `electron/main/services/chargeDocuments.ts`, com o mesmo cabeçalho de marca, caixas, rodapé Grãonex e numeração do PDF de cobrança. A planilha tem título, cabeçalho escuro, linhas listradas, total de sacas, valor por saca e valor do CT-e como fórmulas. `chargeCteSheet.ts` ficou só com as linhas (`chargeCteSheetRows`). O repositório escolhe PDF ou xlsx (`buildChargeCteDocument`), canal `clientCharges:exportCteSheet` com `format`.
- Testado: `tests/charge-cte-sheet.test.ts` (4 testes). Amostras geradas com 9 notas em `scratchpadPHT-amostra.pdf` e `PHT-amostra.xlsx`. O layout do PDF não foi conferido em imagem (sem renderizador de PDF aqui).
- Publicado: não. Sem commit.

### 2026-11-16 - Claude (planilha PHT: notas do CT-e separadas)
- Pedido: "uma planilha separada com nome PHT só com essas notas cobrando 1,50", no modelo de `Área de Trabalhocontrole de vendasClientesABCPHT.xlsx`: colunas DATA | EMPRESA | SACAS | DESTINO | NF, uma linha por nota, e no fim ABC | FRETE | total de sacas | preço | valor total.
- Feito: `electron/main/services/chargeCteSheet.ts` gera o xlsx a partir do ajuste "CT-e" da cobrança (`readChargeCte`). Pega as operações cujas NFs estão no CT-e, agrupa por NF e empresa, soma as sacas e ignora sacaria. Total = soma das sacas (fórmula) × valor por saca gravado no CT-e. Ligado em `AppRepository.buildChargeCteSheet`, canal `clientCharges:exportCteSheet` (IPC, preload nos dois arquivos), e botão "Planilha PHT (CT-e)" na cobrança, desabilitado se não houver CT-e. Nome sugerido ao salvar: `PHT.xlsx`.
- Premissa a confirmar: o valor de R$ 1,50 é por saca (sacas × 1,50), como na planilha de exemplo (500 sc × 1,50 por nota). Se o Gabriel quis R$ 1,50 por nota, muda só a fórmula do total.
- Testado: `tests/charge-cte-sheet.test.ts` (3 testes). Suíte completa 394/394. Typecheck do app e do servidor sem erros.
- Publicado: não. Sem commit. A tela não foi conferida no navegador.

### 2026-11-16 - Claude (expiração de 12h e bloqueio por 30 min na sessão do site)
- Pedido: o Gabriel fechou o navegador, desligou o PC e ao voltar o site entrou sem senha. Pediu bloqueio após 30 min parado e expiração fixa de 12h. Respondeu "pode implementar o bloqueio de 30 minutos" e "pode fazer tbm a expiração fixa de 12h".
- Causa: o navegador guarda um id de sessão no `localStorage` (`web/electronRenderer.ts`) e a sessão do motor não tinha expiração (`expires_at` nulo).
- Feito: no login a sessão grava `expires_at` = 12h. Ao checar a sessão, se passou do prazo vira `EXPIRED` e volta para a tela de login. Se ficou 30 min sem uso (`last_activity_at`), vira `LOCKED` e pede a senha. O site conta 30 min sem toque, tecla, rolagem ou clique e bloqueia sozinho, e confere a sessão a cada minuto.
- Testado: `tests/session-timeouts.test.ts` (4 testes) e `tests/auth-security.test.ts` (14) passam. Suíte completa e typecheck do app e do servidor sem erros.
- Publicado: não. Sem commit. Afeta também o app desktop, que usa o mesmo serviço de sessão.

### 2026-11-13 - Claude (taxa por UF de destino)
- Pedido: cobrar do cliente Artur R$ 7,00/saca em vendas com destino no ES e R$ 5,00 em vendas com destino em MG. Gabriel respondeu "sim, pode implementar". Premissas assumidas: UF do destinatário da nota; vale para cobranças abertas (recalculadas ao salvar a regra), não para cobranças pagas/canceladas.
- Feito: regra de serviço ganhou `destinationStateUf` (migração 063, coluna nula em `service_rate_rules`). Regra com UF pontua 16 e vence a regra geral e a regra por empresa específica (8). UF vem do snapshot fiscal: destinatário, ou emitente quando o destinatário é a própria empresa. Notas sem UF no snapshot caem na regra geral. Regras da mesma UF no mesmo período são bloqueadas; UF diferente ou regra geral não conflitam. Tela de regras: campo "Estado do destinatario (UF)" e "Destino: XX" na lista.
- Testado: `tests/service-rate-destination-uf.test.ts` (2 testes; a taxa chega ao snapshot da cobrança). Suíte completa 387/387. Typecheck do app e do servidor sem erros. Testes de banco e backup passaram a esperar a migração 063.
- Publicado: não. Código não commitado. Regras do Artur ainda não cadastradas (dados ficam com o Gabriel, pela tela).
### 2026-11-12 - Claude (PDF de cobrança com emitente)
- Pedido: no PDF de cobrança, mostrar qual empresa emitiu cada nota (VILLA MG, VILLA ES, GRÃO MG, GRÃO SP, PRIME COFFEE); tirar "Dados podem ser ajustados no cadastro da empresa antes da emissão."; sugerir melhorias.
- Feito: coluna EMITENTE no PDF, na imagem de resumo e na planilha (primeira coluna da aba Operações). O nome curto é calculado ao ler a cobrança (`issuerShortLabel`, não gravado): emitente com CNPJ de empresa própria vira marca + UF; terceiro vira o começo do nome sem COMERCIO/LTDA etc. (`src/shared/utils/chargeIssuerLabel.ts`). Rotas antigas sem o campo usam o nome gravado. Frase do cadastro removida. TIPO mais estreito para o nome da empresa caber.
- Testado: suíte completa, typecheck e PDF de amostra renderizado (`outputs/amostra-cobranca-emitente.pdf`).
- Publicado: `820961b` e `d6fb831` (nome curto mantém DO/DE: "BOM DO GRAOS").
- Pedido seguinte: planilha (e PDF) com DAE muito repetitivos. Feito: `src/shared/utils/chargeDaeAdjustment.ts` lê os ajustes de DAE gravados (frete, nota, frete + nota). No PDF, os DAE saem num bloco "DAE - N NOTAS", uma linha por nota (data, NF, emitente, tipo e referência), sem a frase "registrado na nota fiscal" e com TOTAL DAE; observação só aparece se alguém escreveu outra coisa. Na planilha, a aba Ajustes virou Data | NF | Emitente | Empresa | Ajuste | Referência DAE | Efeito | Valor | Observações, com tipo/efeito em português, valor com sinal e linha Total. Amostras em `outputs/amostra-cobranca-dae.pdf` e `.xlsx`.

### 2026-11-13 - Claude (cópia dos dados do app desktop antes de desinstalar)
- Pedido: o Gabriel quer desinstalar o app desktop deste PC.
- Avisado: arquivos (confirmações assinadas, anexos, XMLs, PDFs) só existem na pasta local; o sistema não envia arquivos ao central. O desinstalador não apaga a pasta (`deleteAppDataOnUninstall: false`).
- Feito: o Gabriel abriu o app (rodapé "Servidor central sincronizado · revisão 3595") e fechou. Copiado `%APPDATA%\Sistema de Operacoes de Cafe Multiempresa` (database, documents, backups, settings, logs; sem caches) para `C:\Users\gabri\OneDrive\Backup Operacoes Cafe\App desktop 2026-11-13`. Conferido: database 48 arq/1.239 MB, documents 24.657/491 MB, backups 4.303/678 MB, settings 2, logs 2 — iguais à origem.
- Não desinstalar o Coletor GraoBase.

### 2026-11-13 - Claude (versão do parceiro: janela por cima e preço por empresa)
- Pedido: a janela "Versão para o parceiro" ficava cortada pelo topo/cotações/"Nesta página"; e poder cobrar um valor específico para uma empresa.
- Feito: a janela agora é desenhada no `<body>` (createPortal) com z-index 95, acima do topo e do "Nesta página". Nova seção "Preço por empresa (opcional)": escolhe a empresa de destino das notas da cobrança e informa R$/saca; vale no lugar do interno/externo para as notas daquela empresa (comparação sem maiúscula/acento). Backend aceita `companyRates` em `buildChargePartnerVersion`/`clientCharges:exportPartnerVersion`. Teste estendido.

### 2026-11-13 - Claude (notas com itens duplicados corrigidas)
- Pedido: "pode corrigir as notas duplicadas".
- Causa encontrada: em agosto/2026 (03–18/08), trocar o cliente de uma nota (ou regravá-la) criava um item novo idêntico com nova operação, em vez de substituir. Ex.: NF 5714 tinha vendas para MATHEUS, TERRA e 3× RAFAEL (cliente atual RAFAEL). Nada parecido depois de 18/08.
- Feito: `AppRepository.removeDuplicateFiscalDocumentItems(id, dryRun)` + IPC `fiscalDocuments:removeDuplicateItems`. Só age quando a soma dos itens passa do valor da nota; junta itens idênticos e mantém UMA operação por tipo (uma venda; na triangulada também uma compra), preferindo a já usada, depois a do cliente atual da nota (responsible/secondary), depois a mais recente; move a que fica para o item que fica; apaga as cópias (todas UNBILLED, sem cobrança/confirmação/conta a pagar), limpando operation_rate_history/billing_alert_ignores e repontando spreadsheet_import_rows. Bloqueia se alguma cópia estiver em uso. Testes em `tests/duplicate-fiscal-items.test.ts`.
- Aplicado em produção pelo site: 28 notas corrigidas (47 itens e 48 operações removidos): 236, 237, 238, 239, 392, 469, 5682, 5711, 5712, 5713, 5714, 5715, 5722, 5732, 5751, 5752, 5756, 5760, 5761, 5762, 5769, 5773, 5786, 6118, 6145, 6146, 6147, 81. Conferido depois: itens somam o valor da nota, uma operação por tipo, nenhuma órfã; sincronizado (revisão 3578).
- Bloqueada (não mexida): NF 391 (Villa ES, 05/08, 600 sc, cliente atual VALANI): 4 itens; 3 vendas VALANI cobradas em COB-2026-0001, 0002 e 0008 (R$ 2.400 cada, todas pagas em 28/08, sem PDF) + 1 venda YURI não cobrada. Aguardando o Gabriel dizer se as 3 cobranças pagas são reais.

### 2026-11-13 - Claude (versão da cobrança para o parceiro)
- Pedido: parceiro (ex.: Neto) recebe a cobrança com o nosso preço e manda uma relação para cobrar os clientes dele: tirar certas notas e usar o preço dele (ex.: R$ 4 interno, R$ 12 externo). Gerar isso no site sem alterar a cobrança original. Correios: o Gabriel disse que os preços estão certos e ajusta à mão se precisar.
- Decisões do Gabriel: cabeçalho igual ao nosso (empresa, logo, conta); não guardar (só gerar o arquivo); DAE/CT-e vêm marcados e ele desmarca o que não vai.
- Feito: `AppRepository.buildChargePartnerVersion` (tira operações/ajustes, aplica preço interno/externo nas notas que não são sacaria, recalcula subtotal/acréscimos/deduções/total, sem pagamentos nem notas já pagas; nada é gravado) + IPC `clientCharges:exportPartnerVersion` (PDF ou planilha, "... - versao parceiro.pdf/xlsx"). Tela: botão "Versão para o parceiro" na cobrança aberta (Cobranças), janela `ChargePartnerVersionModal.tsx` com preço interno/externo, lista de notas com marcar/desmarcar e valor novo x antigo, lista de DAE/CT-e/ajustes e total ao vivo. Teste em `tests/client-charges-ledger.test.ts`.

### 2026-11-13 - Claude (caso Correios e notas com itens duplicados)
- Lembrete `lembrete-planilha-correios` cancelado a pedido.
- Correios agosto: o PDF enviado ao cliente ("Correios 08-26.pdf") cobra 8.018 sc a R$ 13 (R$ 104.234) + NF 2446 de novo, 250 sc a R$ 7 (R$ 1.750), total R$ 105.984. Só agosto tem esse bloco. A NF 2446 no sistema não tem Financeiro, DAE nem observação que explique. As 24 operações de agosto da Correios estão UNBILLED (agosto foi cobrado pela planilha); setembro e outubro BILLED. As NFs 6463, 6564, 6565 e 6566 (26–28/08, Grão MG) estão lançadas no THADEU NOTAS, não na Correios.
- Achado: 23 notas de 03 a 18/08/2026 com o MESMO item repetido 2 a 5 vezes (soma dos itens = N × valor da nota; cada item com operação de sacas cheias). Ex.: NF 5712 Correios, R$ 702.000, 4 itens de 650 sc criados em 04/08 e 06/08 → serviço R$ 33.800 em vez de R$ 8.450. Notas: 5682, 6118, 6145, 6146, 6147 (NETO); 5712, 5713, 5722 (CORREIOS); 5714, 5715 (MATHEUS); 5711 (MARCELO); 5732, 5773, 5756, 5786 (WMP); 5751, 5752, 5761, 5762, 5760, 5769 (NOSSAS VENDAS); 391, 392 (YURI, Villa ES). Nenhuma depois de 18/08. 10 outras notas com 2 itens iguais somam certo (legítimas).
- NF 391 (YURI, Villa ES, 600 sc): 4 itens iguais; 3 operações cobradas em COB-2026-0001, 0002 e 0008 (criadas em 28/08 17:18–17:20, R$ 2.400 cada, cada uma com pagamento de R$ 2.400 em 28/08, sem PDF) — parece teste dos primeiros dias; a 4ª operação está UNBILLED a R$ 5.
- Nada alterado. Aguardando o Gabriel: (1) autorizar remover os itens/operações repetidos das notas não cobradas; (2) dizer se as 3 cobranças da NF 391 foram reais; (3) descobrir o R$ 7 da NF 2446; (4) se as 4 notas do THADEU NOTAS devem ir para a Correios.

### 2026-11-13 - Claude (melhorias: contas repetidas, velocidade e /consulta/)
- Pedido: "Pode fazer essas melhorias" (contas mensais/parceladas, velocidade, desligar /consulta/).
- Contas a pagar: parcelado aceita "Começa na parcela" (`firstInstallmentNumber`), valor de cada parcela (`installmentAmountCents`, alternativa ao total) e forma de pagamento/PIX; lança da parcela inicial até a última com o número certo (ex.: 18/22 a 22/22). Mensal: `generatePayableRecurringPeriod(id, n, payment?)` grava forma de pagamento/PIX; sem `payment`, copia do mês mais recente da mesma conta mensal (a tabela do modelo não tem coluna de PIX, nada de migração). Tela "Nova conta": campos "Total de parcelas", "Começa na parcela", opção "o valor é o total"; PIX obrigatório quando a forma é PIX. Teste novo em `tests/accounts-payable.test.ts`.
- Velocidade: medido `/health` ~0,19 s e `/ready` (com SELECT 1 no Neon) ~0,32 s, com picos de 1,4–1,8 s → ~0,13 s por consulta pela distância (Railway us-east4 x Neon São Paulo). O Railway não tem região na América do Sul; juntar exigiria migrar o Neon para os EUA (novo projeto, dump/restore, troca de DATABASE_URL, minutos fora do ar). Como o site usa SQLite local e sincroniza a cada 30 s, recomendado não migrar agora.
- /consulta/: o workflow do Pages não compila mais o mobile-viewer; /consulta/ vira redirecionamento para a raiz (igual /app/). Rotas do servidor do viewer continuam no ar.

### 2026-11-12 - Claude (DAE separados, conta da Grão SP e backup do Neon)
- DAE na cobrança (`9f76b59`): cada guia numa linha com o próprio valor, "DAE 2059" (da nota) e "DAE FRETE 2059", sem referência repetida. Ajuste que junta as duas guias é separado pelos valores do motivo gravado ("frete (...) R$ a + nota fiscal (...) R$ b"); se a soma não bater com o total, fica uma linha "DAE + DAE FRETE nnnn". Planilha: uma linha por guia; saiu a coluna "Referencia DAE".
- Contas a pagar de dezembro em diante: o Gabriel disse que o financeiro lança. Proposta descartada, nada gravado.
- Conta da Grão & Grão São Paulo (lida da NF 3305, dados adicionais): Santander 033, agência 3369, conta corrente 130040685, PIX CNPJ 16.594.876/0004-96. A gravação no cadastro (campos default*) foi bloqueada pela proteção de permissões; aguardando o Gabriel autorizar ou fazer pelo site.
- Correios NF 2446: expliquei o que a planilha mostra (cobrada a R$ 13 e de novo a R$ 7); motivo desconhecido.
- Depois, com autorização ("pode gravar"): conta da Grão & Grão São Paulo gravada nos campos default* (Santander 033, ag. 3369, cc 130040685, CONTA CORRENTE, titular GRAO & GRAO COMERCIO EXP LTDA, PIX CNPJ 16.594.876/0004-96); o resto do cadastro ficou igual.
- Backup do Neon configurado (autorizado "pode configurar"): History window de 6 h para 7 dias (Settings → Postgres) e snapshot diário às 00:00 UTC (21h de Brasília), guardado por 14 dias (Backup & Restore). Primeiro snapshot sai na próxima meia-noite UTC.
- Lembrete agendado (tarefa `lembrete-planilha-correios`, 13/11/2026 09:00) para rever com o Gabriel a NF 2446 da Correios.
- Neon (console logado pelo Gabriel): plano Launch; projeto operacoes-cafe-producao em AWS São Paulo, 1,16 GB. Restauração por histórico só das últimas 6 horas e nenhum snapshot/agenda. Nada alterado; recomendado aumentar a janela e agendar snapshot diário (custo pequeno), aguardando aprovação.

### 2026-11-12 - Claude (partes restantes: PDF de cobrança, repasses e proposta de dezembro)
- Pedido: "Pode fazer as partes restantes e me responda sempre em portugues".
- Feito (`4203185`): PDF de cobrança mostra, abaixo das notas já pagas, cada cobrança paga com valor e "pago em dd/mm/aaaa" e o TOTAL JÁ PAGO NO PERÍODO (data vem de `client_payments.payment_date`, agora em `ClientPaymentAllocation.paymentDate`); "RESUMO DA COBRANÇA" mostra "N notas · X sacas"; coluna TIPO some quando todas as notas (abertas e pagas) têm o mesmo tipo, e a EMPRESA ganha o espaço. Conferência de repasses: mostra "Carregando conferências…" até a lista chegar e busca clientes, conferências e saldos ao mesmo tempo.
- Proposta de dezembro em diante (`outputs/contas-dezembro-em-diante-para-conferir.xlsx`), nada gravado: 19 parceladas (361 parcelas futuras), 64 mensais (27 com valor que muda), 5 só de novembro. Limitações achadas: modelo mensal e grupo parcelado não guardam chave PIX, e o grupo parcelado sempre começa na parcela 1 ("17/22" viraria "1/5").
- Dúvidas para o Gabriel: MUSTANG 1/48 a R$ 48.000,00 por parcela (seria o total?); duas sequências DUETTO (1402 ED DUETTO 3/52 R$ 8.477 dia 15 e APARTAMENTO DUETTO 4/52 R$ 15.000 dia 25; em outubro havia 2/52 e 3/52 a R$ 13.000).
- Pendente: cópias de segurança do Neon (precisa do Gabriel logado no console do Neon).

### 2026-11-12 - Claude (contas de novembro importadas)
- Pedido: lançar no Contas a pagar as contas de novembro das planilhas NOV.pdf e NOV 2.pdf (Downloads).
- Decisões do Gabriel: todas em aberto (a coluna STATUS da planilha estava vazia; marcam pagas na tela); criar 7 categorias novas; tudo em Grão & Grão Minas Gerais (mesmo lugar das contas de outubro).
- Feito (produção, pelo site): categorias Imóveis, Veículos, Cartão de crédito, Salários e encargos, Condomínio, Consórcios e Seguros. 88 contas avulsas de novembro, total R$ 608.013,63 (igual ao TOTAL da planilha). Cada uma tem `internal_notes` "IMPORT-NOV-2026 #n (planilhas NOV e NOV 2)" (n = 1..88), o que permite conferir ou desfazer. Parcela fica no nome ("17/22"); chave PIX quando a coluna era chave; nome depois da chave vira favorecido (ISVAIR, ACÁCIO, ANDERSON, MAGDA, SINA); agência/conta do Bradesco em Observações. ENERGIA VILLA, CARTÃO PESSOA FÍSICA ROGERIO e COPASA VILLA vieram sem valor: ficaram em rascunho (amountStatus PENDING). Lista conferida em `outputs/contas-novembro-para-conferir.xlsx`.
- Código: aviso de rascunhos agora diz "Informar valor de ..." para conta sem valor (pede o valor, grava e abre a conta) e o texto "jeito antigo" saiu; a folha de controle pega a parcela do nome quando a conta não é de grupo parcelado (`114b8a7`).
- Não feito: contas mensais/parceladas para os próximos meses (só novembro foi lançado).

### 2026-11-12 - Claude (preços especiais por empresa de destino)
- Pedido: cadastrar os preços especiais achados nas planilhas antigas.
- Conferido no site: VALANI (Grão) já tinha regra INTERNA R$ 4 para PRIMAVERA COFFEE ROBUSTA (CNPJ 12.826.691/0002-47); as 80 notas da Villa ES para a Primavera já estão a R$ 4. Nas planilhas, a Primavera só aparece no bloco "VENDAS PRIMAVERA" a R$ 4 (nunca nos blocos de R$ 13/R$ 5), inclusive notas de WR Comércio e Futura (jul/2026).
- Feito (dado de produção, pelo site): regra `20ae44fb` VALANI + PRIMAVERA, EXTERNA, R$ 4,00, desde 1900-01-01, para a Primavera não cair nos R$ 13 quando a nota sair de outro estado. Nenhuma nota mudou de preço.
- Desfeito: criei e apaguei em seguida a regra CORREIOS + CAFE ROCINHA a R$ 7. A planilha "Correios 08-26" cobra a NF 2446 (250 sc) duas vezes: no bloco de R$ 13 e de novo num bloco à parte de R$ 7 (adicional, total R$ 20/saca); a NF 2666 fica só a R$ 13. Não é preço menor. As duas notas continuam a R$ 13 (regra `c564668c`), sem alteração.
- Sem regra nova: BRUNO + PORTO VERDE (R$ 7 = interno normal), NETO + RANCHEIRO (sem diferença nas planilhas), ABC + VASSULER (R$ 6 já cadastrado; o R$ 1,50 é CT-e).
- Pendente: o Gabriel dizer o que é o adicional de R$ 7 da NF 2446 da Correios; se for para cobrar, entra como acréscimo na cobrança de agosto (R$ 1.750,00), não como regra.

### 2026-11-12 - Claude (PDF de cobrança: acentos, favorecido e resumo por emitente)
- Pedido: itens 1, 2 e 3 das sugestões (acentos no PDF, favorecido nos dados de pagamento, resumo por emitente).
- Feito em `electron/main/services/chargeDocuments.ts`: textos fixos do PDF com acento (Prévia, Serviços, Não emitida, Emissão, Período, cobrança, já, Acréscimos, Deduções, Agência, não informada...). O texto de comparação `charge.notes === "PREVIA INTERNA"` não mudou. Dados para pagamento: "Favorecido" (titular da conta da cobrança, ou a razão social) e "CNPJ/CPF" (do titular; sem ele, a chave PIX se for CNPJ; senão o da empresa), agência e conta na mesma linha. Novo quadro "RESUMO POR EMITENTE" (notas, sacas/unidades e valor por emitente) antes dos dados de pagamento, só das notas desta cobrança.
- Testado: suíte completa (377), typecheck, build do servidor e PDF de amostra renderizado.
- Publicado: commit seguinte, nas duas branches.

### 2026-11-12 - Claude (aviso de saldo no repasse do LUCAS)
- Pedido: por que o repasse do LUCAS (09/11, 119 notas) dá "O valor informado supera o saldo disponível da nota." ao lançar mais R$ 1.000.000.
- Feito: só diagnóstico. O repasse 372ab69a, criado em 12/11 às 16:50 (concluído, 13 notas), repete 12 notas do 5b01894f (09/11): NFs 49, 50, 51, 52, 53, 54, 56, 57, 280, 281, 282 e 283. Ao ser concluído, ele consumiu parte do saldo dessas notas, e o repasse de 09/11 não salva mais com o valor cheio delas, seja qual for o pagamento. Nenhum dado alterado.
- Depois: o funcionário já ajustou o repasse de 09/11 (notas caíram para R$ 66.263.663,68 e os pagamentos foram para R$ 6.977.000).
- Feito em seguida, a pedido: cada nota da conferência traz `usedIn` (outros repasses não cancelados que a usam: nome, dia de criação em Brasília, situação e valor das notas do repasse). A tela mostra a etiqueta amarela "Nota já está no repasse LUCAS do dia 12/11/2026 (concluído, notas R$ …)" e conta, nas selecionadas, quantas já estão em outro repasse; não bloqueia. Ao passar do saldo, a mensagem (tela e servidor) lista as notas, o valor informado, o saldo e o outro repasse. Textos em `src/shared/utils/transferReconciliationUsage.ts`.
- Testado: suíte completa (372), typecheck, build do site e conferido no site real (Villa ES, repasse LUCAS de 09/11, sem salvar nada).
- Publicado: commits `f39a3b5`, `617a87e` e o seguinte, nas branches `codex/central-server-neon` e `master`.
- Observado: a lista de conferências mostra "Nenhuma conferência registrada" por alguns segundos enquanto carrega.

### 2026-11-12 - Claude (contas a pagar refeitas e folha de controle)
- Pedido: a operação de contas a pagar estava confusa. O Gabriel quer controlar **despesas gerais** (aluguel, energia, salários, impostos). No acerto de entrada, "nós pagamos" ao fornecedor, mas esse fluxo não é o foco agora.
- Diagnóstico: nenhuma conta tinha sido lançada.
  - **Defeito:** `PayablePaymentsPage` pagava sempre a **primeira conta em aberto**.
  - O assistente de 5 etapas vinha com valores fictícios ("Fornecedor avulso", R$ 1.000).
  - A conta nascia como rascunho.
  - A lista nem estava no menu.
- Feito:
  - `AccountsPayablePage.tsx` em `/finance/payables`, com o item "Contas a pagar" no menu Financeiro:
    - resumos clicáveis: Vencidas, Vencem hoje, Próximos 7 dias e Pago no mês;
    - abas A pagar, Vencidas, Pagas e Todas, mais busca e filtro de mês;
    - janela "Nova conta": só esta vez (draft + confirm), todo mês (template recorrente com `autoGenerateOnOpen` + generate) ou parcelado (`createPayableInstallmentGroup`);
    - categoria obrigatória, com "+ Nova categoria" (`createExpenseCategory`);
    - botão "Pagar" na linha: `createPayablePayment` + `allocatePayablePayment`, aceita pagamento parcial.
  - **Mensais:** o servidor gera N meses *depois do último gerado*. A tela pede só o que falta para chegar a 2 meses à frente do mês atual, porque antes cada abertura somava 3 meses.
  - `PayablePaymentsPage` virou só o histórico. "Visão financeira" aponta para Contas a pagar.
  - **Folha "Controle de despesas"** (`expenseControlPrint.ts`), no modelo das planilhas NOV/NOV 2 do Gabriel:
    - faixa verde, colunas DATA | FAVORECIDO | VALOR | STATUS | CHAVE PIX;
    - parcela em roxo, contas pagas com "PAGO" e parciais com "PAGO x";
    - TOTAL em amarelo, mais "Já pago" e "Falta pagar";
    - botão "Imprimir controle" do mês filtrado ou do mês atual; abre uma janela e chama a impressão.
- Testado no site local: conta avulsa, mensal e parcelada; pagamento parcial e total; categoria nova; abrir 3 vezes não duplica as mensais; prévia da folha. No site real, a página abre (sem lançar nada).
- Pendente:
  - os anexos de boleto e comprovante ficam só nos detalhes da conta (tela antiga);
  - acertos de entrada por saca (Lucas, Leo ES…) seguem no fluxo antigo.

### 2026-11-12 - Claude (velocidade e polimento, etapa 2)
- **Velocidade** (`aaefe0d`):
  - 8 telas trocaram "uma consulta por cliente" (`listPartnerLegalEntities` em loop) por `listPartnerLegalEntitiesForPartners`: Cobranças, Conta-corrente, Regras por saca, Regras de entrada, Resumo/AppStates, Acertos de entrada, Confirmações e Notas.
  - Cobranças: o load roda em paralelo.
  - Notas: duas rodadas paralelas no lugar de uma fila de 8; o status do coletor espera 1,5 s.
  - Medido no site real: Cobranças de 2,4–2,9 s para 0,9 s; Notas de 2,4–2,8 para 1,2–1,6 s; Confirmações de 0,8 para 0,4 s.
- **Polimento (CSS e JS só do site):**
  - Telas vazias: `ensureEmptyStates` (siteLayout.ts) marca mensagens "Nenhum/Nenhuma" sozinhas com `.site-empty` (caixa tracejada e ícone, como a `.ui-empty` do Resumo). Dentro de `td`, alinha à esquerda.
  - A barra de botões principais no fim da seção **não fica mais presa** (cobria linhas de tabela).
  - Botão desativado: cinza claro legível, no lugar do verde com 50% de opacidade.
  - Tabelas: removido o `min-width: 920px` de `.table-row/.table-head` (regra do app para telas ≤1366 px). Detalhe da cobrança com colunas flexíveis.
  - Auditoria no site real, em 19 telas, sem estouro e sem colunas espremidas: 375, 1024 e 1366 px.
- Visto às 12:29: o **coletor da Grão** estava sem varredura desde 11:05 (PC da Grão). Provável mesma causa do da Villa: os atalhos HKCU Run e Inicializar abrem o coletor com o usuário e ele trava. Avisei o Gabriel.

### 2026-11-12 - Claude (desktop aposentado; coletor Villa com entradas)
- Conferido, antes de aposentar o programa: o SQLite local e o site batem.
  - ENTRADAS NOTAS Grão: 259 notas e 263 operações. ENTRADAS NOTAS Villa: 1.526 notas e 1.528 operações.
  - Revisão 3476 dos dois lados. Nada ficou preso no PC.
- Coletor Villa (`C:\ProgramData\GraoBase\Coletor`):
  - `xmlRoot` foi de `C:\Vulpe\NFe` para **`C:\Vulpe`**, para incluir `C:\Vulpe\XML Terceiros\<empresa>\<AAAAMM>\Down`, onde ficam as notas de entrada. O filtro do coletor aceita a nota se o emitente **ou o destinatário** está em `emitterCnpjs`.
  - O Gabriel rodou como administrador `outputs/COLETOR-VILLA-INCLUIR-ENTRADAS.cmd`, que chama `outputs/coletor-villa-incluir-entradas.ps1`. Backup gravado: `coletor-config.json.antes-entradas-20261112-103718.bak`.
  - Primeira varredura: 8.273 arquivos inspecionados e 764 enviados, em cerca de 18 min. O monitor fica em "Sem sinal" durante esse tempo, porque o heartbeat só sai no fim da varredura, e a vigilância chegou a reiniciar o coletor uma vez.
  - As varreduras seguintes levam ~1 min. A fila do servidor da Villa passou de 667 para 2.447 arquivos.

### 2026-11-12 - Claude (central religa sozinho, coletor Villa e carrossel)
- **Sincronização do site OFFLINE após atualizações** (`7788f6e`):
  - O token do central fica só na memória do motor. Com o login persistente, ninguém digitava a senha após o deploy e o motor ficava sem sincronizar; o monitor do coletor mostrava "Entre no servidor central".
  - Agora `ensureCentralSession` (host.ts) religa com a senha guardada (`CentralCredentialStore.usernames()` + load) ao subir e a cada chamada; em falha, tenta de novo após 1 min.
  - Conferido em produção: ONLINE após reiniciar.
- **Coletor Villa (este PC, VILLACOFFEE)** travado desde 11/11 18:22:
  - Às 08:56 a entrada Run do HKCU e o atalho da pasta Inicializar abriram o coletor como `gabri`. Os arquivos em `C:\ProgramData\GraoBase\Coletor` só aceitam gravação de SISTEMA/Administradores, então ele não gravava nem varria, e a vigilância (SYSTEM) achava que estava rodando.
  - Encerrei os processos do usuário e a vigilância reabriu como SYSTEM às 09:12. Os dois coletores ficaram OK.
  - **Feito, com autorização do Gabriel:** removidas a entrada Run "ColetorGraoBase" do HKCU e o atalho "Coletor GraoBase.lnk" da pasta Inicializar. O coletor agora inicia só pelas tarefas do SYSTEM (Inicialização e Vigilância).
- **Carrossel de cotações em reais** (`e7b5be7`, `3f45e2d`, layout em seguida):
  - O Gabriel pediu igual ao do projeto pessoal dele; foi feito do zero, sem olhar o código de `operacoes-cafe-web` (regra de não compartilhar código).
  - `server/src/market.ts`: `GET /v1/market/quotes`, público, cache de 10 min. Fontes:
    - café arábica e conilon: CEPEA/Esalq (`cepea.org.br/br/indicador/cafe.aspx`, tabelas `imagenet-indicador1/2`), R$/saca;
    - dólar, euro e ouro: AwesomeAPI, que recusa a Railway; reserva no Yahoo (`BRL=X`, `EURBRL=X`, `GC=F`); ouro em R$/g;
    - Ibovespa: Yahoo `^BVSP`.
  - `web/siteTicker.ts`: faixa abaixo do topo, para no hover, respeita reduced-motion e se atualiza a cada 10 min.
  - Layout: `.app-main:has(> .site-ticker)` ganha uma linha própria na grade.
  - Teste: `market-quotes.test.ts`.
- Observação: logo após um deploy, o Resumo pode mostrar zeros por alguns segundos, até o motor religar e sincronizar. Recarregar resolve.

### 2026-11-12 - Claude (recibos de pagamento de notas)
- Pedido: gerar recibo **exatamente** no modelo `Recibo de Pagamento DLG 652.pdf` (Área de Trabalho\Recibos), com os dados das notas selecionadas e da empresa em operação, nas duas direções. O logo da empresa em operação vai abaixo do nome quando ela assina; quando assina a outra empresa, sai sem logo.
- Feito (`8863536`):
  - **Tela:** Recebimentos > **Recibos de pagamento** (`/invoice-receipts`, `InvoiceReceiptsPage.tsx`).
    - Modo "Nós recebemos": notas OUTBOUND da empresa em operação; ela assina, com o logo.
    - Modo "Nós pagamos": notas INBOUND; o vendedor assina, sem logo.
    - Busca e período; 100 notas por vez com "Mostrar mais"; marcar várias.
    - Campos editáveis: valor, data, sacas e mercadoria. Prévia igual ao PDF.
  - **Regras dos dados** (`listInvoiceReceiptInvoices` / `getInvoiceReceiptDraft`):
    - Vendedor = emitente da nota; comprador = destinatário. Os dados vêm do `fiscal_snapshot_json` (XML). Sem XML, vêm da empresa própria e do `partner_legal_entities`; o que falta da empresa própria é completado pelo cadastro.
    - Notas de outro vendedor ou comprador geram aviso e bloqueiam a geração.
    - Valor = soma das notas; sacas = soma dos itens; mercadoria "café em grão cru arábica/conilon".
  - **Texto e PDF:**
    - `src/shared/utils/invoiceReceiptText.ts`: texto, endereço e cidade/data; "– cidade" preso por espaço não separável.
    - `src/shared/utils/currencyInWords.ts`: valor por extenso.
    - `electron/main/services/invoiceReceipt.ts`: PDF pdf-lib Helvetica 12, parágrafo justificado com negritos, título sublinhado, linha e nome centralizado, logo via `resolveBrandingLogoBytes`.
  - Calibrado pelo modelo: as 7 primeiras linhas quebram nas mesmas palavras do original.
  - **Canais:** `invoiceReceipts:listInvoices`, `invoiceReceipts:getDraft`, `invoiceReceipts:exportPdf`. O arquivo se chama "Recibo de Pagamento <outra empresa> <notas>.pdf".
- Testes novos: `invoice-receipt.test.ts` (texto idêntico ao modelo, soma de duas notas, aviso de comprador diferente, PDF válido) e `currency-in-words.test.ts`. 371 testes passam.
- Testado no site local com notas reais da Villa MG nos dois modos, no computador e no celular.

### 2026-11-12 - Claude (região da Railway e Clientes mais rápido)
- **Decisão do Gabriel:** o programa desktop não será mais usado, só o site. Não há mais versão do desktop a publicar.
- **Railway:** o serviço `mindful-peace` passou de US West (sfo) para **US East (Virgínia, us-east4)**. O volume foi migrado junto, com alguns minutos fora do ar. Feito com o Gabriel logado.
  - Medido de cá: `/health` foi de ~0,28 para ~0,20 s e `/ready` (com banco) de ~0,47 para ~0,31 s. O Neon fica na costa leste.
  - O login sobreviveu à troca de região e ao deploy seguinte (volume + `940284a`).
- **Clientes e empresas** (`9728628`):
  - Novo canal `partnerLegalEntities:listForPartners` (repository `listPartnerLegalEntitiesForPartners`, uma consulta UNION para todos os clientes), que substitui ~150 chamadas `partnerLegalEntities:list`.
  - A busca recarrega só a lista de clientes, não mais todas as empresas.
  - Teste novo confere que o resultado é igual ao das consultas uma a uma; 368 testes passam.
- **Medição no site real**, depois de tudo, em segundos até a tela ficar completa. Nenhuma tela bloqueia com a tela de carregamento.

  | Tela | Tempo |
  |---|---|
  | Entrar | 3,4 (era ~5) |
  | Clientes | 0,3 (era 2,4) |
  | Notas | 2,4 a 2,8 (era 3,2) |
  | Resumo | 1,6 (era 1,9) |
  | Cobranças | 2,1 |
  | Conta-corrente | 0,3 |
  | Confirmações | 0,8 |
  | Repasses | 0,6 |

- Ainda dá para melhorar:
  - Notas: `xmlFiles:vulpeDevStatus` (~0,7 s) roda antes da lista.
  - Cobranças: `legalEntities:list` levou 1,1 s nesta medição.

### 2026-11-11 - Claude (volume Railway e login persistente)
- Pedido: criar o volume da Railway junto com o Gabriel (logado no navegador do app).
- **Railway:** no projeto `proud-delight`, serviço `mindful-peace`, foi criado o volume `mindful-peace-volume`, montado em `/data`, região sfo. Mudanças aplicadas com "Deploy Changes". O `server/src/index.ts` já usava `/data/engine` quando `/data` existe.
- **Só o volume não bastava** (`940284a`):
  - O mapa navegador→sessão (`sessions`/`activeScopes` em host.ts) ficava só na memória. Agora é gravado em `<dataDir>/web-sessions.json` (0600), e as sessões continuam no banco do motor.
  - A chave do `safeStorage` do electronShim era sorteada a cada processo, e as senhas do central em `central-credentials.json` deixavam de abrir após reiniciar. Agora fica em `<dataDir>/.storage-key` (0600). A variável `ENGINE_STORAGE_KEY` (base64, 32 bytes), se definida, tem prioridade.
  - O index.ts passa `ENGINE_DATA_DIR` ao shim.
- Testado localmente: login, motor reiniciado, página recarregada continua logada (pede só a empresa, como sempre). 367 testes passam.
- Publicado: Railway `/health` = 940284a.
- Efeito: a partir da próxima atualização, ninguém precisa entrar de novo e a sincronização do motor segue sem novo login. A atualização que acabou de entrar ainda pediu login uma última vez.

### 2026-11-11 - Codex (planilha de vendas de novembro atualizada)
- Pedido: atualizar `C:/Users/gabri/OneDrive/Área de Trabalho/VENDAS 11-26.xlsx` com as notas disponíveis no Operações Café.
- Fonte: banco local consultado somente em modo leitura; nenhuma alteração feita no banco do programa.
- Critério: operações de venda confirmadas, com documento confirmado e não cancelado, de novembro/2026.
- Resultado: 222 notas fiscais (237 operações consolidadas por NF), de 02/11/2026 a 10/11/2026, totalizando 71.157,736333 sacas.
- A aba `DADOS` foi preenchida preservando o modelo; a aba `RESUMO` foi recalculada com as tarifas efetivamente aplicadas no mês. A tarifa variável de JOÃO MÁRIO foi registrada pela média ponderada para manter o valor financeiro exato.
- Novos clientes adicionados ao resumo: ISABELA KATUAI, RHOWIN e YURI MG.
- Validação: arquivo exportado, reaberto e recalculado; nenhuma ocorrência de `#REF!`, `#DIV/0!`, `#VALUE!`, `#NAME?` ou `#N/A`; prévias visuais das duas abas conferidas.
- Saída: `outputs/01a0ca6f-27e8-7743-8958-a0a8a9e6d7c6/VENDAS 11-26 - ATUALIZADA 11-11-2026.xlsx`. O original da Área de Trabalho foi preservado.

### 2026-11-11 - Claude (polimento visual, etapa 1)
- Pedido: polir o site inteiro. Exemplos dados: botões pretos com texto preto; confirmação abrindo atrás da janela de cadastro; caixas de seleção; tela de carregamento.
- Feito (`6e5f8cb`):
  - **Camadas (index.css, vale também para o programa):** a confirmação `.ui-dialog` foi para o z 90 (estava em 50, abaixo da janela de cadastro, z 70) e os avisos `.ui-toast` para 120 (estavam em 60).
  - **Janelas de cadastro no site (site-theme.css):** o cabeçalho e o rodapé ficaram claros. No rodapé preto, "Fechar" (`data-tone=quiet`: transparente com texto escuro) ficava invisível. O fundo tem desfoque leve, e a confirmação ganhou largura e espaçamento padrão.
  - **Botões discretos** (Fechar, Cancelar, Voltar, Limpar) ganharam borda leve.
  - **Caixas de seleção:** tamanho de 17 px, cor do site (`accent-color`), sempre ao lado do texto (`label:has(> input[type=checkbox])` em form-grid, inline-check e checkbox).
  - **Carregamento (providers.tsx + index.css):** cartão com spinner verde, "Processando..." e, depois de 5 s, "Ainda trabalhando...".
  - **Cartões em grade** (Configurações, Resumo, Cafés armazenados, Assistente): a margem de `.ui-card + .ui-card` desalinhava o primeiro cartão. Ela foi zerada nas grades, e `.cards > .ui-card` passou a usar `align-content: start`.
- Auditoria automática no site local, em todas as rotas e nas janelas de cliente, empresa e regra: verificados contraste de texto, caixas de seleção acima do texto e áreas escuras com botões. O único caso encontrado foi o rodapé das janelas. A confirmação foi conferida por cima da janela, com a opção cancelada.
- Próximas etapas possíveis: estados vazios, padronizar tabelas e detalhes de nota e cobrança, revisar no celular.

### 2026-11-11 - Claude (repasses: CNPJ em qualquer cliente)
- Pedido: com o cliente ALCA e a empresa FRANCA escolhida no filtro, apareciam só as notas da FRANCA lançadas no ALCA. Faltavam as que foram lançadas no KATUAI.
- Feito (`7259ff8`):
  - `listTransferReconciliationInvoices` aceita `partyDocuments`: todas as notas com esse destinatário (venda) ou emitente (compra), em qualquer cliente. Também inclui as notas já salvas na conferência (`reconciliationId`), para reabrir sem perder nenhuma.
  - Ao salvar, o CNPJ das notas escolhidas é passado para a validação, que aceita as notas de outros clientes.
  - A tela recarrega a lista ao trocar o filtro de empresa. As notas de outro cliente aparecem com "Lançada em KATUAI".
  - A empresa em operação continua filtrando.
  - Teste novo em `transfer-reconciliations.test.ts`; 367 testes passam.
- Publicado: Railway e Pages. Desktop: só na próxima versão.

### 2026-11-11 - Claude (repasses responsivo)
- Pedido: conferir a responsividade da Conferência de repasses.
- Problema: em 1366 px a tabela de notas, com `min-width: 1100px`, alargava a coluna do formulário e ficava cortada embaixo do card de totais. Os campos do topo ficavam espremidos, e no celular o botão "Continuar para pagamentos" saía da tela.
- Feito (`0809c62`, CSS só do site em `web/site-layout.css`, e `data-label` nas células da tabela):
  - `.transfer-page` virou container (`transfer`). Os breakpoints são do espaço real do conteúdo.
  - Até 1320 px de container, os totais saem da coluna lateral e viram uma faixa acima do formulário, sem flutuar por cima das notas. Os botões Salvar e Concluir ficam na faixa.
  - As colunas da tabela ficaram flexíveis, sem largura mínima. Até 860 px, cada nota vira um cartão de 3 colunas com o nome de cada campo; até 520 px, de 2 colunas.
  - Campos e pagamentos usam auto-fit; o título e a barra de busca quebram linha.
- Conferido: sem overflow em 1920, 1366, 1000 e 375 px, nas etapas de notas e de pagamentos.

### 2026-11-11 - Claude (repasses por empresa)
- Pedido: na seleção de notas da Conferência de repasses, mostrar só as notas faturadas pela empresa em operação. Exemplo: em Villa MG, só as da Villa MG; em Grão MG, só as da Grão MG.
- Feito (`b4660e3`):
  - `listTransferReconciliationInvoices` devolve o `ownLegalEntityId` da nota.
  - A tela filtra pela `profile.defaultLegalEntityId` (a empresa em operação). Uma nota já marcada na conferência continua visível, para poder ser desmarcada.
  - O contador mostra "N nota(s) de <empresa>".
- Testado no site local com o cliente ADRIANO D E G, que tem 6 notas: em Villa MG aparecem 4; em Grão MG aparecem 0, porque as outras 2 são da Grão SP.
- Publicado: Railway e Pages.

### 2026-11-11 - Claude (DAE da nota fiscal)
- Pedido: além do DAE de frete, cobrar o DAE referente à nota fiscal no mesmo esquema (marcar e informar o valor), e melhorar o visual das caixas de seleção abaixo de "Observações desta nota".
- Feito (`0888f3a`). É o trabalho não commitado que o Codex viu, agora entregue.
  - Migração `062_fiscal_document_invoice_dae` cria a tabela própria `fiscal_document_invoice_daes`, com uma linha por nota: reference e amount_cents. Ela está em `CENTRAL_SYNCED_TABLES` e em `SYNCED_TABLES`.
  - Foi uma tabela, e não uma coluna em fiscal_documents, porque um PC em versão antiga reenviaria a nota sem a coluna e apagaria o valor. Tabela desconhecida, a versão antiga ignora.
  - `appRepository`: `withInvoiceDae`, `invoiceDaeMap` e `saveInvoiceDae`. Os campos `invoiceDaeReference` e `invoiceDaeAmountCents` entram no FiscalDocument, no create/update, nas resoluções da importação XML e nos esquemas.
  - Na reserva da cobrança, o DAE de frete e o DAE da nota da mesma NF viram um único ajuste, porque há um índice único por nota em cada cobrança. A descrição é "DAE de frete e DAE da nota referentes a NF X" e o motivo traz os dois valores.
  - Os alertas do Resumo somam o DAE da nota.
- Telas:
  - Na importação de XML, as opções viraram o bloco `.note-options` (Financeiro, DAE de frete, DAE da nota fiscal), com a caixa ao lado do título, uma explicação e os campos abrindo quando a opção é marcada. CSS em `src/renderer/styles/index.css`.
  - No detalhe da nota há a seção "DAE da nota fiscal".
  - A prévia da cobrança mostra uma linha para cada DAE.
- Testes: 366 passam, incluindo um teste novo de DAE da nota somado ao de frete. Os testes que fixam o nome da última migração foram atualizados. No site local, importei um XML com DAE da nota de R$ 150 e o valor foi salvo na nota.
- Publicado: Railway e Pages (master). Desktop: só na próxima versão; até lá o DAE da nota deve ser lançado pelo site.

### 2026-11-11 - Codex
- Pedido: depois de alguns dias sem tokens, conferir o que foi feito no período sem refazer trabalho do Claude.
- Feito: releitura integral deste registro; conferidos `git status`, histórico desde `7494eee`, commits-chave da migração, estado remoto e produção. A importação por planilha e os blocos seguintes já tinham sido implementados pelo Claude; o site completo passou a reutilizar o motor e as telas do app, recebeu melhorias visuais, responsivas e de desempenho, além de PNG e importação de pasta XML.
- Verificado em produção: `/health` saudável no commit `769b4f5`, `/ready` com banco conectado e `graobase.com.br` respondendo 200. O Git local e remoto estão em `ff4743f`; os commits posteriores ao servidor são de site/layout.
- Preservado: 14 arquivos rastreados atualmente alterados por outro trabalho em andamento (DAE próprio da nota fiscal, separado do DAE de frete), além dos arquivos locais não rastreados já conhecidos. Nenhum código, banco local ou `tmp/importar-thadeu*` foi alterado nesta auditoria.
- Publicado: nada.
- Pendente: decidir a próxima tarefa somente depois de o trabalho não commitado do Claude ser concluído ou claramente entregue, para evitar sobreposição.

### 2026-11-11 - Claude
- Pedido: primeiro o site (funcionamento, visual, responsividade); as notas antigas ficam para depois. Railway (volume) a ver junto com o Gabriel logado.
- Feito (`769b4f5`):
  - `electronShim`: `BrowserWindow.webContents.executeJavaScript` devolve o SVG do comparativo (extraído do `image.src`) como data URL. "Escolher pasta" (`openDirectory`) junta os uploads em `web-uploads/pasta-<uuid>`; na pasta temporária da chamada, o rmSync do fim apagaria os arquivos antes do inspect.
  - `web/electronRenderer.ts`: download ou clipboard com bytes SVG (.svg/.png) vira PNG por canvas 2x. `deliver` passou a ser async. "Escolher pasta" sem filtro envia só .xml.
  - Testado no site local: comparativo PNG 3200×2320 (salvar e copiar), imagem da cobrança PNG 2200×1796, selectFolder + inspect com 3 XMLs da Vulpe.
- `b3579dd`: o teste `operational-management-api` tinha due_date 2026-11-10 e falhou em 11/11 (OVERDUE). Agora usa 2099.
- Publicado no Railway e no Pages (09:53).

### 2026-11-10 - Claude
- Pedido: seguir os próximos passos e corrigir a responsividade do site inteiro (o conteúdo saía dos cartões ao diminuir a janela).
- Feito:
  - `00e308d`, responsividade, só em `web/site-layout.css`:
    - `.ui-page-section` e `.import-column` com `grid-template-columns: minmax(0,1fr)`, e min-width 0 nos blocos e filhos. O "grid blowout" fazia a coluna implícita crescer até a tabela.
    - `.import-columns` em auto-fit. Resumo e Cobranças viram uma coluna abaixo de 1.250 px.
    - Cartões de resumo em auto-fit com minmax(240px).
    - `.ui-filter-bar` flex, `.charge-cte-card` em auto-fit e select com max-width 100%.
    - Detector de transbordo rodado em 15 telas a 1.000, 1.100 e 1.366 px e no celular: nada fora dos cartões.
  - `8907745`: `getFiscalNumberingAudit` lê os cancelamentos (-eve.xml, 110111/135) de `C:\Vulpe\NFe`. Das 99 vendas "não lançadas" da Villa MG, 52 eram canceladas. Lista das 47 (+2 de novembro) em `outputs/villa-mg-vendas-nao-lancadas.csv` (fora do git).
  - 9 notas tpNF=0 da Grão analisadas, sem mexer em nada:
    - NF 5679 e 5763 (ARAPONGA, só cliente) são compras de produtor.
    - NF 6808, 6810, 6811, 6818, 6821, 6860 e 6867 são "ESTORNO DE NF-E NAO CANCELADA NO PRAZO LEGAL" das vendas 6766, 6741, 6740, 6529, 6782, 6823 e 6737 (KATUAI, BRUNO MAIS BRASIL, EXCELENCIA 3.5 em cobrança PAGA, THADEU, RAFAEL x2, EVANDRO), e essas vendas seguem ativas.
    - Proposta ao Gabriel, aguardando ok: cancelar os 7 estornos e as 6 vendas não cobradas, a 6782 só depois de ele conferir, e 5679/5763 viram compra.
- Não feito:
  - Coletor Villa: `C:\ProgramData\GraoBase\Coletor\coletor-config.json` exige administrador. Criei `coletor-config.json.antes-vulpe-raiz.bak`. O Gabriel vai trocar o xmlRoot para C:\Vulpe e reiniciar o coletor.
  - Login que não cai: adiado. Ao reiniciar, o motor perde também o token do central (só volta quando alguém entra). Manter as sessões deixaria o site sem sincronizar sem aviso. Precisa de uma credencial de serviço do motor junto ao central.
- Pendente do Gabriel: abrir o programa para sincronizar as 259 entradas da Grão (ainda não sincronizadas às 17:47).

### 2026-11-10 - Claude
- Pedido: a próxima parte da reorganização visual.
- Feito (`bb8e94f`, só no site):
  - `ensureSearchPicker`: `.vulpe-search-actions` vira select + "Buscar notas emitidas/recebidas", que clica no botão original escondido. A escolha fica em `localStorage` "site-vulpe-search-choice".
  - O menu "⋯" também vale para duas ações quando a segunda é de perigo. Regras por saca caiu de 13.754 para 8.791 px.
  - `ensureDesktopOnlyHidden` esconde Backups, Criar backup, Restaurar, Retenção, Diretórios e Perfil da instalação, nas Configurações e no menu.
  - `sitePage`: `DEFAULT_CLOSED` (warehouse-stock: "Ajustar estoque manualmente") e reconhece `.warehouse-panel__heading`.
  - `.charge-context-note` fica numa linha.
- Testado no site local: a busca da Villa ES pelo seletor carregou 27 NF-e, sem gravar; mais typecheck, eslint, vitest e build. Publicado no Pages às 17:43.

### 2026-11-10 - Claude
- Pedido: aplicar as melhorias visuais sugeridas na varredura ("do jeito que você achar melhor").
- Feito (`3e4161d`), só no site (`web/siteLayout.ts`, `web/site-layout.css`, `web/siteEnhancer.ts`), mais um ajuste em `ClientLedgerPage.tsx` (app e site):
  - Topo: some o brandline no computador. O nome do usuário vira o menu Trocar senha / Bloquear / Sair (`html.site-user-open`).
  - Menu lateral: grupos recolhíveis, guardados em `localStorage` "site-nav-collapsed-groups". O rodapé fica sem Backup/Versão.
  - Notas e operações:
    - Saem o `.ui-stepper` do topo e o `.notes-direction-hero`; as abas ficam em destaque.
    - A busca deixa de ser caixa dentro de caixa (`:has(.collector-monitor)`).
    - O monitor do coletor fica compacto, com o botão "Detalhes" (`site-monitor-open`).
  - Resumo: `data-site-card` esconde fluxo e estrutura e reordena (sacas-periodo, gráfico, status). Os cartões do topo ganham `data-site-link` e viram clicáveis.
  - Cobranças: "Buscar operações" passa a ser primary. "Dados para pagamento" fica numa linha (`data-site-bank`). A coluna da direita fica sticky. `.charges-column` passa a minmax(0,1fr), o que acabou com a rolagem lateral de 10 px.
  - Linhas com 3 ou mais ações: só a primeira aparece, mais o menu "⋯" (`site-row-menu`/`site-row-open`), em `.row-actions`, `td .actions` e `.table-row > .actions`.
  - `.sub-tabs` com visual de abas. A Conta-corrente sem cliente mostra o EmptyState "Escolha um cliente".
- Testado: no site local (1600×900 e celular), typecheck, eslint, vitest (365) e build do site. Publicado no Pages às 17:28.

### 2026-11-10 - Claude
- Pedido: uma varredura visual do site com sugestões de melhoria. Exemplo do Gabriel: o menu de empresas do topo ficava por cima da empresa.
- Feito (`0675603`): `html.site .app-topbar { z-index: 45 }`. O topo é sticky com z 10, a barra "Nesta página" é fixed com z 40, e o menu de empresas abria por baixo dela.
- Varredura feita no site local (Resumo, Notas e operações, Cobranças, Clientes, Confirmações, Conta-corrente). A lista de sugestões foi entregue ao Gabriel na conversa; nada implementado além do z-index.

### 2026-11-10 - Claude
- Pedido: lançar as entradas antigas da Grão.
- Situação:
  - O coletor da Grão quase não traz notas de fornecedor: só envia a pasta das emitidas, e na inbox há 5 da SP de out/2025. Para essas, precisa mudar a pasta do coletor no PC da Grão (pendente, o Gabriel vai ver se lá usa Vulpe).
  - As notas de entrada que a própria Grão emite (tpNF=0, compra de produtor CFOP 1101/1102/2101/2102) estão na inbox.
- Feito: `tmp/importar-entradas-grao.mts --execute` criou o fornecedor "ENTRADAS NOTAS" da Grão (76e34474…) e lançou MG 256 e SP 3 como PURCHASE, sem erro. A importação gravou direction OUTBOUND (o emitente é a própria Grão), e eu acertei as 259 para INBOUND por UPDATE, com o programa fechado. Cópia antes: `database/backup-antes-entradas-grao-2026-11-10`.
- Achado: 9 notas tpNF=0 da Grão MG já estavam lançadas como SALE/OUTBOUND.
  - NF 5679 e 5763: compras de produtor no ARAPONGA.
  - NF 6808, 6810, 6811, 6818, 6821, 6860 e 6867 (set/2026): no THADEU NOTAS, para RANCHEIRO, MASSIMO ZANETTI, AROMA e GRAN CAFE, ≈3.280 sacas, provável devolução.
  - Causa: com o emitente próprio, a importação deduz venda quando a escolha de compra não é informada. Correção aguardando o Gabriel.

### 2026-11-10 - Claude
- Pedido: lançar também ago/2026 da Grão no THADEU NOTAS.
- O Gabriel enviou o período 01–31/08 no coletor da Grão e fez a busca de MG e SP. Os furos grandes de agosto sumiram da collector-inbox.
- Feito: `PERIOD_END=2026-08-31 tmp/importar-thadeu-grao.mts --execute` (o script agora aceita PERIOD_END). Lançadas MG 212 e SP 10, sem erro. Cópia antes: `database/backup-antes-thadeu-agosto-2026-11-10`.
- Sincronizado às 14:57, sem erro: revisão 3355, 0 chaves duplicadas e nada pendente. THADEU NOTAS cobre as vendas da Grão de out/2024 a ago/2026.

### 2026-11-10 - Claude
- Pedido: ter certeza do número de notas lançadas. O Gabriel mandou `MARCELO.rar` (87 XMLs da Grão para o Marcelo Café, enviados pela funcionária) porque algumas não tinham sido pegas no THADEU.
- Conferência do RAR (`tmp/conferir-xmls.cjs`): as 87 estão no sistema (19 em THADEU NOTAS, 68 em MARCELO). As que faltavam eram 24 de jul/2026 (o furo de julho do coletor) e 6 de 28/08 (fora do período do THADEU). O Gabriel lançou essas hoje às 10:06 no MARCELO.
- Feito (`da452ec`): "Conferência de numeração das notas emitidas" em Notas e operações > Notas emitidas (`NumberingAudit.tsx`, canal `fiscalDocuments:getNumberingAudit`, `getFiscalNumberingAudit` no repositório).
  - Por empresa, série e período, lista os números que faltam, pela chave de acesso (substr 7–20 = CNPJ).
  - Explica pelos XMLs do coletor (`xml-imports/collector-inbox`) e da Vulpe (`C:\Vulpe\NFe`): entre empresas próprias, não é venda (CFOP), complemento, cancelada (evento no banco ou na pasta do coletor), marcada para não cadastrar.
  - Destaca o que precisa de conferência: venda com XML e não lançada, e número sem XML.
- Resultado na base deste PC (jan–out/2026), vendas com XML e não lançadas: Grão MG 969 (≈775 de julho e ≈190 de agosto), Grão SP 32, Villa MG 99. No site o motor só tem os XMLs que já baixou, então lá aparecem mais números "sem XML".
- Pendente: lançar jul/2026 da Grão no THADEU (os XMLs já estão na collector-inbox) depois que terminar a gravação das entradas da Vulpe.

### 2026-11-10 - Claude
- Resultado: entradas lançadas em ENTRADAS NOTAS (fornecedor e4dc1f05…), MG 1.030 e ES 525, sem erro. Depois, jul/2026 da Grão no THADEU NOTAS: MG 762 e SP 19, sem erro (cópia antes: database/backup-antes-thadeu-julho-2026-11-10). Ao abrir, a sincronização falhou com "10 violações de relacionamento": o site tinha lançado às 10:49 cinco notas de entrada (NF 907, 908, 909 e 910 do CNPJ 67994763000176 e NF 832 do 68359026000164) com a mesma chave que o lote, e o INSERT OR REPLACE do pull troca a nota local, deixando órfãos o item e a operação. Removidas as 5 cópias locais (`tmp/remover-duplicadas-site.mts`, com deleteFiscalDocument, ainda não sincronizadas). Às 12:10 o Gabriel sincronizou sem erro: revisão 3345, 0 chaves duplicadas e nada pendente. Ficaram ENTRADAS NOTAS com MG 1.029 e ES 521, e o THADEU de jul/2026 com Grão MG 762 e SP 24. A cobrança do Neto foi para o central com SALARIO GUSTAVO. Melhoria a fazer no app: o pull deve tratar conflito de access_key com uma nota local não sincronizada, em vez de travar.
- Pedido: lançar as notas de ENTRADA antigas da Villa MG/ES. Daqui para frente o Gabriel lança à mão.
- Onde estão: `C:\Vulpe\XML Terceiros\VILLA_COFFEE_MG|VILLA_COFFEE\AAAAMM\Down` (`-nfe.xml` completos; `-resNFe.xml` são só resumo, sem manifestação). Cancelamentos ficam em `AAAAMM\Evento`.
  - O programa ("Recebidas por Villa MG") procura em `C:\Vulpe\NFe`, por isso não acha.
  - O coletor VILLA_MG_ES (`C:\ProgramData\GraoBase\Coletor\coletor-config.json`, `xmlRoot = C:\Vulpe\NFe`) também não envia as entradas. Não alterei.
- Decisões do Gabriel:
  - Fornecedor coringa "ENTRADAS NOTAS", porque o fornecedor do sistema é quem negociou e o mesmo CNPJ emitente aparece em LUCAS, UNI GRAO ES etc.
  - Só compras: CFOP 5101/5102/5103/5105/5106/5356 e 6xxx equivalentes. Ficam de fora armazém e devoluções.
- Script `tmp/importar-entradas-vulpe.mts` (cria o fornecedor e usa o mesmo caminho do THADEU). Simulação: MG 1.030 compras (abr–nov/2026) e ES 524 (nov/2025–nov/2026). Ficaram de fora: MG 114 intercompany, 208 não-compra, 5 complementos e 115 já cadastradas; ES 68 não-compra, 2 complementos e 196 já cadastradas.
- Cópia antes de gravar: `database/backup-antes-entradas-vulpe-2026-11-10`. A gravação foi iniciada às 10:30, com o programa fechado.
- Pendente: depois do Gabriel sincronizar, conferir `access_key` duplicada em fiscal_documents (a última sincronização local antes da gravação foi às 10:18).

### 2026-11-10 - Claude
- Pedidos:
  - Conferência de repasses: somar as notas do Marcelo Café lançadas no THADEU NOTAS, e depois filtrar por empresa/CNPJ, independente do cliente.
  - A cobrança NOSSAS VENDAS out/2026 ainda saía zerada no PDF.
- Feito:
  - `b755994`: `listTransferReconciliationInvoices` também traz notas cujo `fiscal_snapshot_json` recipient.cnpjCpf (venda) ou issuer.cnpjCpf (compra) é um CNPJ do cliente, mesmo com outro responsável. Elas aparecem com "Lançada em X". No banco deste PC, o MARCELO ganhou 19 notas da Grão lançadas em THADEU NOTAS (R$ 16.509.000). A validação ao salvar usa a mesma função.
  - `34ac5da` e o commit anterior: cada nota traz `partyDocument`, e a tela ganhou o select "Empresa/CNPJ da nota". O PDF e a imagem da cobrança negativa mostram "Saldo a favor do cliente R$ - x". `adjustedChargeTotal` não trava mais em 0, com o teste atualizado. A prévia da tela mostra o negativo.
- Testado: vitest (365), typecheck, lista do MARCELO na base deste PC e PDF negativo numa cópia (-8.010,21 no resumo).
- Pendente: o Gabriel gerar de novo a cobrança NOSSAS VENDAS e conferir.

### 2026-11-10 - Claude
- Pedidos do Gabriel:
  - Excluir a cobrança "NOSSAS VENDAS" 01–31/10 (R$ 0,00, "Paga").
  - Cobrança com saldo negativo virando crédito na próxima (opção 2).
  - As barras de título das tabelas do site cobriam as linhas.
- Feito:
  - `99366f6`: `deleteClientCharge` e o botão Excluir não barram mais `PAID` sem valor recebido. O Gabriel excluiu a cobrança. A publicação do site ficou na fila do GitHub por uns minutos.
  - `ffb25f6`: `web/site-theme.css`, com o cabeçalho e o total das tabelas em `position: static`. Presos (sticky), cobriam as linhas, principalmente nas tabelas com rolagem própria.
  - `828f94f`:
    - `recalculateClientCharge` permite `final_amount_cents` negativo, com open ≥ 0 e SERVICE_CHARGE ≥ 0.
    - `syncChargeCarryoverCredit` cria e mantém um CREDIT (`reference_number` SALDO-COBRANCA, `entry_date` = fim do período) quando a cobrança emitida fica negativa. O crédito acompanha enquanto não é usado e é cancelado se a cobrança voltar a ser positiva ou for cancelada. `assertCarryoverCreditUnused` impede excluir ou cancelar se o crédito já foi usado.
    - Cobrança "PAID" zerada ou negativa sem pagamento aceita ajustes.
    - Na tela, aparece "Saldo a favor do cliente".
- Testado: typecheck, vitest (365) e cópia do banco (`tmp/testar-cobranca-negativa.mts`, que está no gitignore). Desconto maior que a cobrança deu -3.000 e crédito de 3.000; ao tirar o desconto, o crédito foi cancelado e a cobrança voltou a 14.024.
- Não testado na tela: emitir no site uma cobrança negativa e ver o crédito entrar na próxima.

### 2026-11-10 - Claude
- Pedido: ajustes repetidos na cobrança. Neto: +1.500 "SALARIO GUSTAVO" todo mês, mais avulsos. Valani (cobrança semanal): juros de 25.000 no dia 6 e 50.000 no dia 16 de todo mês, cada um só na sua semana.
- Como era: a cobrança somava todos os acréscimos e adiantamentos disponíveis da conta-corrente, sem olhar a data (`refreshClientLedgerAvailability`). A observação do lançamento não ia para o ajuste: `applyCredit` gravava reason NULL.
- Feito (`7b42cd3`, app e site):
  - `ClientLedgerPage`:
    - "Repetir" (mensal no mesmo dia, com o dia 31 virando o último dia do mês; ou semanal), de 2 a 60 vezes. Cria um lançamento por data com `referenceNumber` `REPETE-xxxxxxxx` comum.
    - Quadro "Próximos lançamentos programados" e "Cancelar esta e as próximas" (só os ainda não usados: available == amount).
  - `ChargesPage`:
    - Puxa só lançamentos com `entry_date <= periodEnd` da cobrança, do mais antigo para o mais novo. O pré-preenchimento refaz ao trocar o fim do período.
    - O valor coberto pela conta-corrente não exige observação e mostra "Da conta-corrente: …".
  - `applyCredit` grava `reason = notes` do lançamento.
- Testado: typecheck, eslint, vitest (365) e o site local com PAULO BAIA. Séries de 25k (dia 6) e 50k (dia 16) por 3 meses: semana 02–08/11 = só 25k; semana 16–22/11 = 75k (o do dia 6 não cobrado entra junto, de propósito). "Cancelar esta e as próximas" cancelou as 3 do dia 6.
- Não testado: emissão com PDF mostrando a observação vinda da conta-corrente.

### 2026-11-10 - Claude (continuação da velocidade do site)
- Medição em produção depois de `7554e4c`: entrar em Notas e operações deu 20 pedidos e 114 consultas, sem bloqueio. Mas no Resumo, o `billingDashboard:summary` levava 13–45 s.
- Causa: o handler `getBillingSummary` (e também Comparativo e Assistente) faz `await centralSync.synchronize()` antes de calcular. No motor, isso roda dentro da fila única e trava todos os usuários. Somava-se o `getDiagnostics` a cada 5 s, que disparava CENTRAL_DATA_UPDATED e recarregava o Resumo sem parar.
- Feito (`80c79e7`):
  - `server/engine/host.ts` sobrescreve `centralSync.synchronize`. Com `last_success_at` a menos de 2 min, dispara em segundo plano e não espera; sem isso, espera como antes.
  - `useCentralDataRefresh` junta avisos em sequência numa recarga só.
  - `AppLayout` não empilha `getDiagnostics` e faz 15 s no site.
  - O lote não inclui diagnóstico, atualização nem coletor.
- Testado: typecheck, motor, eslint e vitest (365). Publicado no Railway e no Pages. Falta medir em produção, porque o Gabriel precisa entrar de novo depois do reinício.

### 2026-11-10 - Claude
- Pedido: deixar a comunicação do site com o servidor mais rápida. O círculo de carregamento travava a tela a cada troca de página, principalmente em Notas e operações.
- Medição no site (Villa MG, Notas e operações): 2.060 chamadas, 45 s até a última resposta e 22 s com a tela bloqueada.
  - 1.948 chamadas eram `fiscalDocuments:get` (a lista abria nota por nota para somar sacas e serviço).
  - 90 chamadas eram `partnerLegalEntities:list` (uma por parceiro, padrão repetido em 9 telas).
  - A lista de notas tem 8,4 MB e ia sem compressão. Cada ida e volta custa ~270 ms (borda do Railway em gru1, servidor fora do Brasil).
- Feito:
  - `824f3ce` (servidor/app):
    - `POST /v1/app/rpc-batch` (até 200 consultas, em ordem).
    - gzip nas respostas acima de 4 KB (`sendJson` em `appEngineRoutes.ts`).
    - Canal `fiscalDocuments:listServiceSummaries` (`listFiscalDocumentServiceSummaries` no repositório).
    - Preload: métodos list/get/find/preview/calculate/suggest/search/lookup/compare não acendem o overlay e contam em `subscribeReads`.
  - `7554e4c` (telas):
    - `web/electronRenderer.ts` junta as consultas disparadas no mesmo instante (espera 8 ms, até 150 por pedido). Volta a um por um se a rota der 404.
    - `OperationsPage` usa o resumo.
    - `ReadingBar` (barra fina no topo, `.ui-reading-bar`) em `providers.tsx`.
- Testado: typecheck (app, servidor e motor), eslint e vitest (365). No site local, Notas e operações deu 199 consultas em 8 pedidos e 0 ms de overlay. gzip conferido com curl: 8,4 MB viraram 1,8 MB.
- Publicado: servidor primeiro (Railway `824f3ce` conferido), depois o site.
- Observação: cada publicação do servidor derruba as sessões do site, que ficam só na memória do motor, e todos precisam entrar de novo. Vale guardar as sessões no disco.

### 2026-11-09 - Claude
- Pedido: na busca de notas, poder ignorar as remessas simbólicas.
- Feito (commit seguinte a `c243726`, app e site), em `OperationsPage.tsx`:
  - O cartão de remessa/retorno de armazém ganhou a caixa "Não cadastrar", que só aparece na busca (`vulpeScan`). O backend já tratava `ignore` como SKIPPED, e `wasIgnoredByUser` (`handlers.ts`) esconde a chave nas próximas buscas.
  - A revisão da fila ganhou o botão "Não cadastrar as N remessa(s) simbólica(s)" e o inverso. Usa `classifyWarehouseXml(...).movementKind === "SYMBOLIC"`.
  - Na lista, a classificação mostra "Não cadastrar".
- Também: a cobrança do Neto foi corrigida no banco local (reason do acréscimo = SALARIO GUSTAVO), com o programa fechado. Ela sobe ao abrir o programa.
- Testado: typecheck e eslint. NÃO testado na tela, porque o ambiente local não tem busca com remessas simbólicas.
- Grão jul/2026: a collector-inbox não recebeu nada desde 15:18. Falta o Gabriel enviar o período 01/07–31/07/2026 e buscar MG e SP.

### 2026-11-09 - Claude
- Pedido: na cobrança, poder dar uma observação diferente para cada ajuste.
- Feito (`c243726`, app e site), em `ChargesPage.tsx`:
  - O campo único "Motivo do ajuste" (`adjustmentReason`) virou `adjustmentReasons` {advance, discount, surcharge}.
  - Cada valor preenchido (adiantamento, desconto, acréscimo) abre a sua "Observação" logo abaixo. É exigida para aplicar, preparar, emitir e gerar documento (`missingAdjustmentReason`). Cada `addChargeAdjustment` grava a sua.
  - CSS `.charge-adjustment-reason` em `src/renderer/styles/index.css`.
- Testado: typecheck, eslint e o site local sobre a cópia do banco. Sem a observação do acréscimo, o site barra. A cobrança de teste emitida (PAULO BAIA) ficou com "Desconto: PAGO AO ADVOGADO" e "Acréscimo: SALARIO GUSTAVO".
- Publicado: no site. O programa do computador só recebe na próxima versão.

### 2026-11-09 - Claude
- Pedido: cobrança do Neto de out/2026 (`b4205173…`, emitida). O acréscimo de +R$ 1.500 deveria ter a observação "SALARIO GUSTAVO", e não "PAGO AO ADVOGADO".
- Causa: a tela de cobrança (`ChargesPage.tsx`, `applyPendingAdjustmentsToCharge`) usa um só campo `adjustmentReason` para adiantamento, desconto e acréscimo. Não há tela para editar ajuste de cobrança emitida.
- Feito: o PDF corrigido foi gerado por `tmp/pdf-neto-corrigido.mts` sobre uma CÓPIA do banco (o banco real não foi alterado) e salvo em Downloads como "Neto 01-10-2026 a 31-10-2026 (corrigido).pdf". Conferi o texto do PDF: desconto com "PAGO AO ADVOGADO", acréscimo com "SALARIO GUSTAVO", total R$ 30.945,63.
- Pendente: corrigir também no banco, com o programa fechado. O script está pronto no scratchpad (`fix-neto-adjustment.cjs`): faz UPDATE de `client_charge_adjustments` `525a1299…` reason = SALARIO GUSTAVO. Depois o programa sincroniza. Ofereci ao Gabriel separar a observação por tipo de ajuste na tela; sem resposta ainda.

### 2026-11-09 - Claude
- Pedido (retomado, item 1 de "Em andamento"): vendas da Grão & Grão no THADEU NOTAS.
- Feito: `tmp/importar-thadeu-grao.mts --execute` rodou de ~14:55 a 16:18. Lento porque cada arquivo novo do lote demora mais que o anterior. Resultado:
  - Lote MG `19642377…`: 4.098 notas.
  - Lote SP `2572048d…`: 674 notas.
  - As 4.772 estão confirmadas e todas com operação.
  - Por ano na MG: 2024 = 39, 2025 = 1.693, 2026 = 2.377. Na SP: 2024 = 17, 2025 = 473, 2026 = 184.
  - Ficaram de fora: MG 183 intercompany, 317 não-venda e 153 canceladas; SP 1.368 intercompany, 38 não-venda e 27 canceladas.
  - O Gabriel abriu o programa às 15:37 para importar 128 notas de compra da FUTURA (Villa). As duas gravações coexistiram sem erro.
- Cópia anterior do banco: `database/backup-antes-thadeu-grao-2026-11-09`.
- Pendente: o Gabriel abrir o programa para sincronizar. Depois, julho/2026: "Enviar notas do período" de 01/07 a 31/07/2026, busca MG e SP, programa fechado e rodar o script de novo. Ele pula as chaves já cadastradas.

### 2026-11-09 - Claude
- Pedido: na Conferência de repasses, uma caixa para marcar todas as notas de uma vez.
- Feito (`c3984d3`), em `TransferReconciliationsPage.tsx` (app e site):
  - Caixa no cabeçalho da lista. Marca ou desmarca todas as notas que batem com a pesquisa, inclusive as ainda escondidas pelo "Mostrar mais notas".
  - Só entram notas com saldo disponível, cada uma com o saldo inteiro. Fica no estado intermediário quando só parte das notas está marcada.
- Testado: typecheck, eslint e o site local, com o fornecedor CEREAIS (121 notas): marcar, desmarcar uma, estado intermediário, marcar e desmarcar todas.
- Publicado: no site.
- Em paralelo: `tmp/importar-thadeu-grao.mts --execute` rodando desde ~14:55. Cópia do banco em `database/backup-antes-thadeu-grao-2026-11-09`. Simulação: MG 4.098 vendas e SP 674. Pela numeração, as duas começam em set/2024. Falta jul/2026: MG nº 4819–5992 e SP nº 2078–2304. Isso precisa de novo "Enviar notas do período" de 01/07 a 31/07/2026.

### 2026-11-09 - Claude
- Pedido: na lista de notas, nota com responsável trocado para fornecedor mostrava um id no lugar do nome. Pedido também de diferença visual entre notas de cliente e de fornecedor.
- Feito (`96f2376`), no app e no site, porque `OperationsPage.tsx` e `src/renderer/styles/index.css` são os mesmos:
  - `documentClientName` passou a procurar em `allKnownPartners` (clientes e fornecedores), e não só em `partners`, que tem apenas o papel da tela.
  - Cada linha ganhou etiqueta e faixa na borda pela direção da nota: Cliente (OUTBOUND, verde), Fornecedor (INBOUND, laranja) ou Triangulada (com `secondaryResponsiblePartnerId`, roxo).
- Testado: typecheck, eslint e o site local sobre uma cópia do banco. As notas 963–970 aparecem como Fornecedor (LUCAS, PRIME), sem nenhum id na lista.
- Publicado: no site (Pages). O programa do computador só recebe na próxima versão, que não foi gerada.

### 2026-11-09 - Claude
- Pedido: no site, "Trocar responsável e recalcular" (detalhe da nota) dava "Caminho de arquivo não permitido no site".
- Causa: a tela manda a nota inteira em `updateFiscalDocument`, inclusive `xmlFilePath` gravado por um PC (`C:\Users\...`), e a proteção de caminhos do motor barrava qualquer caminho fora das pastas dele. O schema do app descarta esse campo, então o caminho nem seria usado.
- Feito (`bf24984`): em `server/engine/host.ts`, `assertSafePaths` virou `sanitizePaths`. Campo de objeto com nome terminado em `Path` e caminho fora das pastas do motor vira `null`. Os demais caminhos de fora continuam barrados.
- Testado: typecheck do motor, eslint, build do motor e chamada direta ao motor (`xmlFilePath` de fora passa, outro campo com `C:/Windows/...` é barrado). Publicado no Railway, porque a mudança está em `server/`.
- Grão: o envio do período antigo terminou às ~12:13, com 7.029 XMLs e 1 "aguardando novo envio" (status "falhou" só por isso). Falta o Gabriel buscar no programa (Grão MG e SP, 01/01/2024–30/06/2026), fechar o programa e rodar `tmp/importar-thadeu-grao.mts`. Conferir furos na numeração das vendas.

### 2026-11-09 - Claude
- Pedido: na tela de Cobranças do site, a tabela de notas (com "Receber NF") passava por cima do painel de ajustes ao lado.
- Causa: o `overflow: clip` que pus em `.table` para o cabeçalho fixo faz o `min-width` automático do item da grade valer o conteúdo, e a tabela larga empurrava a coluna. Feito (`e01a2a2`): `.table`/`.ui-table-wrap`/`.warehouse-table-wrap` com `min-width: 0` e `overflow-x: auto` (como no app); `web/siteTables.ts` marca `site-table-fits` nas que cabem na largura, e só essas usam `overflow: clip` (cabeçalho fixo). Tabela larga rola para o lado e o cabeçalho dela não fica fixo.
- Também em andamento: coletor da Grão (1.1.71) recebeu "Enviar notas do período" 01/01/2024–30/06/2026 às ~10:43; o "Comando desconhecido" anterior era de antes da atualização.

### 2026-11-09 - Claude
- Pedido: tela de entrada com a marca e uso no celular/tablet.
- Feito (`4f7e58a`), só no site:
  - Marca: usei a **Grãonex** (logo e ícone que já existem em `public/assets/branding/graonex`, os mesmos do rodapé dos PDFs), não "GrãoBase" (que é só o domínio). `web/siteLayout.ts` acrescenta um `aside.site-auth-brand` no `.auth-shell` (login e escolha de empresa); o aviso "Computador autorizado" fica escondido no site.
  - Celular/tablet (`web/site-layout.css`, até 960 px): menu lateral vira gaveta (`html.site-menu-open`, botão `.site-menu-toggle` acrescentado no topo; fecha ao clicar num item, porque o app troca de tela por `pushState`, sem evento de hash); nomes do menu reaparecem na gaveta (o app esconde `.nav-label` em telas estreitas); topo em duas linhas (seletor de empresa embaixo, só o botão Sair); grades com `-grid`/`grid-`/`.form-grid` em uma coluna, `.cards` em duas; `.table` rola para o lado (linhas com `min-width: 760px`); linhas de título com botões quebram.
- Testado no motor local em 375 px e 1440 px: entrada, escolha de empresa, gaveta, Cobranças, Confirmações (botões dentro da tela, tabela rolando). Pages às 10:33; Railway não republicou.
- Observação para testes: com o painel do navegador escondido, as capturas de tela podem vir atrasadas; recarregar a página resolve.

### 2026-11-09 - Claude
- Pedido: tabelas e menu lateral.
- Feito (`f3d0464`), só no site (Railway não republicou, confirmando os watchPatterns):
  - `web/siteTables.ts`: linha "Total · N linhas" no fim das tabelas `.table` (div com `.table-head`) e `<table>` (tfoot), somando colunas cujo cabeçalho é de valor (Valor, Total, Saldo, Pago, Aberto, Sacas, Quantidade, Desconto, Crédito, Débito...) quando 80% das células visíveis são números; só reescreve quando os números mudam.
  - CSS: cabeçalho das tabelas `sticky` (`--site-sticky-top` = 44px quando há a barra "Nesta página"); `.table` com `overflow: clip` (com `hidden` o sticky não funciona); linha de total presa no rodapé; botões de ação da linha com opacidade até o mouse passar (só em telas com mouse).
  - Menu: `.app-sidebar__nav` em coluna e o botão "Mostrar administração" com `order: 99` (fim do menu). `web/siteCommand.ts`: botão "Ir para..." inserido após `.app-sidebar__brand` e atalho Ctrl+K; lista as telas de `navigationGroups` (inclusive administração) e navega por `location.hash`.
- Testado no motor local: total das confirmações bate com o resumo (24.566,853 sacas; R$ 28.480.332,64), cabeçalho e total fixos ao rolar, busca "conta" → Conta-corrente, menu com administração no fim.

### 2026-11-09 - Claude
- Pedido: na importação de XML pelo site apareciam dois avisos "Erro XML: Failed to fetch", mas a nota ficava importada.
- Causa provável: o Railway republicava o servidor a cada push no GitHub, inclusive commits só de documentação (o `702bf03`, do registro, foi publicado às ~09:50). A troca de versão corta pedidos em andamento e zera as sessões do motor. A nota já tinha sido gravada.
- Feito (`3fd92e8`): `railway.toml` com `watchPatterns` (server, electron/main, src/shared, scripts/engine, public, package*, tsconfig.server.json, railway.toml); push só de docs, `web/` ou `src/renderer` não republica o servidor. **Atenção:** quem mexer em arquivo que o servidor usa fora dessa lista precisa incluir o caminho. No site: `postRpc` em `web/electronRenderer.ts` repete consultas (canais de leitura) até 2 vezes e troca "Failed to fetch" por mensagem clara ("a operação pode ter sido concluída"); avisos com o mesmo texto em 8 s aparecem uma vez só.

### 2026-11-09 - Claude
- Pedido: avisos flutuantes e telas longas mais navegáveis; no meio, arrumar o nome no canto superior esquerdo ("Villa Coffee Operações" colado com "Villa Coffee").
- Feito (`a616952`), só no site:
  - `web/siteToasts.ts`: observa `.feedback`, `.transfer-message`, `.ui-alert--success`, `.warehouse-feedback`, `.period-comparison__message` e `p.success`; cada texto novo vira aviso no canto (erro pelo texto: "Erro", "não foi possível", "selecione", "informe", "inválido"...). O texto passa por `accentText` antes de comparar, para a correção de acento não gerar aviso duplicado. O parágrafo original fica discreto na página.
  - `web/sitePage.ts`: barra fixa "Nesta página" (anexada ao body, fora do React) com os h2/h3 visíveis da tela quando há 3 ou mais; títulos de `.admin-block`/`.ui-page-section` ficam clicáveis para recolher, guardado em localStorage `operacoes-cafe-site-secoes-fechadas` por rota.
  - CSS: grupo `.actions/.toolbar/.inline-actions` que é o último filho de uma seção e tem botão principal fica `sticky` no rodapé. Nome do sistema e do grupo empilhados na barra lateral.
- Testado no motor local (Cobranças e Conta-corrente): índice, atalho, recolher/lembrar, avisos simulados de sucesso e erro. Pages às 09:46.

### 2026-11-09 - Claude
- Pedido: itens 1, 2 e 3 da lista de melhorias visuais (seletor único de empresa, acentos, números formatados).
- Feito (`2c9f3fc`):
  - `src/renderer/layouts/CompanySwitcher.tsx`: seletor único (empresas de todos os grupos, agrupadas, com bandeira) que troca grupo e CNPJ de uma vez (`changeCompany` em `App.tsx`). Só aparece no site: `AppLayout` recebe `companySwitcher` quando `isWebSite()` (classe `site` posta por `web/siteFlag.ts` antes das telas carregarem); no app do Windows o topo continua com Grupo + Empresa/CNPJ. `stateFlagSrc` mudou de `AppLayout.tsx` para esse arquivo.
  - `web/siteText.ts`: acentos só na exibição do site (dicionário de palavras; texto exibido e atributos placeholder/title/aria-label; nunca input/textarea/select nem palavras TODAS MAIÚSCULAS). Corrige também mensagens do servidor. Para pôr acento de verdade no código do app, cuidado com textos usados como chave (ex.: menus legados em `navigation.ts`).
  - `formatSacks` em `src/shared/utils/format.ts`, usado nas confirmações (resumo, lista), cobranças (`ChargeOperationsTable`) e detalhes de nota. Cartões de resumo com fonte que se ajusta à largura (container query) para valores grandes caberem numa linha.
- Testado no motor local: seletor (troca Grão MG → Villa ES muda grupo e tema), acentos, sacas; suíte (365), typecheck, ESLint, build. Pages às 09:37.

### 2026-11-09 - Claude
- Pedido: melhorar o visual do site (separar botões, seções e funções; rebranding permitido; mais intuitivo e bonito).
- Feito (`a9676fa`): tema só do site em `web/site-theme.css` (importado por último em `web/main.ts`, tudo sob `html.site`; o programa do Windows não muda). `web/siteEnhancer.ts` marca cada botão com `data-tone` pelo texto: `primary` (salvar, emitir, gerar, criar...), `accent` (buscar, abrir, selecionar, prévia...), `danger` (excluir, estornar, "cancelar X"...), `quiet` (cancelar, fechar, voltar, limpar). Botões que o app já marca (`primary`, `danger`, `ui-button--*`) e abas/menu ficam fora. Abas de página (`.settings-tabs`) sublinhadas; `.ui-tabs` vira seletor em pílula; `admin-block`/`ui-page-section` viram cartões com faixa de título; tabelas com linhas alternadas; topo em uma linha (o quadro "Operando em" mantém a bandeira do estado); cartões de empresa na entrada com a escolhida destacada. A cor de ação vem de `--color-sidebar` recalculada em `.app-shell` (Villa preto/dourado, Grão verde).
- Atenção para quem mexer: a regra base de botão usa `:where()` de propósito (especificidade baixa) para as variações vencerem; as regras do tema usam `!important` porque o CSS do app tem seletores `button:not(...)` muito específicos.
- Testado no motor local com cópia dos dados: entrada, Cobranças, Notas e operações, Confirmações, Financeiro, Villa e Grão; build do site.

### 2026-11-06 - Claude
- Pedido: "Pode upar o site, a gente vai ajustando isso com o tempo de uso".
- Feito (`20c71a2`): o site completo (mesmas telas do app) virou a página principal de graobase.com.br (`vite.web.config.ts` com base `/`). O site de consulta (mobile-viewer, melhor no celular) é montado com `--base=/consulta/` e fica em graobase.com.br/consulta/. /app/ redireciona para a raiz mantendo a tela (hash). O workflow do Pages monta tudo na pasta `site/` (raiz + ícones + consulta + app).
- Conferido: montagem local completa (raiz, /consulta/ e o redirecionamento de /app/) e produção às 20:10 (raiz abre o login do app; /consulta/ abre o login da consulta).

### 2026-11-06 - Claude
- Pedido: "Os coletores não estão funcionando" (site novo).
- Causa: Villa MG e Villa ES nunca tiveram coletor; o app do computador principal lê `C:\Vulpe\NFe\VILLA_COFFEE_MG` e `VILLA_COFFEE` direto. No servidor essas pastas não existem, então as fontes ficavam indisponíveis (e "Todas as empresas" também).
- Feito (`9576b4e`): em `handlers.ts`, `vulpeDevSources` ganhou `collectorSourceCode: "VILLA_MG_ES"`; sem a pasta e com sessão central, a busca usa a fila do coletor `VILLA_MG_ES` (no PC principal nada muda). Railway em `9576b4e` às 19:59.
- Pacote do coletor para este PC em `.codex-tmp/Coletor GraoBase - Villa MG e ES/` (exe 1.1.70, `sourceCode` VILLA_MG_ES, CNPJs 44963370000523 e 44963370000280, `xmlRoot` C:\Vulpe\NFe). Tem a credencial do coletor: não commitar `.codex-tmp`. Falta Gabriel rodar INSTALAR-COLETOR.cmd (pede administrador) e, depois, pedir pelo site o envio das notas antigas (BACKFILL), porque o coletor só manda o último mês.
- Não verificado em produção: coletores da Grão e da Villa SP pelo site (precisa de login real). Depois de cada publicação no Railway o motor reinicia e é preciso entrar de novo no site.

### 2026-11-06 - Claude
- Pedido: no site novo o botão "Cancelar lançamento" da conta-corrente não funcionava.
- Causa: a tela usava `window.prompt`, que não existe no Electron e é bloqueado por alguns navegadores. Trocado por `requestTextInput` (janela do próprio app) em `ClientLedgerPage.tsx` e em `WarehouseStockPage.tsx` (NF de remessa). Vale também para o app na próxima versão.
- Testado na cópia local (motor + site): janela aparece e o lançamento fica Cancelado. Publicado `5bb3869`; Pages atualizado às 19:46.

### 2026-11-06 - Claude
- Pedido: site 100% igual ao app (visual e funções), "tipo copia e cola", para parar de usar o app. Gabriel escolheu o caminho "motor do programa".
- Corrigido antes: cartões de confirmação vazios no site atual (`2f03641`; o botão invisível que abria o cartão recebia o fundo do estilo global de botões).
- Feito: `server/engine/`: `host.ts` cria o mesmo `AppRepository`, `CentralSyncService` e `registerIpcHandlers` do app sobre um SQLite próprio (`ENGINE_DATA_DIR`, padrão `/data/engine` se existir, senão `/tmp/operacoes-cafe-engine`). `electronShim.ts` troca o Electron: `showSaveDialog` devolve um caminho temporário e o que o app gravar ali vira download; `shell.openPath` vira download; `showOpenDialog` pede arquivo ao navegador (`needsUpload`), que envia por `/v1/app/upload` e repete a chamada; impressão e área de transferência vão para o navegador. `scripts/engine/build-engine.mjs` (esbuild) monta `dist-engine/host.mjs`. Uma chamada por vez; antes de cada uma o motor aponta a sessão (`AuthService.useSession`) e a empresa ativa (`installation_profiles`) do navegador que pediu. Bloqueados no site: criar primeiro administrador, restaurar/backup/reset e atualização do instalador; caminhos de arquivo vindos do navegador só podem apontar para os uploads/temporários do motor. `authNeedsBootstrap` é sempre falso e `authCentralConnectionStatus` diz configurado, porque o login do app provisiona o usuário a partir do central.
- `server/src/appEngineRoutes.ts`: `POST /v1/app/rpc` e `POST /v1/app/upload`, com o cabeçalho `x-app-session` (64 hex gerados no navegador). `index.ts` carrega o motor só no primeiro uso e aponta `OPERACOES_CAFE_CENTRAL_URL` para o próprio servidor.
- `web/`: `main.ts` carrega `electron/preload/index.ts` (com `electron` trocado por `web/electronRenderer.ts`) e depois `src/renderer/App.tsx`. Config `vite.web.config.ts` (base `/app/`, pasta pública `public/`). O workflow do Pages monta e copia para `mobile-viewer/dist/app`.
- No app (sem mudar comportamento): `AuthService.getCurrentSessionId/useSession`, `registerIpcHandlers(..., { auth })`, `OPERACOES_CAFE_CENTRAL_URL` em `centralSyncService.ts`, e logos de PDF achadas também em `process.cwd()/public` (`chargeDocuments.ts`, `dealConfirmationFiles.ts`, `financialFiles.ts`).
- `server/Dockerfile`: agora `node:22-bookworm-slim`, copia `electron/main`, `src/shared` e `scripts/engine`, monta o motor e leva `dist-engine` para a imagem final. `tsconfig.server.json` exclui `server/engine`; checagem em `tsconfig.engine.json`.
- Testado: motor local sobre uma cópia do banco deste PC (`tmp/engine-local/`, com central falso e usuário de teste criado só na cópia): login do app, escolha de empresa, Resumo, Confirmações e PDF de prévia indo para o navegador. Suíte completa (365), typecheck, ESLint, build do site atual e do novo, simulação Docker. Produção: Railway em `a4ff0db`; `/v1/app/rpc` responde e exige login; graobase.com.br/app/ abre a tela de login do app.
- Para testar local: `node tmp/engine-local/fake-central.mjs`, `node tmp/engine-local/run-engine.mjs <pasta>`, `web/.env.local` com `VITE_API_URL=http://127.0.0.1:4790` e a configuração `app-web-dev` (porta 5175, abrir /app/).

### 2026-11-06 - Claude
- Pedido: "Pode continuar com repasses e acertos de entrada".
- Feito: `server/src/settlementManagement.ts`. Repasses em `/v1/manage/transfer-reconciliations`: `/partners` (por papel), `/invoices` (mesma conta do app: notas de cadastros com o mesmo CNPJ ou nome normalizado, de qualquer empresa, descontando o que outras conferências usaram; rascunho usa o valor das notas, concluída usa o que foi pago), `/balances`, `GET /:id`, `POST` (criar ou editar, notas ou valor manual, pagamentos; reaproveita a linha da mesma nota por causa do UNIQUE do app), `/:id/cancel` e `DELETE /:id`. Acertos de entrada em `/v1/manage/purchase-settlements`: `/options` (fornecedores e categorias), `/eligible` (compras confirmadas, sem pendência, com regra de entrada e não acertadas), `POST` (conta a pagar IMPORT já confirmada, `account_payable_operations`, compras SETTLED, histórico DRAFT → OPEN), `/:id/operations` e `/:id/cancel` (sem pagamento; libera as compras para UNSETTLED). `/v1/viewer/payables` passou a devolver `source`.
- Tela: `TransferReconciliationsTab.tsx` reescrita (lista, saldos por cliente, gaveta de criar/editar, cancelar, excluir). `PurchaseSettlementsTab.tsx` reescrita: aba "Gerar acerto" (compras agrupadas por fornecedor e empresa, desmarcar notas, categoria e vencimento) e aba "Histórico" (só acertos, ver notas, cancelar).
- Diferença deliberada: o site não roda `completeKnownSupplierTriangulations` antes de listar as compras.
- Testado: `tests/settlement-management-api.test.ts` (3), suíte completa (365), typecheck, ESLint, build do site, simulação Docker. Tela conferida com `tmp/fake-settlement-api.mts`: conferência com NF da Villa e da Grão, 2 pagamentos, crédito de R$ 5.000, edição recarregando tudo, saldos; acerto com uma nota desmarcada, histórico, cancelamento devolvendo as notas; gaveta no celular.
- Publicado: commit `f310587` na branch e na `master`. Railway em `f310587` às 15:46 (rota nova devolve 401 sem sessão). GitHub Pages publicou `index-BrjC44I4.js` às 15:46.
- Pendente: ver "Falta do bloco 4" em Em andamento.

### 2026-11-06 - Claude
- Pedido: "Pode continuar com cobranças e conta-corrente".
- Feito: `server/src/chargeManagement.ts`. Cada ação carrega a cobrança com as linhas ligadas (`ChargeWork` sobre um `RowSet` que guarda o original), aplica a regra do `AppRepository` e grava só a diferença. Rotas em `/v1/manage/client-charges`: `POST /drafts` (reserva as notas como RESERVED, retrato da nota, DAE automático), `GET/PUT/DELETE /:id`, `/operations` e `/operations/release` (DAE sai junto com a nota), `/adjustments` e `DELETE /adjustments/:id`, `/cte` (mesmo `calculateChargeCte` do app), `/credits` (consome `available_amount_cents`), `/submit-review`, `/issue` (BILLED, `SERVICE_CHARGE`, `snapshot_json`), `/cancel` (devolve notas e créditos), `GET /:id/pdf|excel|image` (imagem vai em SVG e o navegador converte em PNG) e `POST /control` (controle interno em xlsx ou HTML para imprimir). Pagamentos: `GET /v1/manage/client-payments`, `POST /client-payments/batch` (um recebimento distribuído entre várias cobranças, sobra fica disponível) e `/client-payments/:id/allocate`. Conta-corrente: `/ledger-entries/:id/apply` e `/ledger-entries/:id/collected` (empréstimo recebido). `recalculate` repete `recalculateClientCharge` e atualiza o `SERVICE_CHARGE`.
- No app: `chargeDocuments.ts` passou a exportar `buildChargeWorkbook` e `buildChargeSummarySvg` (sem mudar o que o app gera). `viewer.ts` exporta `refreshedOperationSnapshots`. `server/Dockerfile` copia `chargeControlWorkbook.ts`.
- Diferença deliberada: remover no site um ajuste que veio de crédito da conta-corrente cancela a alocação e devolve o saldo ao lançamento; o app hoje só apaga o ajuste e o saldo fica preso (ver Recados).
- Tela: `mobile-viewer/src/ChargeEditor.tsx` (gaveta da cobrança e "Receber e distribuir"). Em `ChargesTab.tsx`: "Gerar rascunho" ao lado de "Emitir direto", botão "Abrir" nos cards, "Controle em Excel", "Imprimir controle" e "Receber e distribuir". Em `LedgerTab.tsx`: "Usar em cobrança", "Marcar recebido" e o quadro de pagamentos com sobra.
- Testado: `tests/charge-management-api.test.ts` (4, inclui PDF, Excel e SVG reais), suíte completa (362), typecheck, ESLint, build do site, simulação Docker. Tela conferida com `tmp/fake-charge-api.mts`: rascunho com 4 notas e DAE, desconto, CT-e das notas Vassuler (520 sc × R$ 1,50), empréstimo e adiantamento usados, conferência, emissão, imagem convertida em PNG, recebimento de R$ 2.500 com sobra de R$ 205, empréstimo marcado como recebido, gaveta no celular.
- Publicado: commit `7e53877` na branch e na `master`. Railway em `7e53877` às 15:32 (rota nova devolve 401 sem sessão). GitHub Pages publicou `index-xXlaYP6Y.js` às 15:33.
- Pendente: ver "Falta do bloco 3" em Em andamento.

### 2026-11-06 - Claude
- Pedido: "Pode começar as confirmações".
- Feito: `server/src/confirmationManagement.ts`. Cada ação carrega a confirmação inteira (`DealWork`), aplica a regra do `AppRepository` em memória e grava só a diferença. Rotas em `/v1/manage/confirmations`: criar (em branco ou a partir de notas, com itens oficiais da NF, contas e condições padrão da empresa e modelo padrão), editar cabeçalho, itens, partes (empresa, cliente ou manual, com retrato do cadastro), cláusulas (com modelos), parcelas (soma 100% quando há percentual), assinantes (status agregado), conferência, emitir (pendências críticas bloqueiam; número com o prefixo da empresa, piso de `document_sequences` e reaproveitamento de buracos, igual ao app), enviada/assinada, cancelar, substituir, duplicar, excluir rascunho sem número, GET `/:id/pdf` com o mesmo `buildConfirmationPdf` do app. Diferenças: o site não grava `deal_confirmation_document_versions` (arquivos locais de cada PC); a prévia do rascunho não reserva número. `server/Dockerfile` copia `dealConfirmationFiles.ts` e `electron/main/database/mappers.ts`. Tela: `mobile-viewer/src/ConfirmationEditor.tsx` (nova confirmação e editor), cards clicáveis em `ConfirmationsTab.tsx`, `downloadConfirmationPdf` em `api.ts`.
- Testado: `tests/confirmation-management-api.test.ts` (6, inclui PDF real), suíte completa (358), typecheck, ESLint, build do site, simulação Docker. Tela conferida com `tmp/fake-confirmation-api.mts` (ids UUID): criada a partir da NF 1203, comprador e vendedor incluídos, cláusula de modelo, emitida como VCMG 0001, PDF aberto e conferido.
- Observação: no PDF o título "Clausulas" encosta no texto da primeira cláusula; vem do gerador do app (`dealConfirmationFiles.ts`), igual nos dois.
- Publicado: commit `8aaa85d` na branch e na `master`. Railway em `8aaa85d` às 14:55 (`/ready` com banco conectado; rota devolve 401 sem sessão). GitHub Pages publicou `index-DjSmU2hw.js` às 14:58.
- Pendente: PDF assinado, modelos de confirmação/cláusula, piso da numeração e relatórios; depois completar cobranças e conta-corrente.

### 2026-11-06 - Claude (continuando o Codex)
- Pedido: continuar a migração depois que os créditos do Codex acabaram no meio da importação por planilha.
- Feito: revisão do `server/src/spreadsheetManagement.ts` do Codex (inspect/validate/import, limite web 1.000 linhas/15 MB, duplicidade por empresa+responsável+NF+série+data). Ajustes para ficar igual ao app: coluna Cliente escolhe o cadastro pelo nome exato em cada linha (erro se não for único ou sem o papel certo), linhas com aviso só entram com `importWarnings`, conflito de tarifa vira erro da linha. As tabelas `spreadsheet_import_jobs/rows` gravadas no central não sincronizam com os PCs e não têm chave estrangeira nas notas: conferido que não quebra a sincronização. Tela `mobile-viewer/src/SpreadsheetImport.tsx` (arquivo, aba, cabeçalho, colunas sugeridas, padrões, validação linha a linha, importar) e botão "Importar planilha" em `InvoicesTab.tsx`.
- Testado: `tests/spreadsheet-management-api.test.ts` (3, com .xlsx real gerado pelo exceljs), suíte completa (352), typecheck, ESLint, build do site, simulação Docker. Tela conferida com o servidor de teste: 5 linhas, NF 101 agrupada (120,5 sacas), cliente inexistente com erro, linha de aviso fora por padrão.
- Publicado: commit `80a5a3d` na branch e na `master`. Railway em `80a5a3d` às 14:36 (`/ready` com banco conectado; rota da planilha devolve 401 sem sessão). GitHub Pages publicou `index-qrTS0Cn4.js` às 14:39.
- Pendente: confirmações e documentos; resto da lista em "Em andamento".

### 2026-11-06 09:25 - Codex
- Pedido: manter o trabalho do Codex e do Claude coordenado pelo `REGISTRO_AGENTES.md`, sem repetir alterações.
- Feito: reli Recados, Em andamento, Situação atual, Git e código depois dos commits simultâneos do Claude. Não refiz nenhuma implementação. Confirmei que os blocos posteriores do Claude contêm e ampliam o importador XML iniciado no commit `8858b50` e atualizei o estado compartilhado: XMLs especiais estão concluídos; o próximo bloco é planilha.
- Testado: Railway `/health` no commit `e70ec03` e `/ready` com banco conectado; `graobase.com.br` serve o bundle `index-DhUaSF-9.js`, contendo as rotas `/xml/inspect`, `/xml/warehouse` e `/xml/triangulated`.
- Publicado: código já havia sido enviado pelo Claude; esta entrada somente registra a verificação da produção.
- Pendente: importação por planilha; depois confirmações, repasses, contas a pagar e administração. Recado do endereço de empresas terceirizadas no app permanece para uma próxima versão do desktop.

### 2026-11-06 - Claude
- Pedido: "Pode continuar com os XMLs especiais".
- Feito: `server/src/specialXml.ts` com POST `/v1/manage/invoices/xml/inspect` (classifica INVOICE/EVENT/WAREHOUSE/TRIANGULATED), `/xml/event` (registra evento; cancelamento aceito cancela nota e movimentos de armazém, mesmo nota cobrada, como o app), `/xml/warehouse` (movimentos com `deterministicUuid("warehouseMovement", chave, item)`, nomes canônicos dos ajustes manuais, referência da remessa, simbólica sem referência fica PENDING_REVIEW) e `/xml/triangulated` (compra do fornecedor + venda ao cliente por item, contrapartes como no app). `server/src/fiscalEvents.ts`: evento recebido antes da nota faz a nota entrar cancelada (usado também na importação do Codex). Tela: `mobile-viewer/src/SpecialXmlImport.tsx`; `InvoicesTab.tsx` chama /inspect antes da prévia normal.
- Testado: `tests/special-xml-api.test.ts` (4), suíte completa (349), typecheck, ESLint, build do site, simulação do build Docker. Tela conferida com servidor de teste (triangulada e armazém); painel de evento não aberto no navegador.
- Publicado: commit `e70ec03` enviado à branch e à `master`; Railway e Pages conferidos depois pelo Codex (ver entrada acima).
- Pendente: importação por planilha; recado do endereço das terceirizadas no app.

### 2026-11-06 - Claude
- Pedido: "Pode continuar com as operações de terceiros".
- Feito: `server/src/thirdPartyEntities.ts` cria ou reaproveita a empresa TERC-XML pelo CNPJ com o mesmo `deterministicUuid("thirdPartyLegalEntity", cnpj)` do app (conferido: 9 das 16 empresas atuais têm esse id; as 7 de 28/07 são anteriores e são reaproveitadas pelo CNPJ). `server/Dockerfile` copia `deterministicId.ts`. Lançamento manual aceita `issuerPartnerLegalEntityId` (empresas sem cliente vinculado, GET `/v1/manage/third-party-issuers`), como `resolveIssuerLegalEntityFromPartner`. Importação de XML do Codex (`operationalManagement.ts`): empresas TERC-XML deixam de contar como próprias; nota sem CNPJ próprio vira terceirizada (venda sob a TERC-XML do emitente, observação "Nota terceirizada..."); emitente que é fornecedor cadastrado (triangulada) é recusado com aviso para usar o app. Permissão de nota terceirizada vale pela organização. Tela: emissora própria/terceirizada no lançamento, aviso na prévia do XML, etiqueta "Terceirizada" no painel.
- Testado: 2 testes novos (manual com id determinístico e reaproveitamento; XML terceirizado e triangulado recusado), suíte completa (345), typecheck, ESLint, build do site, simulação do build Docker. Tela conferida com o servidor de teste local.
- Publicado: commit `9989a0e` na branch e na `master`. Railway em `9989a0e` às 12:11 (`/ready` com banco conectado; rota de emissoras devolve 401 sem sessão). GitHub Pages publicou `index-whUTenIg.js` às 12:13.
- Pendente: XMLs especiais (armazém, eventos de cancelamento, triangulação) e planilha.

### 2026-11-06 - Claude
- Pedido: "Pode continuar com as devoluções e o DAE".
- Feito: em `server/src/invoiceManagement.ts`, POST `/v1/manage/invoices/:id/returns` e DELETE `/v1/manage/invoice-returns/:id`, espelhando `addFiscalDocumentReturn`/`recalculateDocumentReturnQuantities`/`recalculateClientCharge`: kg ÷ 60, abate na ordem das vendas, limite das sacas brutas, bloqueio depois de pagamento na cobrança, sacaria bloqueada; se a operação está numa cobrança em aberto, atualiza o retrato em `client_charge_operations`, os totais de `client_charges` e o lançamento `SERVICE_CHARGE` da conta-corrente. DAE de frete (valor e referência) no lançamento e na edição; a referência é descartada quando o valor é zero, como no app. Tela: seção Devoluções no painel da nota, sacas brutas x líquidas na operação, campos de DAE nos formulários.
- Testado: 3 testes novos (DAE, devolução e exclusão, cobrança em aberto com DAE e bloqueio após pagamento), suíte completa (343), typecheck, ESLint e build do site. Tela conferida com o servidor de teste local: devolução de 600 kg virou 10 sacas e baixou o serviço de R$ 2.200 para R$ 2.150, remoção restaurou, DAE aparece no resumo e no formulário.
- Publicado: commit `2f13c61` na branch e na `master`. Railway em `2f13c61` às 11:53 (`/ready` com banco conectado; rota de devolução devolve 401 sem sessão). GitHub Pages publicou `index-DJsZw3Jo.js` às 12:01, com devoluções e DAE.
- Pendente: operações de terceiros, XMLs especiais e planilha; o Gabriel testar logado em produção.

### 2026-11-06 - Claude
- Pedido: "Pode começar a migração das notas no site".
- Feito: `server/src/invoiceManagement.ts` com GET/PUT/DELETE `/v1/manage/invoices/:id`, POST `/v1/manage/invoices` (lançamento manual), POST `/:id/confirm` e `/:id/cancel`, PUT `/v1/manage/operations/:id/rate`. Mesmas regras de `AppRepository`: papel Cliente/Fornecedor do responsável, chave duplicada, contrato exigido, pendências, troca de responsável recalculando tarifa com `operation_rate_history` (separada da data), financeiro reabre a nota, sem editar nota cobrada/acertada. Diferenças deliberadas em relação ao app: o site não cancela nota cobrada (o app aceita por causa do cancelamento SEFAZ) e a exclusão é bloqueada quando a nota aparece em `client_charge_operations`, `account_payable_operations`, `client_charge_adjustments` ou `transfer_reconciliation_invoices`, para não deixar referência quebrada na sincronização; vínculos de confirmações canceladas, histórico de tarifa, devoluções, eventos e alertas ignorados são apagados junto. Remessa de sacaria continua só no app. `resolveRate` do Codex foi exportado e reaproveitado. Tela: `mobile-viewer/src/InvoiceEditor.tsx` (painel da nota e lançamento manual), linhas da lista clicáveis em `InvoicesTab.tsx`, estilos no fim de `viewer-overrides.css`.
- Testado: `tests/invoice-management-api.test.ts` (10 testes), suíte completa (340), typecheck do app e do servidor, ESLint dos arquivos, build do site. Tela conferida no navegador com o site local apontando para um servidor de teste em memória (`tmp/fake-invoice-api.mts`, configuração `site-dev` em `.claude/launch.json`; criar `mobile-viewer/.env.local` com `VITE_API_URL=http://127.0.0.1:4790` e apagar depois): lançar, abrir, trocar cliente (tarifa 5,00 → 3,00), confirmar, excluir, layout de celular.
- Publicado: commit `f5faccb` na branch e na `master`. Railway em `f5faccb` às 11:36 (`/ready` com banco conectado; rotas novas devolvem 401 sem sessão). GitHub Pages publicou o bundle `index-CEy2P_xp.js` às 11:44, com o lançamento manual e o painel da nota.
- Pendente: devoluções, DAE, terceiros, XMLs especiais e planilha; o Gabriel testar logado em produção com uma nota real.

### 2026-11-06 - Claude
- Pedido: fazer o coletor da Grão & Grão enviar as notas de jan-jul/2026 para cadastrar no THADEU NOTAS.
- Feito: comando remoto `BACKFILL` com período (coletor, servidor e botão "Enviar notas do periodo" no monitor), fila filtrada por período no servidor, busca resolvendo no servidor os XMLs já cadastrados. Correção do `server/Dockerfile` (faltava `xmlNfeService.ts`; o deploy de `8858b50` estava falhando).
- Testado: suíte completa (330), typecheck do app e do servidor, testes novos de fila por período e comando com período; coletor real rodado contra servidor falso (varredura normal só outubro; período jun-jul enviou 215 XMLs só desses meses). Build do servidor simulado com os arquivos que o Dockerfile copia.
- Publicado: release 1.1.71 (instalador, latest.yml, coletor e checksum); `master` e branch em `1180196`; Railway em `1180196`, `/ready` com banco conectado, migração 012 aplicada, manifesto do coletor anuncia 1.1.71.
- Pendente: o Gabriel atualizar o programa, esperar o coletor da Grão chegar à 1.1.71, mandar "Enviar notas do periodo" de 01/01 a 31/07/2026, buscar Grão MG e SP no período e fechar o programa para o Claude importar só as vendas no THADEU NOTAS (script `tmp/importar-thadeu.mts`, adaptar a origem para `documents/invoices/xml-imports/collector-inbox`).

### 2026-11-06 - Claude
- Pedido: cadastrar no cliente THADEU NOTAS todas as notas de julho/2026 para trás.
- Decisões do Gabriel: só vendas (CFOP 5102/6102); fora das cobranças; Villa agora e preparar a Grão & Grão.
- Feito: 1.008 vendas da Villa MG (695) e Villa ES (313), de 15/01 a 31/07/2026, importadas pelo caminho da tela (`AppRepository` + `inspectXmlFile`) com o script `tmp/importar-thadeu.mts` (fora do Git), com o programa fechado. Excluídas: 50 vendas canceladas, 114 não-vendas (armazém, estornos, devoluções, complemento/acréscimo de valor). THADEU NOTAS não tem tarifa, então as operações têm valor de serviço zero e não entram em alertas nem cobranças.
- Testado: execução completa numa cópia do banco antes; no banco real, integridade e chaves estrangeiras ok, contagens conferidas. Backup: `database/operations-before-thadeu-jan-jul-20261106.sqlite`.
- Publicado: nada (dados locais; a sincronização envia ao abrir o programa). Envio aos outros PCs não confirmado.
- Pendente: Grão & Grão jan-jul. XMLs só no PC remoto; precisa `monthsBack: 10` no `coletor-config.json` de lá e filtro por período na inbox do servidor (hoje `/v1/collector/inbox` devolve no máximo 1.000).

### 2026-11-06 09:05 - Codex
- Pedido: informar o que ainda falta para o site ficar 100% equivalente ao aplicativo e iniciar a execução.
- Conferido: documentação funcional completa, navegação e telas atuais do `mobile-viewer`, APIs web de consulta e mutação e histórico das últimas publicações.
- Feito: primeiro bloco da paridade de Notas e operações. O site agora lê e mostra a prévia do XML autorizado antes de gravar, identifica entrada/saída e o CNPJ próprio, localiza a empresa da contraparte por CNPJ, permite escolher responsável, escopo e produto de cada item, resolve tarifa de venda/compra com a mesma precedência do desktop e grava nota, itens e operações na revisão central auditada. Importações incompletas ficam pendentes em vez de contaminar os indicadores. XML duplicado, inválido e CNPJ próprio desconhecido são bloqueados. Notas de armazém ainda são encaminhadas ao desktop para não alterar o estoque incorretamente.
- Testado: builds do servidor e do site, `git diff --check`, teste novo de XML de entrada com regra de compra e suíte completa com 58 arquivos e 328 testes aprovados.
- Publicado: commit `8858b50`; a implementação foi ampliada pelos commits posteriores do Claude e está em produção no commit `e70ec03`.
- Pendente: importação por planilha, confirmações, repasses, contas a pagar e administração. Coletor, certificados do Windows, backups/restauração locais e atualizador continuarão num agente local.

### 2026-11-06 08:52 - Codex
- Pedido: continuar tudo que fosse necessário para transformar integralmente o aplicativo em site.
- Feito: a tela web de Cobranças passou a selecionar notas/serviços em aberto de um cliente e emitir a cobrança definitiva. A API valida empresa, cliente, escopo, situação das operações, tarifa e contrato obrigatório; grava cobrança, vínculos e retratos das operações, adicionais DAE por nota, lançamento de conta-corrente e histórico na mesma revisão central auditada. As operações ficam faturadas atomicamente, evitando cobrança duplicada. O vencimento e uma observação opcional podem ser informados no navegador.
- Testado: builds do servidor e do site, typecheck, ESLint direcionado, `git diff --check`, testes específicos da API/viewer e suíte completa com 58 arquivos e 327 testes aprovados.
- Publicado: commit `cb865cb` enviado à branch e à `master`. Railway implantou o commit, `/health` e `/ready` estão saudáveis e o banco está conectado. GitHub Pages concluiu com sucesso; `graobase.com.br` serve o bundle com a rota de emissão de cobrança. Uma tentativa sem sessão devolve 401, como esperado. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: migrar notas/XML, confirmações, repasses, contas a pagar e administração web, além dos ajustes avançados de cobranças, até o site substituir 100% do desktop.

### 2026-11-06 08:35 - Codex
- Pedido: continuar tudo que fosse necessário para transformar integralmente o aplicativo em site.
- Feito: a tela web de Cobranças passou a registrar pagamentos parciais ou integrais, validar o saldo aberto, atualizar a situação da cobrança e lançar o recebimento na conta-corrente na mesma revisão central. Os pagamentos ativos aparecem dentro de cada cobrança e podem ser estornados mediante motivo; o estorno preserva o pagamento e a alocação cancelados, cria o lançamento reverso e reabre o saldo da cobrança. Todos os eventos exigem permissão de cobrança e ficam na auditoria central.
- Testado: builds do servidor e do site, typecheck, ESLint direcionado, `git diff --check`, testes específicos da API/viewer e suíte completa com 58 arquivos e 326 testes aprovados.
- Publicado: commit `52cd95a` enviado à branch e à `master`. Railway implantou o commit, `/health` e `/ready` estão saudáveis e o banco está conectado. GitHub Pages concluiu com sucesso; `graobase.com.br` serve o bundle com registro e estorno de pagamentos. Uma tentativa sem sessão devolve 401, como esperado. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: migrar criação/emissão/ajustes de cobranças e os demais fluxos operacionais, financeiros e administrativos até o site substituir 100% do desktop.

### 2026-11-05 22:10 - Codex
- Pedido: transformar integralmente o aplicativo em site, em vez de manter `graobase.com.br` somente para consultas.
- Feito: criada a base de mutações web autenticadas e auditadas sobre `central_records`/`central_change_log`, fazendo as alterações entrarem na mesma revisão que sincroniza os computadores. Clientes/fornecedores/empresas, produtos/apelidos e regras de serviço/entrada ganharam inclusão e edição no navegador. As operações validam escopo, CNPJ, dados e permissão de gestão comercial; a interface foi adaptada para desktop e celular.
- Testado: builds do servidor e do site, typecheck, ESLint direcionado, `git diff --check`, testes específicos da API e suíte completa com 57 arquivos e 323 testes aprovados.
- Publicado: commit `f0e677d` enviado à branch e à `master`. Railway implantou esse commit com `/health` e `/ready` saudáveis e banco conectado. GitHub Pages `42141966508` concluiu com sucesso; `graobase.com.br` serve o bundle com as três APIs de escrita. Uma tentativa sem sessão devolve 401, como esperado. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: migrar os fluxos de notas/XML, cafés armazenados, confirmações, cobranças, conta-corrente, repasses, financeiro e administração para escrita web. Recursos dependentes do Windows (coletor, certificados instalados, backups locais e atualizador) continuam auxiliares locais, mas não impedem o uso principal pelo site.

### 2026-11-05 21:45 - Codex
- Pedido: confirmar se ainda falta algo na conversão gradual do Operações Café para o site.
- Conferido: os módulos operacionais e gerenciais previstos para consulta já estão publicados em `graobase.com.br`; o desktop continua sendo o sistema principal para inclusões, alterações, emissões, baixas e cancelamentos.
- Pendente: implementar operações de escrita no site por endpoints de domínio com validação, permissões e auditoria; depois migrar a administração web (usuários, perfis, permissões, auditoria e configurações). Coletor, certificados do Windows, backups/restauração e atualização do aplicativo devem permanecer locais.
- Publicado: nada; conferência somente leitura.

### 2026-11-05 21:32 - Codex
- Pedido: continuar e fazer o restante da conversão gradual do aplicativo para o site.
- Feito: publicados no site os cadastros comerciais (clientes/fornecedores e CNPJs vinculados), produtos com apelidos de reconhecimento, regras de serviço e de entrada, acertos de entrada, visão financeira, relatórios mensais, Assistente com IA, Conferência de repasses e Comparativo entre dois períodos. Todos os dados passam pela API central autenticada e respeitam a organização/CNPJ permitido ao usuário; foram removidas dessas telas as consultas diretas antigas ao Supabase.
- Testado: builds do servidor e do `mobile-viewer`, typecheck, ESLint dos arquivos alterados, `git diff --check` e `tests/viewer-api.test.ts`. O teste cobre os novos endpoints e o isolamento de escopo. GitHub Pages concluiu com sucesso no commit `d9983a5`; `graobase.com.br` serve o bundle com os novos módulos. Railway também está em `d9983a5`, com `/health` e `/ready` saudáveis e banco conectado.
- Publicado: commits `1732e0e`, `f49b219` e `d9983a5` na branch e na `master`. Nenhuma versão nova do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: migrar operações de escrita (cadastros, lançamentos, emissões, pagamentos, baixas e cancelamentos) por endpoints de domínio com validação e auditoria; migrar a administração web com controle de permissão. Coletor, certificados do Windows, backups/restauração e atualização do aplicativo permanecem locais por dependerem do computador.

### 2026-11-05 14:56 - Codex
- Pedido: listar o que ainda falta na conversão gradual do aplicativo para o site.
- Feito: comparado o menu completo documentado do desktop com a navegação publicada em `graobase.com.br`. Já estão disponíveis, somente para consulta: Dashboard, Notas e operações, Cafés armazenados, Confirmações, Cobranças e Conta-corrente.
- Diagnóstico: faltam telas de Comparativo, Assistente, cadastros comerciais, produtos, regras, reconhecimento de produtos, repasses, pagamentos de entrada, financeiro e administração. Também falta transformar os seis módulos existentes de somente leitura em fluxos de inclusão/edição/baixa/emissão. Coletor de pastas, certificados do Windows, backups e atualização do desktop continuam sendo recursos locais.
- Publicado: nada; análise somente leitura.
- Pendente: Gabriel escolher o próximo bloco. Recomendação: migrar primeiro Clientes e empresas, Produtos e Regras por saca, pois são a base para as operações de escrita posteriores.

### 2026-11-05 14:51 - Codex
- Pedido: seguir para o próximo passo da conversão gradual do aplicativo para o site.
- Feito: publicada a consulta web de Cafés armazenados. A tela usa a API central autenticada, respeita organização/CNPJ próprio e apresenta saldo por armazém e produto, totais em sacas e kg, armazéns com saldo, movimentos ativos, pendências e histórico de remessas, retornos, baixas simbólicas e ajustes manuais. A consolidação usa o CNPJ do armazém como identidade e preserva a nomenclatura canônica do ajuste manual, igual ao aplicativo.
- Testado: build do servidor, build do `mobile-viewer`, typecheck, ESLint dos arquivos alterados, `git diff --check` e `tests/viewer-api.test.ts` aprovados. O teste cobre ajuste manual, remessa/retorno, saldo líquido, CNPJ, produto e movimento pendente. GitHub Pages `42078155894` concluiu com sucesso; o bundle público contém Cafés armazenados e `/v1/viewer/warehouses`. Railway está no commit `c6550a5`, `/health` e `/ready` saudáveis, banco conectado e a rota sem sessão devolve 401.
- Publicado: commit `c6550a5` na branch e na `master`; módulo disponível em `graobase.com.br`. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: validar os saldos reais no site e escolher o próximo módulo da migração gradual.

### 2026-11-05 14:25 - Codex
- Pedido: continuar a implementação gradual do site do Operações Café.
- Feito: publicada a consulta web de Notas e operações. A tela usa a API central autenticada, respeita organização/CNPJ e permite filtrar período, entradas/saídas, ativas, pendentes e canceladas, além de busca textual. Exibe empresa própria, contraparte fiscal do XML, responsável comercial, produtos, sacas, valor fiscal, origem e situação. As sacas são somadas pelos itens da NF para não duplicar operações triangulares.
- Testado: build do servidor, build do `mobile-viewer`, typecheck, ESLint dos arquivos alterados, `git diff --check` e `tests/viewer-api.test.ts` aprovados. O teste cobre saída e entrada pendente, contraparte fiscal, itens e filtros. GitHub Pages `42073668265` concluiu com sucesso; o bundle publicado contém Notas e operações e `/v1/viewer/invoices`. Railway está no commit `63a978e`, `/health` e `/ready` saudáveis, banco conectado e a rota sem sessão devolve 401.
- Publicado: commit `63a978e` na branch e na `master`; módulo disponível em `graobase.com.br`. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: validar os números reais no site com uma empresa e escolher o próximo módulo da migração gradual.

### 2026-11-05 10:18 - Codex
- Pedido: corrigir o erro ao criar fechamento de compra da Villa a partir de uma nota que já tinha empresa identificada.
- Achado: a NF de entrada 49 da Villa ES (500 sacas, R$ 485.000,00) tem no XML a emitente RODRIGUES ARMAZEM E COMERCIO LTDA, CNPJ 68.369.948/0001-52, e essa empresa existe no cadastro; porém `fiscal_documents.partner_legal_entity_id` ficou vazio. A tela considerava somente esse campo e ignorava o CNPJ fiscal do XML.
- Feito: a confirmação agora resolve a empresa contraparte pelo CNPJ do XML quando o vínculo técnico da nota estiver vazio. Em compra usa o emitente/vendedor; em venda usa o destinatário/comprador. O responsável comercial continua independente da empresa fiscal.
- Testado: typecheck, build de produção e 6 testes direcionados aprovados, incluindo compra com a Villa como destinatária e empresa vendedora sem vínculo técnico na nota.
- Publicado: nada. Alteração preparada para a 1.1.71; não publicar sem o Gabriel pedir.
- Pendente: Gabriel pedir a publicação e depois testar o fechamento da NF 49 na versão atualizada.

### 2026-11-05 09:35 - Codex
- Pedido: seguir para a próxima parte da conversão gradual do aplicativo para o site.
- Feito: publicada a consulta web de Conta-corrente em `graobase.com.br`. A tela usa a API central autenticada, respeita organização/CNPJ e oferece cliente, período, busca, filtros por efeito, resumo financeiro e histórico inclusive de lançamentos cancelados. O resumo replica o desktop e inclui notas confirmadas ainda sem cobrança emitida.
- Testado: build do servidor, build do `mobile-viewer`, typecheck, ESLint dos arquivos alterados e `tests/viewer-api.test.ts` aprovados. O teste cobre serviços, acréscimos, adiantamentos, pagamentos, cancelamentos e saldo. GitHub Pages `42028028316` concluiu com sucesso; bundle publicado contém Conta-corrente e `/v1/viewer/ledger`. Railway está no commit `987054d`, `/ready` saudável e banco conectado.
- Publicado: commit `987054d` na branch e na `master`; Conta-corrente disponível no site. Nenhuma versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: validar os valores reais com um cliente no site e escolher o próximo módulo da migração gradual.

### 2026-11-05 09:05 - Codex
- Pedido: retomar a conversão gradual do aplicativo para o site, sem desativar o desktop e sem tocar na Grãonex.
- Achado: a API de cobranças já estava no Railway, mas o GitHub Pages ainda servia a interface anterior. Publicações feitas pela branch compilavam, porém o ambiente Pages recusava o deploy; a `master` é a origem autorizada.
- Feito: a branch atual foi integrada com a `master` sem conflitos e enviada para as duas referências no commit `5a23b2a`. A tela web de Cobranças foi publicada com duas abas: Notas em aberto e Cobranças emitidas. Inclui período, cliente, busca, situação, totais e download do PDF.
- Testado: build de produção do `mobile-viewer`, ESLint dos arquivos da etapa e `tests/viewer-api.test.ts` aprovados. Workflow GitHub Pages `42023979435` concluído com sucesso. `graobase.com.br` serve o bundle novo com Cobranças e Confirmações; Railway está no commit `5a23b2a` e `/ready` confirma banco conectado.
- Publicado: etapa de consultas web de cobranças em `graobase.com.br`. Nenhuma nova versão do desktop foi gerada e nada da Grãonex foi alterado.
- Pendente: escolher e migrar o próximo módulo gradualmente, mantendo o desktop como alternativa.

### 2026-11-05 08:50 - Codex
- Pedido: publicar a atualização pendente com o cancelamento seguro de lançamentos.
- Feito: versão e changelog atualizados para 1.1.70; commits `efb122f` e `f1cd2c3` enviados à branch `codex/central-server-neon`.
- Testado: suíte completa com 55 arquivos e 318 testes aprovados; typecheck aprovado; lint específico da alteração aprovado; smoke test do aplicativo empacotado e verificador de release aprovados. O lint global continua falhando por milhares de ocorrências preexistentes em `.codex-tmp`, artefatos compilados e scripts antigos não relacionados à versão.
- Publicado: release pública `v1.1.70`, fora de rascunho, com instalador Windows, `latest.yml`, blockmap, coletor portátil e SHA-256 do coletor. O primeiro envio do coletor sofreu `ECONNABORTED`; a repetição isolada concluiu normalmente. O instalador remoto foi baixado e seu SHA-512 confere com o `latest.yml`; o coletor remoto foi baixado e seu SHA-256 confere tanto com o arquivo publicado quanto com o binário local.
- Pendente: instalar a 1.1.70 nos computadores. Próxima versão 1.1.71, somente mediante autorização do Gabriel.

### 2026-11-05 08:30 - Codex
- Pedido: cancelar o adiantamento incorreto de R$ 100.000,00 da conta-corrente do Rafael, permitir cancelamentos seguros pela própria tela e corrigir o CNPJ do armazém SABANA para `32.611.305/0001-26`.
- Dados corrigidos: o lançamento `20924b5c-954f-4f35-a10c-0fdb971d2aef` foi marcado como `CANCELLED`, teve o saldo disponível zerado e permaneceu no histórico para auditoria. O ajuste manual de 329 sacas da SABANA foi vinculado ao CNPJ `32611305000126`, sem alterar quantidade, produto ou histórico. Os dois registros permaneceram corretos após a sincronização central avançar para a revisão 2998, sem erro.
- Segurança: backups SQLite criados antes das duas correções em `backups/manual-before-cancel-ledger-2026-11-04-1652.sqlite` e `backups/manual-before-fix-sabana-cnpj-2026-11-05T11-26-13-956Z.sqlite` dentro da pasta de dados do aplicativo.
- Código preparado: a conta-corrente ganhou a ação `Cancelar lançamento`, exigindo motivo, preservando o histórico e bloqueando pagamentos, cobranças, estornos e créditos já utilizados. A ação será incluída na próxima versão 1.1.70.
- Testado: typecheck aprovado; `client-charges-ledger`, paridade dos preloads e IPC somaram 36 testes aprovados. `git diff --check` sem erro.
- Publicado: nada. O cancelamento e a correção da SABANA já estão nos dados sincronizados, mas o novo botão depende de publicação futura.
- Pendente: publicar a 1.1.70 somente quando o Gabriel pedir.

### 2026-11-04 16:42 - Codex
- Pedido: orientar como excluir um adiantamento de R$ 100.000,00 lançado incorretamente em 04/11/2026 na conta-corrente.
- Achado: a tela e a API atuais permitem criar lançamentos, mas não oferecem ação para excluir ou cancelar um lançamento do histórico. O resumo já considera somente registros com status `CONFIRMED`, e a tabela já sabe exibir status `CANCELLED`.
- Orientação: não criar um acréscimo contrário apenas para compensar. A correção adequada é cancelar o lançamento, preservando o registro para auditoria e retirando-o do saldo.
- Feito: diagnóstico somente leitura; nenhum dado nem código alterado.
- Publicado: nada.
- Pendente: mediante confirmação do Gabriel, cancelar diretamente este adiantamento específico e/ou implementar um botão “Cancelar lançamento” com confirmação e bloqueio quando o valor já tiver sido usado em cobrança.

### 2026-11-04 16:18 - Codex
- Pedido: publicar a atualização 1.1.69 que estava pendente.
- Feito: versão e changelog atualizados; renovação automática da sessão central commitada em `6d7c92b`; correção anterior da busca de CNPJ está no commit `32191c7`; branch `codex/central-server-neon` enviada ao GitHub.
- Testado: typecheck, ESLint dos arquivos alterados, smoke test do pacote e verificador de release aprovados. A suíte completa passou 316 de 317 testes; um teste de cobrança excedeu o limite enquanto outras validações rodavam em paralelo e passou isoladamente logo depois (1/1). O novo teste de renovação da sessão passou.
- Publicado: release pública `v1.1.69` no repositório de instaladores, com instalador Windows, `latest.yml`, blockmap, coletor portátil e SHA-256 do coletor. O primeiro envio do coletor sofreu `ECONNABORTED`, foi repetido isoladamente e concluído. A API do GitHub confirmou a release fora de rascunho e todos os cinco arquivos enviados; o instalador remoto foi baixado e conferido contra o SHA-512 do `latest.yml` remoto.
- Orientação de instalação: se o instalador disser que não consegue fechar o Operações Café, fechar o aplicativo (inclusive no Gerenciador de Tarefas, se necessário) e clicar em Repetir. Isso não apaga os dados.
- Pendente: instalar a 1.1.69 nos computadores. No PC 2, entrar novamente uma vez depois da atualização para carregar as credenciais da sessão; a partir daí a renovação é automática.

### 2026-11-04 15:48 - Codex
- Pedido: notas da MUNIZ foram lançadas no PC 2, mas não aparecem neste computador.
- Achado: este computador está recebendo normalmente e avançou até a revisão central 2952, com sucesso às 15:44. Inclusive recebeu notas novas de outras empresas, mas nenhuma nota nova da MUNIZ. Portanto, o PC 2 ainda não enviou essas notas ao servidor central.
- Orientação imediata: no PC 2, sair da conta e entrar novamente para renovar a sessão central; aguardar a sincronização e conferir os números das notas. Fechar e abrir pode não renovar a autenticação.
- Correção permanente: a renovação automática de sessão já está preparada localmente para a 1.1.69, mas ainda não foi publicada.
- Publicado: nada.
- Confirmação posterior: a 1.1.69 ainda não está disponível; `package.json` e a última release publicada permanecem na 1.1.68.
- Pendente: obter os números das notas da MUNIZ e/ou confirmar o envio depois de relogar no PC 2; publicar a 1.1.69 somente quando o Gabriel autorizar.

### 2026-11-04 15:40 - Codex
- Pedido: conferir por que notas emitidas hoje para a empresa MUNIZ não permitem criar fechamento.
- Achado: não existe no banco local nenhuma NF-e de 04/11/2026 ligada ao CNPJ `67.994.763/0001-76`, nem pelo vínculo da empresa nem dentro do snapshot fiscal bruto. A sincronização central já voltou a funcionar e estava atualizada na revisão 2948, com sucesso às 15:38 (horário local), portanto o problema ocorre antes da confirmação: essas notas ainda não entraram neste banco.
- Decisão: não é necessário atualizar o programa para resolver este caso; uma atualização não cria notas que ainda não foram coletadas/importadas. A correção separada da busca por CNPJ formatado continua preparada para a próxima versão.
- Feito: diagnóstico somente leitura; nenhum dado ou código alterado.
- Publicado: nada.
- Pendente: obter os números das notas para verificar se faltou coleta/importação, se foram emitidas por outro CNPJ próprio ou se estão em outro computador sem envio central.

### 2026-11-04 15:25 - Codex
- Pedido: investigar por que não foi possível criar uma confirmação com notas da MUNIZ COMERCIO DE GRAOS LTDA.
- Achado: nenhuma tentativa da MUNIZ chegou a criar rascunho no banco, indicando bloqueio ainda na seleção. Todas as notas confirmadas dessa empresa são de outubro ou anteriores; a tela abre o filtro de notas no mês atual (novembro), por isso elas ficam ocultas até ampliar o período. Para Villa MG, as notas de outubro são 838, 839, 843, 844, 845, 863 e 864.
- Testado: numa cópia isolada do banco real, foi criada com sucesso uma confirmação de compra usando a NF 864 e a empresa MUNIZ sem cliente/corretor vinculado. Nenhum dado real foi alterado.
- Feito: diagnóstico apenas; nenhum código nem dado de produção foi alterado nesta etapa.
- Publicado: nada.
- Pendente: o Gabriel deve selecionar o intervalo de outubro na tela de criação. Se houver outra mensagem depois de selecionar as notas, registrar o texto ou imagem para investigar essa segunda etapa.

### 2026-11-04 15:05 - Codex
- Pedido: continuar a migração web e corrigir um CNPJ que o sistema dizia já estar cadastrado, mas não aparecia na lista de empresas.
- Achado: o CNPJ `67.994.763/0001-76` já existe como MUNIZ COMERCIO DE GRAOS LTDA, está ativo e ainda não está vinculado a cliente/corretor. A busca da tela comparava o CNPJ formatado com os dígitos armazenados e por isso ocultava o registro.
- Feito no desktop: a lista e o seletor de vinculação agora pesquisam CNPJ com ou sem pontuação. Se o usuário tentar cadastrar novamente um CNPJ existente, o formulário fecha e a empresa existente é localizada na lista, com orientação para editar ou vincular.
- Feito no site: preparada a consulta somente leitura de cobranças emitidas dentro da tela Cobranças, mantendo também as notas em aberto. Inclui filtros, totais, vencimento calculado e download do PDF.
- Testado: build do servidor, build do `mobile-viewer`, typecheck, ESLint dos arquivos alterados, testes específicos e suíte completa (55 arquivos, 317 testes); tudo aprovado.
- Publicado: nada nesta etapa. O site em produção continua na etapa das confirmações e o desktop continua na 1.1.68.
- Pendente: publicar a consulta web de cobranças e incluir a correção da busca de empresas na próxima versão do desktop somente quando o Gabriel pedir.

### 2026-11-04 10:55 - Codex
- Pedido: publicar a primeira ampliação da migração web gradual do Operações Café.
- Feito: commit `9d4bfc0` enviado à branch `codex/central-server-neon`; integração sem conflitos com a `master` no commit `68785d6`, preservando as correções exclusivas que já existiam nela.
- Testado: build do servidor, build de produção do `mobile-viewer` e teste da API do viewer na árvore integrada. Após a publicação, `graobase.com.br` passou a servir o novo JavaScript contendo a tela “Confirmações” e o endpoint `/v1/viewer/confirmations`; a rota sem sessão retorna 401, como esperado. `/health` informa o commit `9d4bfc0` e `/ready` está saudável com o banco conectado.
- Publicado: GitHub Pages concluído com sucesso pelo workflow `41841972183`; API Railway publicada e saudável. Nenhuma release nem instalador Windows foi gerado.
- Pendente: validar o login e os dados reais da tela “Confirmações” com um usuário do sistema. Continuar a migração web módulo a módulo, sem desativar o desktop.

### 2026-11-04 10:42 - Codex
- Pedido: iniciar aos poucos a migração do Operações Café para navegador, sem desativar o aplicativo, usando `graobase.com.br` e sem tocar na Grãonex.
- Verificado: `graobase.com.br` já aponta para GitHub Pages e serve o `mobile-viewer`; a API central e o banco estavam saudáveis em `/health` e `/ready`.
- Feito: primeira ampliação segura e somente leitura do site. Adicionado endpoint autenticado `/v1/viewer/confirmations` com controle de acesso por organização/CNPJ, período e status; a resposta traz número, empresa, contraparte, data, sacas, valor e situação. O menu web ganhou a tela “Confirmações”, com filtros e busca. O aplicativo desktop permanece inalterado e ativo.
- Testado: build do servidor, build do `mobile-viewer`, ESLint dos arquivos alterados, testes específicos do viewer e suíte completa (55 arquivos, 317 testes), além do typecheck; tudo aprovado. O build web mantém apenas avisos já existentes sobre resolução de fontes em tempo de build.
- Publicado: nada. A nova tela depende de publicar a API e o GitHub Pages; não publicar junto com outras alterações sem o Gabriel pedir.
- Pendente: publicar esta etapa quando autorizado e então validar login e dados reais em `https://graobase.com.br`. Próximas etapas devem migrar um módulo por vez, mantendo o desktop como alternativa até as gravações web estarem maduras.

### 2026-11-04 10:21 - Codex
- Pedido: avaliar se migrar o Operações Café para o navegador resolveria os problemas de sincronização entre PCs.
- Recomendação: sim, desde que o navegador use diretamente uma API e um único banco central, sem uma cópia SQLite completa por computador. Apenas trocar a interface Electron por uma página web mantendo bancos locais e sincronização não resolve.
- Arquitetura sugerida: sistema principal web/central; coletor e, quando necessário, um auxiliar local para XML, certificado A1 e arquivos do Windows. Migração gradual por módulos, mantendo o desktop durante a transição.
- Feito: análise apenas; nenhum código alterado além deste registro.
- Publicado: nada.
- Pendente: Gabriel decidir se quer iniciar um plano de migração gradual para web.

### 2026-11-04 10:10 - Codex
- Pedido: não exigir sair e entrar sempre que a sessão central expirar.
- Feito: `CentralSyncService` agora guarda em memória a credencial usada no login, detecta 401, renova a sessão central silenciosamente e repete a requisição original. Renovações simultâneas compartilham uma única tentativa; logout durante a renovação não reabre a sessão encerrada.
- Testado: teste novo de expiração/renovação automática, suíte completa (317 testes), typecheck e ESLint dos arquivos alterados; tudo aprovado.
- Publicado: nada. Correção preparada para a versão 1.1.69.
- Pendente: publicar somente quando o Gabriel pedir. Na versão 1.1.68 já instalada, ainda será necessário sair e entrar uma vez para enviar as 25 notas que ficaram locais; depois de instalar a próxima versão, a renovação será automática.

### 2026-11-04 09:56 - Codex
- Pedido: investigar por que a NF 1916 não apareceu no PC 2.
- Achado: a NF 1916 está íntegra neste PC (Villa MG, 04/11/2026, 600 sacas, confirmada), mas não entrou no baseline da sincronização. O servidor central retorna 401/UNAUTHORIZED desde 04/11 às 08:12; a última sincronização bem-sucedida foi 03/11 às 23:20 (revisão 2915).
- Impacto: não é só a NF 1916. Há 25 documentos novos/alterados sem baseline desde a última sincronização, incluindo as NF 1897 a 1916 (com lacunas), Villa ES 843 a 847 e o cancelamento da NF 1905.
- Feito: apenas diagnóstico, sem alterar banco ou código.
- Testado: conferidos `central_sync_state`, `central_sync_baseline`, documentos, itens, operações e `main.log`.
- Publicado: nada.
- Pendente: sair e entrar novamente no PC que lançou as notas para renovar a sessão central; depois conferir o envio e, se necessário, renovar a sessão do PC 2. Avaliar renovação automática do token para evitar recorrência.

### 2026-11-04 09:44 - Codex
- Pedido: atualizar `VENDAS 10-26.xlsx` com todas as notas de venda de outubro.
- Feito: gerada uma cópia em `outputs/2026-11-04-vendas-outubro/VENDAS 10-26 - ATUALIZADA.xlsx`, reconstruindo a aba DADOS com as 930 NF-e de venda confirmadas e não canceladas de 01/10 a 31/10/2026. Operações múltiplas da mesma NF foram consolidadas em uma linha. A aba RESUMO foi recalculada e recebeu seis clientes novos.
- Testado: arquivo exportado e reaberto; 930 linhas, 285.793,155403 sacas, intervalo completo de outubro e nenhuma fórmula com erro. Prévia visual conferida nas duas abas.
- Publicado: nada; o arquivo original da Área de Trabalho foi preservado.
- Pendente: nenhum.

### 2026-11-03 - Claude
- Pedido: NF 1891, 1892 e 1893 (Villa MG, importadas por XML às 15:45) não apareciam no PC 2.
- Causa: o canal `xmlImports:execute` não estava na lista de verbos que disparam a sincronização; as notas ficaram esperando a varredura de segurança de 10 minutos e subiram às 15:55 sem intervenção.
- Feito: lista invertida para "tudo menos leitura" em `isLikelyDataMutation`.
- Testado: `tests/ipc.test.ts` e typecheck do Electron. Confirmado no banco deste PC que as três notas entraram no baseline (enviadas). Não confirmado no PC 2.
- Publicado: versão 1.1.68, em 2026-11-03, junto com sacaria e conta de cobrança.

### 2026-11-03 - Claude
- Pedido: explicação completa do Operações Café para o Claude entender e comparar com a Grãonex.
- Feito: `docs/FUNCIONALIDADES_OPERACOES_CAFE.md`, montado a partir do código, menu, migrações, servidor e changelog. Sem dados de clientes nem contas.
- Publicado: nada. Sem commit.

### 2026-11-03 - Claude
- Pedido: a conta trocada nas cobranças da Villa MG mudou a conta das confirmações; separar as duas.
- Causa: a tela de cobrança gravava nos mesmos campos `default_*` da empresa, que a confirmação usa como padrão.
- Feito: campos `charge_*`, tela de cobrança edita só eles, cadastro da empresa mostra as duas contas, PDF da cobrança usa a conta de cobrança.
- Banco deste PC: Villa MG está com a conta da cobrança (ag. 2479, conta 13000793-9, PIX 44.963.370/0004-42) nos campos de confirmação. As confirmações usavam ag. 2479, conta 130009247, PIX 44.963.370/0005-23. VCMG 0201 e 0203 saíram com a conta errada, mas já estão substituídas; nenhuma ativa ficou errada.
- Testado: suíte completa (314), typecheck, lint; migração rodada numa cópia do banco real sem marcar empresas como alteradas. Telas não abertas no programa.
- Publicado: nada. Sem commit.
- Pendente: depois de atualizar todos os PCs, salvar a conta 13000793-9 na tela de cobrança e devolver a 130009247 ao cadastro da empresa (contas das confirmações).

### 2026-11-03 - Claude
- Pedido: cobrar a remessa de big bag por unidade informada na nota, sem somar sacas.
- Feito: importação, tela da nota, troca de cliente, bloqueio de devolução, cobrança (tela e PDF/imagem) tratam sacaria por unidade.
- Testado: suíte completa (312 testes), typecheck e lint dos arquivos alterados. Tela da nota e cobrança não abertas no programa.
- Publicado: nada. Sem commit.

### 2026-11-03 - Claude
- Pedido: como reconhecer notas de BIG BAG (NF 7414 virou 4.333 sacas).
- Achado: NF 7411 e 7414 (Grão & Grão para CAFEEIRA TERRA BOA) são "REMESSA DE VASILHAME OU SACARIA", CFOP 5920, NCM 6305.32: big bags vazios a R$ 30, peso total de 1 kg por unidade. Não têm café. O sistema converte BIG BAG como 1.000 kg (`isXmlBigBagUnit`/descrição em `appRepository.ts`, perto da linha 5182). A NF 7411 já está no banco como 1.083,33 sacas e R$ 5.416,67 a cobrar do cliente TERRA, ainda não cobrada.
- Nada alterado nesse momento; depois implementado conforme decisão do Gabriel (ver entrada seguinte).

### 2026-11-02 - Claude
- Pedido: aplicar os ajustes recomendados na conferência do comparativo.
- Feito: notas canceladas fora do Comparativo e dos totais do Resumo (`withoutCanceledDocuments` em `appRepository.ts`); "Clientes novos" renomeado. Sem alteração no motor de sincronização nem nos dados.
- Publicado: versão 1.1.67, em 2026-11-02.
- Pendente: o Gabriel decidir sobre a correção da sincronização e o cancelamento da operação da NF 1780 no banco.

### 2026-11-02 - Claude
- Pedido: conferir a imagem do comparativo Agosto x Outubro com o banco.
- Feito: 42 valores conferidos por SQL independente no banco local (revisão central 2832), todos iguais. Nenhum código alterado.
- Achados, sem correção: NF 1780 está cancelada, mas a operação segue CONFIRMED (atualizada depois do cancelamento, causa não investigada) e conta 550 sacas e R$ 2.750 em outubro no Comparativo e no Resumo. "Clientes novos" significa só sem venda no período anterior: KATUAI e RIO PARDO já vendiam em setembro.
- Pendente: o Gabriel decidir se o Comparativo exclui notas canceladas e se renomeia "Clientes novos"; conferir a NF 1780.

### 2026-10-31 - Claude
- Pedido: melhorar o layout do Comparativo, mostrar a imagem sem precisar salvar, usar o tema da empresa e somar sempre todas as empresas.
- Feito: filtros em coluna à esquerda e imagem inteira à direita, botão Ampliar, geração automática ao abrir, ao usar atalhos e ao trocar de empresa. Removido o filtro de empresas. Cores e logo vêm da organização selecionada.
- Testado: suíte completa, typecheck e tela com a barra e o menu reais no navegador interno, com dados de IPC simulados. PNG dos dois temas gerados com dados reais. Salvar e copiar não foram testados no programa instalado nesta rodada.
- Publicado: versão 1.1.66, em 2026-11-02.
- Pendente: o Gabriel testar salvar e copiar a imagem no programa instalado.

### 2026-10-31 - Claude
- Pedido: publicar a atualização.
- Feito: versão 1.1.65 com o Comparativo e a troca de cliente; commit do código pendente das versões 1.1.63 e 1.1.64.
- Pendente: o Gabriel testar salvar e copiar a imagem no programa instalado.

### 2026-10-31 - Claude
- Pedido: comparativo entre períodos que gera imagem, no modelo enviado pelo Gabriel, com liberdade para acrescentar ideias.
- Feito: tela Comparativo, atalhos de período, mesmo intervalo de dias em todos os meses, filtro por grupo ou empresa, salvar e copiar imagem. Acréscimos: média por dia, clientes novos e sem vendas, maiores altas e quedas, observações e pontos de atenção automáticos.
- Decisões técnicas: mesmo recorte do card "Sacas vendidas" do Resumo (vendas não canceladas pela data da operação, inclusive rascunhos, que a imagem avisa). A imagem é desenhada em canvas porque a captura de janela oculta no Windows corta no tamanho da tela. O quadro de divergência DADOS x RESUMO do modelo não entrou, porque é da planilha.
- Testado: suíte completa, typecheck, build e imagens PNG geradas com os dados reais. Não testado na tela do programa instalado (salvar e copiar não foram clicados).
- Publicado: nada. Sem commit.
- Pendente: o Gabriel precisa conferir por que agosto tem 503.725 sacas no sistema e 650.665 na planilha dele; julho não tem vendas lançadas no banco deste computador.

### 2026-10-31 - Claude
- Pedido: permitir trocar o cliente de uma nota já ligada a uma confirmação; criar este registro.
- Feito: a mudança no código já estava no disco, sem commit, alterada às 10:34. O autor não foi confirmado; o Codex estava aberto nesse horário. Ajustei `tests/deal-confirmations.test.ts` e `tests/xml-imports.test.ts` ao novo comportamento e a mensagem em `OperationsPage.tsx`, que ainda pedia para confirmar a nota de novo. Criei este arquivo, `AGENTS.md` e `CLAUDE.md`.
- Testado: suíte completa e typecheck. Não testado na tela do programa.
- Publicado: nada.
- Pendente: commit e versão 1.1.65, junto com as próximas alterações do Gabriel.

### 2026-10-30 - Codex (reconstruído pelo Claude a partir dos arquivos; autoria presumida)
- Feito: CT-e calculado pelas sacas das notas selecionadas e melhorias no PDF de cobrança.
- Publicado: 1.1.63 e 1.1.64, sem commit.

### 2026-10-30 - Claude
- Feito: nota deixou de ficar travada por confirmação cancelada; commits `cab2a7f` e `430104b`.
- Publicado: 1.1.62.

### 2026-11-24 - Claude (teste de importação de XML com arquivo real, ambiente local)
- Arquivo de teste: `C:/Users/gabri/Downloads/10-nfe.xml` (NF-e de RODRIGUES ARMAZEM E COMERCIO LTDA para VILLA COFFEE, chave 3226...0101095952413). Foi importado só no banco local de teste (`operacoes_local`), nunca em produção.
- Feito: a sessão local estava bloqueada ("Sessao ausente ou bloqueada"); desbloqueada com a senha de teste local de `server/.env`. O valor não foi copiado para este registro.
- Tentativa 1 e 2: drop real do arquivo na dropzone de "Notas recebidas" (File sintético). Nada apareceu na fila, sem mensagem.
- Tentativa 3: drop com caminho do disco sobrescrito no `window.operationsCafe.getDroppedFilePaths` (só nesta aba, restaurado depois). O engine respondeu "Erro XML: Caminho de arquivo não permitido no site." (`server/engine/host.ts`, `isAllowedPath`/`sanitizePaths`, código PATH_NOT_ALLOWED). Esse teste foi só diagnóstico; não representa o fluxo do usuário.
- Tentativa 4: drop real após restaurar a função original. Mesmo erro "Caminho de arquivo não permitido no site".
- Não identificado: a causa exata. O upload do site (`web/electronRenderer.ts`, `uploadDroppedReferences`) devolve um caminho em `server/engine/host.ts` (`uploadsDir`, `web-uploads`), que deveria estar em uma raiz permitida. Falta descobrir qual campo do payload (ou do resultado) traz um caminho fora das raízes.
- Pendente: resolver o erro acima antes de validar a fila, os dados extraídos e o resultado. Nenhum código foi alterado nesta etapa.

### 2026-11-24 - Claude (correção do drop de XML no site)
- Causa do erro: `prepareDroppedXmlImport` (`OperationsPage.tsx`) filtrava os arquivos pela extensão do caminho. No site, o "caminho" do arrastado é um token `web-file:<uuid>`, sem `.xml`, então o drop era descartado com "Arraste somente arquivos XML". A mensagem "Caminho de arquivo não permitido" era de uma tentativa de teste com caminho cru do Windows, não do fluxo real.
- Correção: o filtro passou a usar `file.name` antes de pedir os caminhos. Nenhuma regra de negócio mudou.
- Validado no site dev (banco de teste): o drop de um XML entra na fila como "Válido" e o painel "Dados extraídos" mostra emitente, destinatário, produto, sacas, preço, número, chave e natureza da NF 10 (RODRIGUES → VILLA COFFEE). Typecheck passou; 395 testes passaram.
- Método do teste com o XML real: o arquivo de `Downloads` foi copiado para a pasta de uploads do engine de teste (`C:/tmp/operacoes-cafe-engine/web-uploads/`, raiz permitida). Foi só para teste local; não é caminho de produção.
- Não testado: "Validar fila" (grava nota no banco de teste; precisa escolher o cliente/corretor).

### 2026-11-24 - Claude (validação da fila do XML com cliente da cobrança)
- Cliente da cobrança escolhido: "Cliente Teste 01" (cadastro fictício, único sugerido na busca). Banco: local de teste.
- "Validar fila" executada: resultado com 1 arquivo válido (10-nfe.xml, NFE_PROC, sem erro), 0 erros, 0 notas. A nota ainda não foi salva ("Nota ainda não salva").
- Pendente: salvar a nota (passo separado, só com aprovação).
- Nota salva (banco de teste): o arquivo 10-nfe.xml ficou "Importada", NOTAS 1, ERROS 0 (chave 3226…2413). Obs.: o botão "Salvar nota" do topo é só um passo do stepper; a gravação é o botão "Importar XMLs" do rodapé.

### 2026-11-24 - Claude (regra por saca para Cliente Teste 01, teste local)
- Cadastrada regra por saca (banco de teste): Cliente Teste 01, Mesma UF, produto Todos, R$ 1,00 normal, vigência a partir de 01-09-2026.
- Ajustes feitos depois: vigência começava em 01-11-2026, depois da nota (28-09-2026); produto estava em "Café arábica (teste)". Ambos ajustados.
- A nota 10 (NF 10/1, R$ 575,00) continua com tarifa R$ 0,00 ("Tarifa pendente") mesmo após "Salvar condição e recalcular" e a regra atualizada. Causa não identificada.
- Descartado: "Trocar responsável e recalcular" não serve para o mesmo cliente (o botão só habilita se o responsável mudar).
- Próximo passo: investigar `resolveRate` (`server/src/operationalManagement.ts`) com os dados da nota 10 (produto ligado, UF, parceiro/entidade).

### 2026-11-24 - Claude (causa da tarifa zerada da nota 10, teste local)
- Causa: a regra de teste tinha "Empresa da nota especifica" = "Cliente Teste 01 Ltda" (`counterparty_partner_legal_entity_id = afde7727…`). Erro meu ao preencher o formulário: escolhi esse campo achando que era o filtro de cliente. A operação da nota 10 não tem contraparte (`counterparty_partner_legal_entity_id` vazio), porque a importação busca a entidade pelo CNPJ do XML (RODRIGUES → VILLA), que não é o do cliente. Então `resolveRate` (`server/src/operationalManagement.ts`) nunca casava a regra.
- Correção: "Empresa da nota especifica" voltou para "Todas" na regra de teste. Resultado: a nota 10 mostra "0,5 sacas × R$ 1,00 = R$ 0,50", sem tarifa pendente.
- Observação (não alterada): para importação de XML cuja contraparte não é o cliente da cobrança, uma regra restrita à entidade do cliente nunca casa. Vale considerar isso no cadastro de regras.
- Commit `39ffe6d` enviado para `origin/codex/central-server-neon` (sem tocar em `master` nem publicar o site). O run 294 do workflow "Deploy mobile-viewer to GitHub Pages" está em execução; acompanhamento na aba de Actions do navegador.
- Run 294 (commit `39ffe6d`): build passou; deploy falhou com "Branch \"codex/central-server-neon\" is not allowed to deploy to github-pages due to environment protection rules." Causa: regra do ambiente `github-pages`, que só aceita deploy de `master`. Não é erro de código.
- `master` sincronizado com `origin/master` (fast-forward) e fast-forward para `39ffe6d` (Fase 2, busca de notas em Cobranças e Fase 3). Typecheck e 395 testes passam. Push `e9e8509..39ffe6d`. Run 295 "Deploy mobile-viewer to GitHub Pages" concluído com sucesso (build 1m12s, deploy 8s).
- Backup do conteúdo local deste arquivo antes da sincronização ficou em `scratchpad/REGISTRO_AGENTES.backup.md` (pasta temporária da sessão).

### 2026-11-24 - Claude (coletor: CNPJ da Villa MG pela atualização automática)
- `collector/main.cjs`: `applyConfigMigrations()` acrescenta `44963370000523` em `emitterCnpjs` quando `sourceCode = GRAO_GRAO` (uma vez, sem remover nada). Testado com arquivos temporários. Commit `4bf4e5c` no branch `codex/central-server-neon` (enviado). Não está em `master`.
- Não feito: subir a versão (1.1.71 → 1.1.72), publicar o release `v1.1.72` e ajustar `handlers.ts` (Villa MG → `GRAO_GRAO`). Motivo: o release reinicia o coletor do Grão, que está em uso. Fazer com o PC ocioso.
- Engano meu: o commit foi feito no `master` local por engano. Foi levado ao branch e o `master` voltou para `origin/master` (39ffe6d). Nada foi enviado ao `master`.
- Coletor: checagem automática de atualização (`updateCheckSeconds`, padrão 1 hora) em `collector/main.cjs`. Commit `833abe1` no branch `codex/central-server-neon` (enviado). Não está em `master` nem publicado. Antes, a atualização só rodava pelo comando `UPDATE_NOW`.

### 2026-11-24 - Claude (coletor 1.1.72: release e publicação)
- Versão 1.1.72 em `package.json` (commit `dae725c`). `master` e branch em `dae725c`.
- Build do coletor (`npm run collector:build`) ok. Antes falhou com EPERM no `better-sqlite3`, porque o engine local segurava o `.node`; parei os servidores de preview para liberar.
- Release `v1.1.72` criado em `SistemaOperacoesCafe-releases` e publicado: `ColetorGraoBase-1.1.72-portable.exe` (HTTP 200) e `.sha256` (`5f882765…`).
- Não publiquei o instalador do desktop: o desktop não é mais usado.
- Pendente: confirmar no manifesto (`/v1/collector/update`) a versão 1.1.72 após o Railway implantar; depois ajustar `handlers.ts` (Villa MG → `GRAO_GRAO`), quando o coletor do Grão estiver em 1.1.72.
- Comando "Atualizar coletor" enviado ao coletor da Grão & Grão pelo monitor (14:49). Resultado do site: "concluido · Atualização baixada e reinício iniciado". Mas, até 14:52, o coletor continua reportando 1.1.71 com heartbeat normal. A troca não foi aplicada. Próximo passo: ver `coletor-atualizacao.log` na pasta do coletor no PC do Grão, e a pasta tem que ter `ColetorGraoBase-1.1.72-portable.exe`.
- `handlers.ts` (Villa MG → `GRAO_GRAO`) continua pendente até o coletor da Grão estar em 1.1.72.
- Segundo "Atualizar coletor" (14:53): o coletor reiniciou às 14:55:05 mas voltou com 1.1.71. Ou seja, o reinício sobe a versão antiga. Hipótese não confirmada: a tarefa agendada "Coletor GraoBase - Vigilancia" ou o watchdog inicia o executável antigo. Precisa do `coletor-atualizacao.log` e do caminho da tarefa agendada no PC do Grão. Não reenviar antes disso.
- Coletor: suporte a `xmlRoots` (pastas extras da Vulpe) em `collector/main.cjs`. Commit `0c73ead` no branch `codex/central-server-neon` (enviado). Não está em `master`, não tem release e a versão continua 1.1.72.
- Achado neste PC: a pasta da Villa MG (`C:\Vulpe\Vulpe\NFe\VILLA_COFFEE_MG`) tem notas só até 07/2026. As notas novas da Villa MG estão no PC do Grão. O exemplo `coletor-config.example.json` ganhou `xmlRoots` com um caminho provável (`C:\Vulpe\Vulpe\NFe\VILLA_COFFEE_MG`), ainda não confirmado no PC do Grão.
- Para isso funcionar no PC do Grão: a versão com `xmlRoots` precisa estar instalada lá. A atualização da 1.1.72 ainda não foi aplicada (ver entrada anterior), então isso depende de resolver aquela troca primeiro.
- Coletor 1.1.73: `xmlRoots` + migração do perfil GRAO_GRAO (CNPJ 44963370000523 e pasta `C:\Vulpe\Vulpe\NFe\VILLA_COFFEE_MG`). Commits `99233b8` (branch e `master`). Release `v1.1.73` publicado (`.exe` HTTP 200, sha `3426381e…`). Manifesto do servidor anuncia 1.1.73.
- Pendente: o coletor do Grão continua em 1.1.71 (reinício volta para a versão antiga, ver entradas anteriores). Não reenviar "Atualizar coletor" antes de ver `coletor-atualizacao.log` e a tarefa "Coletor GraoBase - Vigilancia" no PC do Grão.
- Pendente: `handlers.ts` (Villa MG → `GRAO_GRAO`), depois que o coletor do Grão estiver em 1.1.73.
- Diagnóstico pelo monitor (registros recentes do coletor da Grão, sem acesso ao PC): 18:13:52 UTC "Atualizacao validada; reiniciando o coletor" (1.1.71 → 1.1.72). 18:14:33 UTC subiu um processo que continua em 1.1.71. Hipótese: a vigilância interna ou a tarefa agendada "Coletor GraoBase - Vigilancia" reinicia o executável antigo antes do novo; a trava de instância única faz o 1.1.72 se fechar, e o script conta como iniciado. Não confirmado.
- Ação no PC do Grão (quando possível): fechar o `ColetorGraoBase`, abrir `ColetorGraoBase-1.1.73-portable.exe` na pasta do coletor e conferir 1.1.73 no monitor. Depois corrigir a tarefa agendada para não apontar para o executável antigo.
- Segunda e terceira tentativas remotas de "Atualizar coletor" (18:26 UTC, alvo 1.1.73): validada às 18:26:40; processo novo que subiu às 18:27:35 continuou em 1.1.71. Causa no código: o watchdog interno (`startRecoveryWatchdog`/`runRecoveryWatchdog`, `collector/main.cjs`) reabre o `--watchdog-target` (o executável antigo) 15 s depois que o processo pai fecha. O executável novo não deixou registro de inicialização. Não é seguro corrigir remotamente: a troca roda com o código 1.1.71.
- Próximo passo com o PC do Grão (uma vez): fechar o coletor, abrir `ColetorGraoBase-1.1.73-portable.exe`, e enviar `coletor-atualizacao.log` e `Get-Process ColetorGraoBase*`. Depois disso, corrigir o watchdog numa versão nova.
- Teste local: cores da organização "Empresa Teste" (banco `operacoes_local`) ajustadas pela tela Configurações → Identidade visual, para ficarem iguais às da Villa Coffee MG em produção: primária `#11100d`, secundária `#f5efe4`, destaque `#16b86a`. Medido depois: menu `rgb(17,16,13)`, fundo `#f5efe4`, destaque `#16b86a`. Nada foi alterado em produção.
- Importação de XML: cada nota pode ter o próprio cliente quando vários XMLs entram de uma vez (sem Vulpe). Mudanças em `OperationsPage.tsx` (validação por nota, flag `xmlQueueMissingPartner`, cliente por arquivo no envio), `XmlImportQueue.tsx` (prop nova) e `operationsFormatters.ts` (cliente exibido por nota, com o padrão como reserva). Testado no site local com duas notas: NF 107 → Cliente Teste 01, NF 10 → Cliente Teste 02 (confirmado em `xml_import_files.resolution_data_json`). Typecheck e 395 testes passaram.
- Junto: `package-lock.json` estava em 1.1.71 e o teste de release falhava; alinhado a 1.1.73.
- Não commitado. Ficou um rascunho de importação no banco de teste (NF 107 e NF 10, sem nota salva).
- `master` em `10b397b` (cliente por nota na importação de XML + lock 1.1.73). Push `99233b8..10b397b`. Run 45468655479 "Deploy mobile-viewer to GitHub Pages" concluído com sucesso (build 1m25s, deploy 12s).
- Coletor 1.1.74: versão em `package.json` e `package-lock.json` (commit `5b8669c` no branch `codex/central-server-neon`). Release `v1.1.74` publicado no repositório de releases (`.exe` HTTP 200, sha `ae1664ff…`). Ainda não está na `master`; o manifesto do servidor só anunciará 1.1.74 depois do merge. Pasta da Villa MG no perfil GRAO_GRAO: `C:\Vulpe\Vulpe\vila mg\VILLA_COFFEE_MG nfe`.
- Aplicativo de conferência de fechamento (pasta `fechamento\`, fora do git): `fechamento\app\servidor.cjs` (localhost:8787), lista de clientes em `fechamento\2026-11\clientes_cadastrados.csv` e passo a passo em `fechamento\README.txt`. Lê o CSV de notas do sistema (consulta no Neon, baixado pelo navegador do usuário). Testado com o pacote da Diamante e o cliente VINICIUS DIAMANTE (35 notas, todas lançadas no CSV de teste). Arquivos de teste removidos.
- Pendente: notas da Prime (terceiros) aparecem como XML na conversa da Diamante (ex.: NF 1047, 1142, 1155); as que aparecem só como PDF ainda precisam de conferência manual.
- Teste real do aplicativo de fechamento (25/11/2026): CSV de 958 notas de novembro exportado do Neon pelo Chrome do usuário (Downloads). Cliente VINICIUS DIAMANTE: 35 notas nas conversas, 35 lançadas, 0 não lançadas. Cópia do pacote da Diamante removida da pasta conversas após o teste.
- Aplicativo de conferência ligado ao banco: usuário `fechamento_leitura` (somente SELECT, criado no Neon pelo usuário; permissões dadas com GRANT SELECT no schema public). Configuração em `fechamento\app\.env` (ignorado pelo git; contém a senha, não compartilhar). O app consulta as notas do mês direto no banco. Teste: VINICIUS DIAMANTE, 35 notas, 35 lançadas. Próximos passos sugeridos: lista de clientes também pelo banco e tela no site, se a equipe quiser.
- Aplicativo de conferência: área de drop na página (localhost:8787). O zip arrastado é salvo em `fechamento\2026-11\conversas\` e o cliente é identificado pelo nome do arquivo (nome mais longo ganha). Testado com o pacote de 372 MB da Diamante (VINICIUS DIAMANTE identificado); arquivo de teste removido.
- Aplicativo de conferência: envio de vários zips de uma vez (arrastar ou Selecionar arquivos) agora mantém um botão **Analisar** por arquivo na lista (antes só o último aparecia). Função `enviarArquivos` em `fechamento\app\servidor.cjs` reescrita com DOM. Script da página validado e servidor reiniciado (HTTP 200). Zip que contém vários zips de clientes não é reconhecido pelo nome externo: extrair antes e enviar os internos.
- Aplicativo de conferência: zip cujo nome não traz o cliente agora pode ser vinculado a mão. A página mostra uma lista de clientes e o botão **Vincular** (POST `/vincular`). O vínculo fica em `fechamento\2026-11\vinculos.json` (nome do zip -> cliente). Zip vinculado usa só o vínculo e não filtra por grupo dentro do pacote. Validado: sintaxe, script da página e 404 para zip inexistente; fluxo completo no navegador não testado.
- Teste do vínculo manual (zip 'WhatsApp Chat - Vendas Diamante x VILLA COFFEE (J).zip', 14 MB): nome não identificou cliente; vinculado a DIAMANTE JEANS; análise: 21 notas, 20 lançadas, 1 não lançada (NF 2054, 10/11). Cópia de teste e vinculos.json de teste removidos após o teste.
- Regras de exclusão no aplicativo de conferência (`motivoDeExclusao` em `fechamento\app\servidor.cjs`): notas de remessa (natureza REMESSA ou CFOP 59xx/69xx), acréscimo de valor (natureza ou informações complementares com ACRÉSCIMO) e compra de produtor (natureza PRODUTOR ou emitente pessoa física) não entram no total, nos lançados nem nos não lançados. Aparecem na seção 'Notas que nao entram na planilha'. Motivo do usuário: essas notas não são lançadas no sistema; remessas servem para controle de café armazenado. Sintaxe e script validados, servidor reiniciado (HTTP 200). Regra de compra de produtor e de acréscimo ainda não testadas com notas reais.
- Regra de acréscimo de valor ajustada: passa a valer só quando um item (xProd) tem 'ACRESCIMO DE VALOR' ou 'COMPLEMENTO DE VALOR'. Acréscimo de peso e notas complementares continuam na planilha. Verificado nos XMLs da Diamante (J): só a NF 2054 tem item 'ACRESCIMO DE VALOR'; as demais são café em grãos. Servidor reiniciado (HTTP 200).
- Removido da pasta fechamento\2026-11\conversas o zip grande 'WhatsApp Unknown 2026-11-25 at 09.31.19.zip' (390 MB), a pedido do usuário. A cópia original continua em Downloads. A pasta conversas ficou vazia.
- Seletor de mês no aplicativo de conferência: o servidor foi reescrito para receber o mês (?mes=AAAA-MM) em todas as rotas. Cada mês usa a pasta fechamento\AAAA-MM (conversas, vinculos.json e clientes_cadastrados.csv; sem cadastro no mês, usa o de 2026-11 sem contagem). Análise e lançamento consultam o banco pelo AAMM do mês escolhido; sem banco, o CSV precisa ter notas desse mês. Validado: sintaxe, script, páginas de 2026-11 e 2026-12, análise respondendo com erro de 'nenhuma conversa' (pastas vazias). Teste completo com zips reais não feito.
- Teste no mês 2026-11 (zip Diamante J, vinculado a DIAMANTE JEANS): 20 notas, 20 lançadas, 0 não lançadas, 0 PDFs, 1 excluída (NF 2054, acréscimo de valor). Cópia de teste e vinculos.json removidos.
- Análise CORRETORA MG (2026-11): 12 notas, 12 lançadas (a não lançada foi lançada pelo usuário durante o teste), 0 não lançadas; 4 excluídas por remessa (NF 1934, 2009, 2078, 2100); 56 PDFs só em PDF (terceiros: Brasil Espresso, Massimo Zanetti, Café Curuca etc.), para conferir à mão.
- Aplicativo de conferência: título da seção de PDFs soltos trocado para 'so controle, nao entram na conta' (PDF solto não entra na conta; a nota que conta vem com XML). Página renderizada e validada, servidor reiniciado.
- Períodos por cliente no aplicativo de conferência (`PERIODOS` e `periodosDoCliente` em `fechamento\app\servidor.cjs`): UNI GRAO ES e VALANI semanal sábado a sexta; PAULO BAIA e ARAPONGA semanal segunda a domingo; UNI GRAO MG quinzenal (1 a 15 e 16 até o fim). Filtro por data de emissão, dentro do mês escolhido. Rota /periodos e seletor 'Fechamento deste cliente' na análise. Validado: sintaxe, página e datas (novembro/2026). Análise por período com notas reais não testada. Fonte da ligação cliente-nota: fiscal_documents.responsible_partner_id -> business_partners.id (confirmado por contagem).
- Conferência por cliente no aplicativo: cada nota da conversa é comparada com o cliente gravado no sistema (fiscal_documents.responsible_partner_id -> business_partners). Situações: lançada neste cliente, lançada em outro cliente (mostra qual), não lançada. Nova seção: notas do sistema deste cliente (mês/período) que não estão na conversa. Resultados nov/2026: ALCA 29 ok, 4 no sistema e fora da conversa (3 CONFIRMED em 25/11); CORRETORA MG 12 ok, 1 no sistema fora da conversa; EDSON 5 ok, 4 lançadas em DIAMANTE COFFEE (NF 2220, 2221, 2315, 2316); DIAMANTE COFFEE 82 ok, 1 lançada em EDSON (NF 2181), 5 fora da conversa (4 canceladas); VINICIUS DIAMANTE 35 ok. Pressuposto: o cliente certo é o responsável gravado no sistema.
- Conferência por primeiro envio: nota lançada em outro cliente (X) vira REPETIDA se X também tem a nota e enviou primeiro; se este grupo enviou primeiro, vira erro 'mas enviada primeiro neste grupo'. Função horariosNoGrupo + situacaoOutroCliente em fechamento\app\servidor.cjs. Resultado nov/2026: EDSON 4 repetidas (2220, 2221, 2315, 2316 enviadas primeiro pela Diamante Coffe); Diamante Coffe NF 2181 vira erro (lançada em EDSON, enviada primeiro na Diamante Coffe).
- Pendências do aplicativo: (1) lista de clientes lida do banco (business_partners com papel CLIENT e is_active, contagem de notas do mês via responsible_partner_id); sem banco usa o CSV. 85 clientes em nov/2026, igual ao cadastro anterior. (2) Filtro de período testado com EDSON (14-20/11: 2 notas de 4). Teste com zips reais dos clientes semanais e quinzenais ainda não feito (não há zips deles em conversas). Notas de borda: mantido corte pelo mês (sem resposta do usuário). Erro 500 intermitente após reinício ainda não explicado.
- UNI GRAO MG x ES no mesmo grupo: separação por UF de emissão (primeiros dígitos da chave: 31 = MG, 32 = ES), config UF_DO_CLIENTE + ufDoCliente em fechamento\app\servidor.cjs. Notas de outra UF não entram no cliente (nem como faltando). Vínculo de zip agora aceita mais de um cliente (vinculos.json: valor string ou lista). Pendente: enviar o zip do grupo compartilhado para teste (sintaxe validada e servidor reiniciado).
- Teste UNI GRÃO MG x ES (zip 'WhatsApp Chat - Vendas Unigrao.zip', 24 MB, vinculado a ambos): UNI GRÃO ES 18 notas, todas lançadas (bate com o banco); UNI GRÃO MG 1 nota (NF 2331, 24/11), lançada (bate com o banco); quinzenas: 1-15 = 0, 16-30 = 1. Nome do zip não identifica nenhum dos dois, então vinculado manualmente a ambos. Atenção: o nome no banco é 'UNI GRÃO MG' (com acento).
- Vincular em seleção múltipla na página (lista de clientes com Ctrl), o vínculo é gravado para cada cliente escolhido. Página validada e servidor reiniciado. Notas de borda: mantido corte pelo mês (decisão do usuário). Erro 500: registrado em erros.log; usuário não viu o erro.
- Cancelamento: nota com status CANCELED no sistema vira 'CANCELADA NO SISTEMA' (antes contava como lançada); evento de cancelamento (tpEvento 110111) dentro das conversas vira 'CANCELADA (evento na conversa)'. Canceladas ficam fora do lançado/não lançado e aparecem no resumo. Causa do erro 500 (log erros.log): timeout de conexão com o Neon (ETIMEDOUT); agora tenta até 3 vezes com espera de 3 s. Validado: ALCA e VALANI sem canceladas em novembro; CORRETORA MG 12 ok.
- Botão 'Copiar chave' ao lado do número da NF nas tabelas (principal, repetidas, excluídas e faltantes) no aplicativo de conferência. Usa navigator.clipboard com fallback. Página validada e servidor reiniciado.
- Visual do aplicativo de conferência ajustado ao estilo do site (paleta e fontes de src/renderer/styles/index.css: primária #263238, fundo #f7f6f2, destaque #3c7d54, Fraunces e Karla via Google Fonts). Cabeçalho escuro com seletor de mês, cartões e tabelas brancos com borda, botões verdes. Validado no navegador (localhost:8787). Ferramenta javascript do navegador do site não aprovada pelo sistema; usei o CSS do projeto.
- Visual moderno do aplicativo de conferência: cartões de indicadores (KPIs) no resumo da análise, busca de clientes (filtro local), pílulas de status, sombras suaves e fontes Inter/Fraunces/Karla. Página validada e servidor reiniciado. Análise do EDSON leva ~49 s (extração dos grupos para checar repetidas); a visualização do resultado no navegador não foi confirmada, só a página inicial.
- README do fechamento reescrito (passo a passo atual: banco direto, mês, vínculos, UF, períodos, resultados, cópia de chave). Cache de horários por cliente no servidor (EDSON 42 s -> 14 s na segunda consulta). Teste de vínculo com seleção múltipla feito pela API com o zip da Unigrão (MG 1 nota, ES 18 notas, iguais ao banco). Teste da tela (clique) não feito.
- Tabela de resultado com rolagem horizontal (#resultado overflow-x, min-width 880px) para não cortar a coluna de situação. Página validada, servidor reiniciado. Usuário confirmou: regra UNI GRÃO MG (emitida em MG, qualquer destinatário) está certa; Copiar chave e seleção múltipla funcionaram. Pendente do usuário: como trocar de mês (dropdown lista só pastas AAAA-MM existentes em fechamento).
- Criar mês pela página: botão '+1 mes' (cria o mês seguinte ao último existente) e campo AAAA-MM com 'Criar mes'. Rota POST /criar-mes. Validação de mês corrigida (01 a 12). Pasta de teste 2026-13 criada por engano e removida.
- Cópia de segurança criada em fechamento\backup\2026-11-25_1813 (servidor.cjs, erros.log, README.txt e vinculos.json de 2026-11). O .env NÃO foi copiado (senha do banco); fica só em fechamento\app\.env.
- Launcher renomeado para 'fechamento\Conferencia de Planilha.bat'; atalho 'Conferencia de Planilha' na área de trabalho com ícone fechamento\app\conferencia.ico (convertido de graonex: foto-perfil-graonex.png 512x512). Ícone GraoNex não tinha .exe/.ico; usado o logo PNG. ALERTA: 'Área de Trabalho\Grãonex\GRÃONEX.txt' contém senha de banco em texto puro; orientado o usuário a removê-lo e trocar a senha.
- Filtro por data no resultado (de/até + Aplicar), inclusive cruzando meses: mesesDoPeriodo, análise lê zips e banco dos meses do intervalo, corte por data de emissao. Teste VALANI 31/10-06/11: 4 notas (todas de novembro), 0 faltando; mes inteiro regressao: 18. Limitação: horariosNoGrupo (outro cliente) usa só o mês escolhido.
- Botão 'Ignorar grupo' no aplicativo de conferência: aparece na linha de zip não identificado pelo nome, ao lado de 'Vincular'. Grava `"__IGNORADO__"` no vinculos.json do mês (rota POST /ignorar, função `marcarIgnorado`, constante `IGNORADO` em fechamento\app\servidor.cjs). `conversasDoCliente` deixa o zip ignorado de fora mesmo que o nome tenha o cliente; `salvarVinculo` troca o marcador quando o zip é vinculado depois. Validado: sintaxe OK, servidor reiniciado (HTTP 200), página com o botão, rota rejeita zip inexistente (404), e marcação gravada num mês de teste (2099-01) que foi removido. README atualizado. Clique no botão no navegador não testado.
- Ajuste visual da lista de upload no aplicativo de conferência: a linha do zip não identificado virou uma caixa (`.pendente`) com a lista de clientes ocupando a largura, e 'Vincular' e 'Ignorar grupo' lado a lado (`.acoes`). Classes novas `.linha-zip`, `.dica` e `button.fantasma` no bloco de CSS. Antes, o select e os botões saíam com estilo inline e quebravam o layout. Validado: sintaxe OK, scripts da página validados com o parser do Node, servidor reiniciado. Visual não conferido no navegador pelo assistente; pendente de confirmação do usuário.
- Identificação de cliente pelo nome do zip passou a comparar palavras inteiras, em qualquer ordem (função `contemPalavras` / `palavrasDoNome` em fechamento\app\servidor.cjs). Motivo: 'VENDAS MAIS BRASIL BRUNO.zip' era atribuído a MAIS BRASIL, porque 'BRUNO MAIS BRASIL' não aparece como trecho contínuo. Agora o cliente com mais letras vence. A análise (`conversasDoCliente`, agora async) e o filtro de grupo em zip com várias conversas usam a mesma regra. Testes: upload de nomes reais num mês de teste (2099-01, removido): MAIS BRASIL BRUNO -> BRUNO MAIS BRASIL; ALCA, PAULO BAIA, UNI GRAO ES ok; 'Vendas Unigrao' continua sem cliente (vínculo manual). Análise nov/2026: BRUNO MAIS BRASIL 8 de 8 lançadas, 0 faltando (antes 0 notas, porque o grupo era descartado); ALCA 35 lançadas, 1 faltando; ABC 33 lançadas, 0 faltando (antes 29 + 4 não lançadas; mudança provável de lançamento no sistema, não confirmada).
- Pendente: não há botão para trocar o cliente de um zip já identificado pelo nome (só zips não identificados têm 'Vincular'). Sugerido ao usuário um botão 'Trocar cliente'.
- Botão 'Trocar cliente' no aplicativo de conferência: aparece ao lado de 'Analisar <cliente>' em todo zip já identificado. Abre a mesma lista de clientes (já com os atuais marcados), com 'Vincular', 'Ignorar grupo' e 'Cancelar'. Upload identificado e não identificado usam as mesmas funções (`mostrarIdentificado` / `mostrarEscolha`). Backend: POST /vincular agora recebe `clientes` (lista) e SUBSTITUI o vínculo (antes acrescentava); nova rota GET /clientes. Validado no navegador? Não; validado via API com mês temporário 2099-01 (troca para ABC, dois clientes com nomes exatos, cliente inválido -> 400), pasta de teste removida. Scripts da página validados com o parser do Node.
- Checkbox 'Conferido' na tabela de clientes do aplicativo de conferência: marcar pinta a linha de verde (classe `conferido`, borda verde à esquerda). Estado salvo em fechamento\AAAA-MM\conferidos.json (lista de nomes), rota POST /conferido {cliente, marcado}, funções `lerConferidos` / `marcarConferido`. Validado via API num mês temporário (2099-01, removido): marcar, desmarcar e pedido inválido (400); scripts da página validados. Visual no navegador não conferido pelo assistente.
- Compra de produtor rural em nome de pessoa física: nova regra em `motivoDeExclusao` (fechamento\app\servidor.cjs). Exclui a nota quando o destinatário é pessoa física (campo novo `destinatarioPf` em `lerNfe`) e há CFOP 1101/1102 ou retenção do FUNRURAL na informação complementar. Motivo: notas 1958, 2134 e 2328 da CAFEEIRA ARAUJO (CFOP 1102, natureza COMPRA PARA COMERCIALIZACAO, destinatário CPF, infCpl com FUNRURAL) apareciam como não lançadas. Resultado nov/2026: CAFEEIRA ARAUJO 6 lançadas, 0 não lançadas, 3 excluídas. ABC, ALCA e BRUNO MAIS BRASIL iguais ao anterior. Servidor reiniciado.
- Notas 'no sistema e não na conversa': coluna NF (número extraído da chave, posições 26 a 34, função `numeroDaChave`) e coluna 'Resolucao' com dois botões: 'Pedida por outro canal (ok)' e 'Lancada errada (corrigir no sistema)'. Um clique liga, outro desliga. Gravado em fechamento\AAAA-MM\resolucoes.json (por cliente normalizado e chave). Rota POST /resolucao, funções `lerResolucoes` / `marcarResolucao` / `resolucao`. Validado: NF 2309 aparece na análise da CAFEEIRA, marcação gravada e desfeita (arquivo ficou com {} para o cliente). Scripts da página validados. Visual não conferido no navegador pelo assistente.
- Notas marcadas como 'Pedida por outro canal (ok)' passam para a tabela principal de lançadas (situação 'LANCADA (pedida por outro canal)', grupo 'Pedida por outro canal (marcada)') e saem de 'no sistema e não na conversa'. Contam como lançadas no total. Em `analisar` (fechamento\app\servidor.cjs): `pedidasOutroCanal` e `faltandoRestante`. A página refaz a análise (com o filtro de datas, se ativo) ao marcar ou desmarcar. Validado na API com NF 2309 da CAFEEIRA: antes lançadas 6 / faltando 1; marcado 7 / 0; desmarcado 6 / 1. Marcação desfeita ao final.
- Lista 'Arquivos so em PDF' no resultado da análise recolhida em <details> (com a quantidade no título), em duas colunas, igual à seção de repetidas. Classe `details.pdfs` no CSS. Sintaxe e scripts validados, servidor reiniciado (HTTP 200). Visual não conferido no navegador.
- Notas canceladas saem da tabela principal de notas e vão para uma seção própria recolhida ('Notas canceladas, nao entram na conta (N)'). Servidor: `canceladasLista` no resultado de `analisar`; `notas` passa a ter só as não canceladas. Total e contagem de canceladas não mudaram. Página: função `linhasDeNotas` (usada nas duas tabelas). Validado com DUDU nov/2026: total 6, lançadas 3, canceladas 3 (tabela 3, seção canceladas 3). Scripts validados, servidor reiniciado. Visual não conferido no navegador.
- Indicador de carregamento na análise de cliente: `analisar` (novo wrapper) mostra um cartão com spinner ('Analisando X... Lendo as conversas e consultando o banco') na área do resultado, rola a página até ela e destaca a linha do cliente (classe `buscando`). `analisarCliente` é a análise anterior. Função `linhaDoCliente` acha a linha pelo nome do botão. Validado no navegador embutido: ao clicar em DUDU, o texto 'Analisando DUDU' aparece. Captura de imagem saiu em branco (não foi possível confirmar o spinner animado).
- Conferência por nota na lista principal de notas: coluna 'Conferida' com checkbox (linha verde quando marcada), contador 'Conferidas X de Y' acima da tabela e filtro 'Mostrar so as nao conferidas'. Canceladas não entram. Salvo em fechamento\AAAA-MM\conferencias.json (por cliente normalizado, lista de chaves). Rota POST /nota-conferida; funções `lerConferencias`, `marcarNotaConferida`, `notaConferida`, `atualizarProgresso`, `marcarNota`. Validado: API (marcar, ver na análise, desmarcar; arquivo voltou a {"DUDU": []}) e no navegador embutido (contador 'Conferidas 0 de 3' exibido). Clique no checkbox e filtro não testados no navegador.
- Marca 'verificada em X' entre clientes: notas de outro cliente (repetidas e lançadas em outro cliente) mostram quem já marcou a nota como conferida no mesmo mês (`conferidaEm`, calculado em `analisar` a partir de conferencias.json, excluindo o próprio cliente). Exibido em linha verde abaixo da situação (classe `verif-outro`). Validado: nota 2181 marcada no DIAMANTE COFFEE aparece como 'verificada em DIAMANTE COFFEE' na análise do EDSON; desmarcada ao final. Caixa do próprio cliente não é marcada automaticamente. Visual não conferido no navegador.
- 'Verificada em X' agora vale para todas as seções do resultado: notas lançadas (principal), canceladas, repetidas, no sistema e não na conversa, e não entram na planilha. `confOutros` / `conferidaEmOutro` movidos para antes da lista de faltantes (corrigido erro 'Cannot access before initialization' que dava HTTP 500 na análise). Validado: DUDU nota 906 e CAFEEIRA NF 1958 mostram 'ABC' após marcar em ABC; desfeito. Seção faltantes sem caso real no momento (vazia para CAFEEIRA); código igual ao das outras seções.
- Navegação na página de conferência sem rolar: a zona de envio e o botão 'Proximo cliente nao conferido' ficaram numa barra fixa no topo (classe `.fixo`, `position: sticky`). O botão analisa o próximo cliente da lista (depois do atual, com volta ao início) que ainda não está marcado como conferido (função `proximoNaoConferido`, variável `CLIENTE_ATUAL`). O resultado da análise ganhou a caixa 'Cliente conferido' logo abaixo do título, sincronizada com o checkbox da lista (função `marcarClienteAtual`; `marcarConferido` agora devolve a promise). `#resultado` tem `scroll-margin-top` para não ficar sob a barra. Validado: sintaxe OK, scripts da página OK, servidor reiniciado. No navegador: barra fixa visível, botão analisou GALILEU (primeiro não conferido), caixa do cabeçalho marcou e desmarcou a linha da lista (marcação de teste desfeita).
- Botão 'Proximo cliente nao conferido' deixou de analisar o cliente: agora rola a lista até a linha do próximo cliente não conferido (`scrollIntoView` centralizado) e destaca a linha em amarelo (classe `destaque-proximo`). Avança a cada clique a partir da última linha destacada (variável `ULTIMO_PROXIMO`). Motivo: o usuário quer ver o nome do cliente e subir a conversa dele. Validado: sintaxe OK, scripts da página OK, servidor reiniciado; no navegador o clique não disparou /analisar e a linha foi destacada (GL CAFE). A rolagem suave não avançou no navegador de teste; a rolagem direta centraliza a linha.
- Resoluções das notas 'no sistema e não na conversa' (Pedida por outro canal / Lançada errada) não salvam mais a cada clique. Clique só marca na tela (objeto `PENDENTES`, função `marcarResolucaoBotao`, botões mantêm o estado pendente em `botoesResolucao`). Botão 'Salvar resolucoes' na barra fixa do topo (`.barra-resol`, `#salvar-resol`, `#pend-resol`) grava todas as pendências em sequência via POST /resolucao (`salvarResolucoes`) e refaz a análise com `analisar(cliente, periodo, true)`, que preserva a posição da rolagem (novo parâmetro `semRolar`). Motivo: a página voltava ao topo a cada clique. Validado: sintaxe OK, scripts da página OK, servidor reiniciado; teste da lógica dos botões com bloco temporário (marcar, trocar, desmarcar, sem POST ao servidor, contador certo) e pendências limpas. Não testado com análise real: a análise do IF (zip de 333 MB) demorou demais no navegador de teste e não terminou. Pendente: confirmar no seu uso o salvamento de ponta a ponta.
- Tabela 'No sistema para este cliente e nao esta nas conversas': colunas de emitente e destinatário e chave trocada só pelo botão 'Copiar chave'. Os nomes vêm do `fiscal_snapshot_json` do sistema (issuer.legalName / recipient.legalName), lidos em JS com try/catch (`lerChavesDoBanco`, campos `emitente`/`destinatario` em `faltandoNaConversa`). Consulta feita só com SELECT. Validado: sintaxe OK, scripts da página OK, servidor reiniciado; API ALCA mostra NF 855 com emitente VILLA COFFEE e destinatário FRANCA CAFE; página mostra as colunas certas.
- Tabela de notas lançadas/canceladas ordenada pelo número da NF (crescente) em vez da hora de chegada no grupo (`linhasDeNotas` em fechamento\app\servidor.cjs). A hora continua na coluna 'Enviada primeiro em'. Validado: sintaxe OK, scripts OK, servidor reiniciado; UNI GRAO ES mostra 86 ... 974 em ordem crescente. Demais tabelas (faltando, excluídas, repetidas) continuam na ordem original.
- Aviso de lançamento novo no sistema durante a conferência. Servidor: `assinaturasDoMes` (resumo por cliente das chaves e status do mês, md5), campo `assinatura` no retorno de `analisar`, rota GET /novidades (só lê chaves, via `lerChavesDoBanco`). Página: a cada 60 s `verificarSistema` compara com `ASSINATURA_VISTA` (guardada em cada análise). Aviso vermelho com botão 'Atualizar analise' se o cliente aberto mudou; amarelo com os nomes dos outros clientes que mudaram. Elemento `#aviso-sistema` na barra fixa. Validado: sintaxe OK, scripts OK, servidor reiniciado; /novidades retorna ABC 37 notas; no navegador, ABC analisado e mudança simulada mostra o aviso vermelho com botão, e volta ao normal. Custo: uma consulta ao banco por minuto com a página aberta.
- Nota marcada como 'pedida por outro canal' (tabela principal) mostrava emitente e destinatário '-'. `pedidasOutroCanal` agora usa os nomes do sistema (`f.emitente` / `f.destinatario`). Validado via API: CAFEEIRA ARAUJO NF 2309 -> VILLA COFFEE / FRANKLIN COFFEE. Servidor reiniciado, scripts OK.
- Zip 'WhatsApp Chat - Vendas Correio.zip' estava vinculado a DANIEL (vinculos.json do mês 2026-11), então as notas do grupo Correio apareciam na análise do DANIEL. Trocado para CORREIOS pela rota POST /vincular (mesma do botão 'Trocar cliente'; nome validado na lista). Validado: DANIEL 8 notas, todas do grupo VENDAS DANIEL GRÃO E GRÃO; CORREIOS 10 notas, 10 lançadas, grupo Vendas Correio.
- Enxugamento das conversas de 2026-11: zips reduzidos a _chat.txt, XML e zips aninhados (PDFs e mídias saem). Lista dos PDFs tirados em `_anexos_removidos.txt` dentro de cada zip; `analisar` (fechamento\app\servidor.cjs) trata essa lista como os PDFs da conversa (constante `ANEXOS_REMOVIDOS`). Script em fechamento\app\compacta_conversas.ps1. Verificação: captura antes/depois de todos os 85 clientes (fechamento\backup\2026-11-30\baseline.json e pos.json, comparador em $TEMP\compara.cjs): 81 iguais; a lista só-PDF (188 itens) idêntica em todos; 3 clientes com diferença só na seção "no sistema e não na conversa", por lançamentos no banco entre as capturas (assinatura mudou); PEDRO com zip novo (Vendas Pedro) adicionado depois. Originais apagados (2.781 MB). Conversas: 2.8 GB -> 116 MB. Pendente: enxugar automaticamente no upload (ainda não feito); zip VINICIUS DIAMANTE corrompido, não lido.
- Aviso 'Tambem mudou no sistema' lista clientes que não mudaram. Não reproduzido: em página nova, DANIEL analisado mostra a mesma assinatura do servidor (8:d7ebb103c362) e nenhum aviso; assinaturas dos clientes listados batem com a captura de referência de hoje (sem lançamentos depois). Reforço: a comparação agora ignora clientes sem assinatura válida guardada (`clientesMudados`, `analisarCliente`). Servidor reiniciado, scripts OK. Pendente: confirmar com Ctrl+F5 na aba do usuário.
- Aviso de lançamento novo dava falso alarme (YURI SP/YURI MG, sem mudança no banco). Causa provável: a consulta /novidades falha com 500 (timeout do Neon) e a tela mantinha uma leitura antiga, comparada com análises novas. Correção: cada leitura guarda quando foi pedida (`ASSINATURAS_EM`) e cada análise guarda quando foi mostrada (`ASSINATURA_EM`); só compara leitura pedida depois da análise. Validado no navegador: leitura antiga não gera aviso; após análise, sem aviso. Servidor reiniciado, scripts OK.
- Aviso agora cobre clientes ainda não analisados na página: `ASSINATURAS_ABERTURA` (cópia da primeira leitura, ao abrir a página) e `clientesMudadosSemAnalise`. Mostra 'Lancamento novo desde que a pagina abriu (ainda nao analisados): X'. Motivo: NOSSAS VENDAS ganhou nota e não apareceu aviso porque só clientes analisados eram acompanhados. Validado no navegador com mudança simulada (aviso aparece e some). Servidor reiniciado, scripts OK. Limite: quem lança nota antes de abrir a página não gera aviso (a página já abriu com o dado novo).
- Retirar nota da planilha: resoluções 'recusada' e 'estornada' (validação em `resolucao`, `MOTIVOS_SAIDA` e `recusada()` em `analisar`). Notas marcadas saem de `proprias`/`notas` e vão para `excluidas` com o motivo. Botões na coluna 'Retirar da planilha' (`botoesSaida`) e na seção 'não entram na planilha'. Motivo: NF 1193 do CORRETORA MG foi estornada e substituída por outra nota (não é cancelamento). Validado via API (marcar, ver fora da planilha e desfazer em CORRETORA MG 1193; total 24 -> 23 -> 24). Servidor reiniciado, scripts OK. Clique no botão não testado no navegador.
- Checkbox 'Planilha enviada' por cliente: coluna na tabela de clientes (classe `chk-env`), arquivo fechamento\AAAA-MM\enviadas.json (`lerEnviadas` / `marcarEnviada`), rota POST /enviada (`enviada`), linha azul clara (`tr.enviada`), e caixa `chk-env-atual` no cabeçalho da análise (`marcarEnvAtual`). Validado: sintaxe OK, scripts OK, servidor reiniciado; teste da API no mês de teste 2099-01 (marcar, aparece no HTML marcado, desmarcar), pasta de teste removida. Clique no navegador não testado.
- Cor da 'Planilha enviada' na tabela de clientes: azul médio (#d6e6f7, hover #c6dcf3, borda lateral #2f6fa8), mais forte que a versão inicial. Verde continua para 'conferido'. Validado no navegador com a classe aplicada só na página (sem gravar). Servidor reiniciado, scripts OK.
- Planilha enviada agora pinta a linha de azul mesmo quando o cliente também está conferido (antes o verde cobria o azul). Regra em `tr.enviada` com !important. Validado no navegador (ABC, que está conferido e com planilha enviada, fica azul). Servidor reiniciado, scripts OK.
- Nota de estorno (XML com natureza contendo 'ESTORNO') sai da planilha com motivo 'nota de estorno' (regra em `motivoDeExclusao`, logo após remessa). Em novembro não há XML de estorno nas conversas (a única achada, NF 688 do CORRETORA MG, é de julho). A NF 1193 do CORRETORA MG só existe no sistema; para ela, usar o botão 'Estornada e substituida'. Validado: sintaxe OK, scripts OK, servidor reiniciado; CORRETORA MG continua com 23 notas na planilha.
- Tabela de clientes (`pagina`) filtra quem tem notas cadastradas no mês (`notasNoSistema > 0`). Lista completa continua em /clientes (vincular/trocar). Validado: 57 linhas em 2026-11, nenhuma com 'sem notas'. Servidor reiniciado, scripts OK.
- Lista recolhida 'Clientes que nao fizeram notas esse mes (N)' abaixo da tabela de clientes (`blocoSemNotas` em `pagina`, `<details class="sem-notas">`). Validado: 57 na tabela + 28 na lista = 85. Servidor reiniciado, scripts OK.
- Períodos que cruzam meses: (1) `horariosNoGrupo` recebe `meses` do periodo e le as conversas de cada mes (antes só o mes da página); (2) conferência e resolução de nota valem em todos os meses (`lerConferenciasTodas`, `lerResolucoesTodas`, `mesesExistentes`; gravação tira de todos os meses e grava no mes da página). Conferido e Planilha enviada do cliente seguem por mês. Correção: o seletor de períodos JÁ listava semanas que cruzam o mês; a resposta anterior estava errada. Validado: regressão mensal igual em ALCA, DUDU, CAFEEIRA ARAUJO, GALILEU; BRUNO com 3 notas novas lançadas no banco (não regressão); análise de ALCA 20/11–04/12 roda (10 notas). Servidor reiniciado, scripts OK. Não testado: marcação de nota no navegador.
- Visual de 'Conferido' e 'Planilha enviada' fora de sincronia depois de voltar do almoço: a cor da linha vinha do HTML, mas o checkbox podia ser restaurado pelo navegador com estado antigo (ex.: CAFEEIRA ARAUJO com linha azul e checkboxes desmarcados). Correção: `autocomplete="off"` nos dois checkboxes (`pagina` em fechamento\app\servidor.cjs) e função `sincronizarLinhas` (roda em DOMContentLoaded e pageshow) que põe a cor de cada linha de acordo com o checkbox. Causa exata não reproduzida: os arquivos conferidos.json/enviadas.json e uma renderização nova batiam. Validado: sintaxe OK, scripts da página OK, servidor reiniciado; no navegador de prévia, 57 linhas e 0 divergências entre cor e checkbox. Pendente: confirmar no uso real com Ctrl+F5.
- Confirmado pelo usuário: as marcações de Conferido (84) e Planilha enviada (41) do mês 2026-11 estavam corretas. Nenhuma alteração nos arquivos conferidos.json / enviadas.json.
