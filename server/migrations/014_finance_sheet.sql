-- Planilha Financeiro: o servidor so' LE a planilha do financeiro no Google
-- Sheets (somente consulta, para o dono). Nada aqui alimenta cobrancas,
-- conta-corrente ou qualquer outro numero do sistema. Tabelas proprias.

-- Estado da leitura de cada planilha: ultima verificacao, erro e versao vista.
CREATE TABLE finance_sheet_state (
  source_id text PRIMARY KEY,
  organization_id text NOT NULL,
  last_checked_at timestamptz,
  last_check_ok boolean,
  last_error text,
  last_success_at timestamptz,
  file_version text,
  file_modified_at timestamptz
);

-- Cada leitura completa (so' quando a planilha mudou ou foi pedida a mao).
CREATE TABLE finance_sheet_sync_runs (
  id bigserial PRIMARY KEY,
  source_id text NOT NULL,
  organization_id text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  trigger text NOT NULL CHECK (trigger IN ('SCHEDULE', 'MANUAL', 'STARTUP')),
  status text NOT NULL CHECK (status IN ('RUNNING', 'PUBLISHED', 'REJECTED', 'FAILED')),
  file_version text,
  file_modified_at timestamptz,
  -- aba (gid) -> hash do conteudo lido; o conteudo fica em finance_sheet_snapshots
  manifest jsonb,
  -- saldos de cada cliente, contas e pendencias nesse momento (para saldo inicial/final de periodo)
  balances jsonb,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  event_count integer NOT NULL DEFAULT 0,
  is_baseline boolean NOT NULL DEFAULT false,
  error text
);

CREATE INDEX finance_sheet_sync_runs_source_idx ON finance_sheet_sync_runs (source_id, started_at DESC);

-- Copia bruta de cada aba, guardada uma vez por conteudo (aba sem mudanca nao
-- ocupa espaco de novo). Permite auditar e reprocessar uma leitura antiga.
CREATE TABLE finance_sheet_snapshots (
  source_id text NOT NULL,
  sheet_gid bigint NOT NULL,
  sha256 text NOT NULL,
  first_run_id bigint NOT NULL REFERENCES finance_sheet_sync_runs(id),
  captured_at timestamptz NOT NULL DEFAULT now(),
  content_gzip bytea NOT NULL,
  PRIMARY KEY (source_id, sheet_gid, sha256)
);

-- A versao valida que as telas mostram. So' muda quando uma leitura passa nas
-- validacoes; uma falha nunca apaga nem zera o que esta aqui.
CREATE TABLE finance_sheet_published (
  source_id text PRIMARY KEY,
  organization_id text NOT NULL,
  run_id bigint NOT NULL REFERENCES finance_sheet_sync_runs(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  file_modified_at timestamptz,
  model jsonb NOT NULL
);

-- O que mudou entre duas leituras: lancamento novo, removido ou alterado,
-- saldo bancario informado, valor aguardando lista. E' daqui que sai o
-- resumo do dia/periodo (a planilha quase nao tem datas).
CREATE TABLE finance_sheet_events (
  id bigserial PRIMARY KEY,
  source_id text NOT NULL,
  organization_id text NOT NULL,
  run_id bigint NOT NULL REFERENCES finance_sheet_sync_runs(id),
  observed_at timestamptz NOT NULL,
  previous_observed_at timestamptz,
  kind text NOT NULL,
  category text NOT NULL,
  sheet_gid bigint,
  sheet_title text,
  row_number integer,
  account_key text,
  account_name text,
  amount_cents bigint,
  previous_amount_cents bigint,
  description text,
  details jsonb
);

CREATE INDEX finance_sheet_events_source_time_idx ON finance_sheet_events (source_id, observed_at);
CREATE INDEX finance_sheet_events_account_idx ON finance_sheet_events (source_id, account_key, observed_at);
