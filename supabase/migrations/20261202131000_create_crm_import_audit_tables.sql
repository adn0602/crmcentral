CREATE TABLE IF NOT EXISTS public.crm_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_kind text NOT NULL DEFAULT 'file',
  source_name text NOT NULL,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','approved','completed','failed')),
  rows_read integer NOT NULL DEFAULT 0,
  rows_imported integer NOT NULL DEFAULT 0,
  rows_review integer NOT NULL DEFAULT 0,
  mapping_json jsonb,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crm_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id uuid NOT NULL REFERENCES public.crm_imports(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  payload jsonb NOT NULL,
  normalized_email text,
  normalized_phone text,
  dedupe_status text NOT NULL DEFAULT 'clear' CHECK (dedupe_status IN ('clear','review','merged')),
  decision text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approve','reject')),
  created_contact_id uuid REFERENCES public.clientes(id),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (import_id, row_number)
);

CREATE INDEX IF NOT EXISTS crm_import_rows_import_idx ON public.crm_import_rows(import_id);
ALTER TABLE public.crm_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_import_rows ENABLE ROW LEVEL SECURITY;
