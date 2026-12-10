-- Documentos da nota enviados pelo coletor para a Consulta de NF-e: PDF da
-- NF-e e dos eventos dela, MDF-e (XML, PDF e eventos). O arquivo fica no
-- volume do servidor (storage_path); aqui so os dados para achar e ligar.
-- Nao entram na fila de importacao (collector_inbox_files).
CREATE TABLE IF NOT EXISTS collector_documents (
  id uuid PRIMARY KEY,
  source_code text NOT NULL,
  source_label text NOT NULL,
  machine_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('NFE_PDF','NFE_EVENT_PDF','MDFE_XML','MDFE_PDF','MDFE_EVENT_XML','MDFE_EVENT_PDF')),
  access_key text NOT NULL CHECK (access_key ~ '^[0-9]{44}$'),
  event_type text,
  document_number text,
  issued_at timestamptz,
  original_file_name text NOT NULL,
  file_hash text NOT NULL UNIQUE CHECK (file_hash ~ '^[a-f0-9]{64}$'),
  file_size integer NOT NULL CHECK (file_size > 0),
  storage_path text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_collector_documents_key ON collector_documents(access_key);

-- NF-e levadas em cada MDF-e (do XML do MDF-e).
CREATE TABLE IF NOT EXISTS collector_mdfe_nfe (
  mdfe_access_key text NOT NULL,
  nfe_access_key text NOT NULL,
  PRIMARY KEY (mdfe_access_key, nfe_access_key)
);
CREATE INDEX IF NOT EXISTS idx_collector_mdfe_nfe_nfe ON collector_mdfe_nfe(nfe_access_key);
