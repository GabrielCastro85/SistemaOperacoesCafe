-- Cartas de desagio emitidas por outras empresas para nos: o PDF recebido e o
-- PDF depois de assinado com o certificado A1 da nossa empresa ficam aqui.
CREATE TABLE IF NOT EXISTS commercial_discount_received_letters (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL,
  legal_entity_id text NOT NULL,
  counterparty_name text NOT NULL CHECK (length(btrim(counterparty_name)) > 0),
  counterparty_cnpj text,
  reference text,
  letter_date date NOT NULL,
  amount_cents bigint CHECK (amount_cents IS NULL OR amount_cents >= 0),
  notes text,
  status text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'SIGNED')),
  original_file_name text NOT NULL,
  original_pdf bytea NOT NULL CHECK (octet_length(original_pdf) BETWEEN 1 AND 10485760),
  original_sha256 text NOT NULL CHECK (original_sha256 ~ '^[0-9a-f]{64}$'),
  previous_signatures integer NOT NULL DEFAULT 0,
  signed_pdf bytea,
  signed_sha256 text CHECK (signed_sha256 IS NULL OR signed_sha256 ~ '^[0-9a-f]{64}$'),
  signed_at timestamptz,
  signed_by_user_id uuid REFERENCES app_users(id),
  certificate_subject text,
  created_by_user_id uuid NOT NULL REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'SIGNED') = (signed_pdf IS NOT NULL)),
  CHECK ((signed_pdf IS NULL) = (signed_at IS NULL))
);

CREATE INDEX IF NOT EXISTS commercial_discount_received_letters_scope_idx
  ON commercial_discount_received_letters (organization_id, legal_entity_id, letter_date DESC);
