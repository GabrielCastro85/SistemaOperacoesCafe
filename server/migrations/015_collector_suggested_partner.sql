-- Cliente/fornecedor sugerido para a nota da fila do coletor. Hoje so o bot de
-- notas do WhatsApp (sourceCode WHATSAPP) manda: e o nome que o Gabriel escolheu
-- no app de conferencia. O Importar do site usa para ja deixar a nota com esse
-- cliente na revisao; quem lanca continua conferindo e pode trocar.
ALTER TABLE collector_inbox_files ADD COLUMN IF NOT EXISTS suggested_partner_name text;
