-- CRM ADNELETRO — descrição do serviço realizado na ordem
-- Aplicar no SQL Editor do Supabase do CRM Central, uma vez, após aprovação do Alexandre.
-- RLS já está ligado em adn_ordens; nenhuma política pública é criada aqui.

alter table public.adn_ordens add column if not exists servico_realizado text;
