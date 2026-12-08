-- Adaptação do script do Gemini (08/12/2026): sem tabelas novas.
-- Aproveita só as duas ideias que faltavam no CRM atual:
-- frente_negocio separa Imobiliário de Assistência Técnica (Adneletro);
-- link_material_drive guarda a pasta do Drive de cada empreendimento.
-- Aplicar no Supabase antes de publicar o deploy que usa as colunas.
-- Nada é apagado: as colunas novas nascem com valor padrão e os 180 leads
-- atuais ficam como 'Imobiliário'.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS frente_negocio text NOT NULL DEFAULT 'Imobiliário';
ALTER TABLE public.negocios ADD COLUMN IF NOT EXISTS frente_negocio text NOT NULL DEFAULT 'Imobiliário';
ALTER TABLE public.empreendimentos ADD COLUMN IF NOT EXISTS link_material_drive text;
