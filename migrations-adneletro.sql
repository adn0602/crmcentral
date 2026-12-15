-- CRM Adneletro Soluções — migration manual (NÃO aplicada; aguardando aprovação do Alexandre)
-- Aplicar no SQL Editor do Supabase do CRM Central, uma vez, após aprovação.
-- RLS ligado e nenhuma política pública: acesso só pela API do servidor (mesmo padrão do CRM).

create extension if not exists pgcrypto;

create table if not exists public.adn_clientes (
  id uuid primary key default gen_random_uuid(),
  nome varchar(180) not null,
  telefone varchar(40),
  endereco text,
  bairro varchar(160),
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.adn_ordens (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.adn_clientes(id) on delete restrict,
  aparelho varchar(60) not null check (aparelho in ('geladeira frost free','side by side','freezer','lava e seca','lavadora','outro')),
  marca_modelo varchar(180),
  defeito_relatado text,
  diagnostico text,
  orcamento_valor numeric(12,2),
  orcamento_aprovado boolean not null default false,
  status varchar(40) not null default 'orcamento'
    check (status in ('orcamento','aguardando_aprovacao','aguardando_peca','em_conserto','pronto','entregue','cancelado')),
  garantia_meses integer check (garantia_meses is null or garantia_meses >= 0),
  data_entrega date,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists adn_ordens_cliente_idx on public.adn_ordens (cliente_id);
create index if not exists adn_ordens_status_idx on public.adn_ordens (status);

alter table public.adn_clientes enable row level security;
alter table public.adn_ordens enable row level security;
-- Sem políticas públicas de propósito: anon/authenticated não leem nem escrevem direto.
