ALTER TABLE public.empreendimentos
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS linktree_url text,
  ADD COLUMN IF NOT EXISTS descricao text,
  ADD COLUMN IF NOT EXISTS imagens_urls text,
  ADD COLUMN IF NOT EXISTS video_url text;

ALTER TABLE public.tipologias
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.imoveis
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.parceiros
  ALTER COLUMN user_id DROP NOT NULL;
