-- A numeração e a reserva de valores ficam no banco central, onde as
-- transações do site podem serializar emissões das mesmas notas.
CREATE TABLE commercial_discount_letters (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL,
  issuer_legal_entity_id text NOT NULL,
  sequence_number bigint CHECK (sequence_number > 0),
  issue_date date,
  issue_place text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'AWAITING_SIGNATURE', 'PARTIALLY_SIGNED', 'FORMALIZED', 'CANCELED')),
  application_status text NOT NULL DEFAULT 'PENDING'
    CHECK (application_status IN ('PENDING', 'PARTIALLY_APPLIED', 'APPLIED', 'REFUNDED', 'TO_BE_AGREED')),
  bilateral boolean NOT NULL,
  document_snapshot jsonb NOT NULL CHECK (jsonb_typeof(document_snapshot) = 'object'),
  total_cents bigint NOT NULL CHECK (total_cents > 0),
  created_by_user_id uuid NOT NULL REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancellation_reason text,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, issuer_legal_entity_id, sequence_number),
  CHECK ((sequence_number IS NULL) = (issue_date IS NULL)),
  CHECK (status IN ('DRAFT', 'CANCELED') OR sequence_number IS NOT NULL),
  CHECK (status <> 'DRAFT' OR sequence_number IS NULL),
  CHECK ((status = 'CANCELED') = (cancellation_reason IS NOT NULL)),
  CHECK (cancellation_reason IS NULL OR length(btrim(cancellation_reason)) > 0)
);

CREATE INDEX commercial_discount_letters_scope_idx
  ON commercial_discount_letters (organization_id, issuer_legal_entity_id, issue_date DESC);

CREATE TABLE commercial_discount_letter_notes (
  organization_id text NOT NULL,
  letter_id uuid NOT NULL,
  fiscal_document_id text NOT NULL,
  covered_milli_sacks bigint NOT NULL CHECK (covered_milli_sacks > 0),
  discount_cents bigint NOT NULL CHECK (discount_cents >= 0),
  fiscal_snapshot jsonb NOT NULL CHECK (jsonb_typeof(fiscal_snapshot) = 'object'),
  PRIMARY KEY (organization_id, letter_id, fiscal_document_id),
  FOREIGN KEY (organization_id, letter_id) REFERENCES commercial_discount_letters(organization_id, id)
);

CREATE INDEX commercial_discount_letter_notes_lookup_idx
  ON commercial_discount_letter_notes (organization_id, fiscal_document_id);

CREATE TABLE commercial_discount_letter_confirmations (
  organization_id text NOT NULL,
  letter_id uuid NOT NULL,
  confirmation_id text NOT NULL,
  reference_snapshot text NOT NULL,
  PRIMARY KEY (organization_id, letter_id, confirmation_id),
  FOREIGN KEY (organization_id, letter_id) REFERENCES commercial_discount_letters(organization_id, id)
);

CREATE INDEX commercial_discount_letter_confirmations_lookup_idx
  ON commercial_discount_letter_confirmations (organization_id, confirmation_id);

CREATE TABLE commercial_discount_letter_pdfs (
  organization_id text NOT NULL,
  letter_id uuid NOT NULL,
  revision smallint NOT NULL CHECK (revision BETWEEN 0 AND 2),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  pdf bytea NOT NULL CHECK (octet_length(pdf) > 0),
  signed_role text CHECK (signed_role IN ('GRANTOR', 'BENEFICIARY')),
  signer_snapshot jsonb,
  signed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, letter_id, revision),
  UNIQUE (organization_id, letter_id, signed_role),
  FOREIGN KEY (organization_id, letter_id) REFERENCES commercial_discount_letters(organization_id, id),
  CHECK ((revision <> 0) = (signed_role IS NOT NULL)),
  CHECK ((revision <> 0) = (signer_snapshot IS NOT NULL)),
  CHECK ((revision <> 0) = (signed_at IS NOT NULL))
);

CREATE TABLE commercial_discount_letter_attachments (
  organization_id text NOT NULL,
  letter_id uuid NOT NULL,
  id uuid NOT NULL,
  file_name text NOT NULL,
  content_type text NOT NULL,
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, letter_id, id),
  FOREIGN KEY (organization_id, letter_id) REFERENCES commercial_discount_letters(organization_id, id)
);

CREATE TABLE commercial_discount_letter_history (
  organization_id text NOT NULL,
  letter_id uuid NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY,
  event text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id uuid NOT NULL REFERENCES app_users(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, letter_id, id),
  FOREIGN KEY (organization_id, letter_id) REFERENCES commercial_discount_letters(organization_id, id)
);

-- Consultas da carta sobre a copia central: itens por nota, notas por empresa e
-- partes por fechamento. Sem estes indices cada busca percorria a tabela toda.
CREATE INDEX IF NOT EXISTS idx_central_records_item_document
  ON central_records ((row_data->>'fiscal_document_id'))
  WHERE table_name = 'fiscal_document_items' AND deleted = false;

CREATE INDEX IF NOT EXISTS idx_central_records_fiscal_scope
  ON central_records ((row_data->>'organization_id'), (row_data->>'own_legal_entity_id'))
  WHERE table_name = 'fiscal_documents' AND deleted = false;

CREATE INDEX IF NOT EXISTS idx_central_records_deal_party_confirmation
  ON central_records ((row_data->>'deal_confirmation_id'))
  WHERE table_name = 'deal_confirmation_parties' AND deleted = false;
