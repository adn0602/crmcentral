-- Adiciona a coluna de temperatura ao pipeline (negocios).
-- O tRPC já aceitava temperature em createLead/updateLead, mas o valor era
-- descartado e a leitura retornava sempre NULL. Aplicar esta migração no
-- Supabase antes de publicar o deploy que usa a coluna.
ALTER TABLE public.negocios ADD COLUMN IF NOT EXISTS temperatura text;
