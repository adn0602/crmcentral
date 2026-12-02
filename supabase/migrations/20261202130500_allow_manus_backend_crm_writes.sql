-- O CRM usa a sessão Manus no backend, não auth.users do Supabase.
-- Mantemos o vínculo user_id para clientes Supabase futuros, mas permitimos
-- que o backend autenticado Manus grave no workspace atual sem um auth user.
ALTER TABLE public.clientes ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.negocios ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.atividades ALTER COLUMN user_id DROP NOT NULL;
