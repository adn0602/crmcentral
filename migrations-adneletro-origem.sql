-- CRM Adneletro — origem do lead (GetNinjas, WhatsApp etc.)
-- Aplicar no SQL Editor do Supabase do CRM Central, uma vez, após aprovação do Alexandre.
-- RLS já está ligado em adn_clientes; nenhuma política pública é criada aqui.

alter table public.adn_clientes add column if not exists origem varchar(60);
