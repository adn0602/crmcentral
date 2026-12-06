# CRM Central — Entregas

## Núcleo persistente do CRM — concluído nesta versão
- Dashboard, Contatos, Pipeline e Atividades carregam dados reais do Supabase.
- O CRM usa as tabelas ativas `clientes`, `negocios` e `atividades`, sem recriar as tabelas demonstrativas removidas pelo modelo imobiliário.
- Contatos podem ser criados com normalização e deduplicação básica por e-mail ou telefone.
- Negócios podem ser criados no pipeline e vinculados a um contato por UUID.
- Atividades podem ser registradas, listadas e concluídas/reabertas com estado persistente.
- Busca de contatos por nome, e-mail ou telefone consulta o banco.
- Indicadores de contatos, negócios, atividades e valor do pipeline são derivados do Supabase.
- O vínculo `user_id` das três tabelas CRM foi tornado opcional por migração versionada, pois a autenticação atual é Manus e o projeto não possui usuários em `auth.users`.

## Contatos e empresas — parcial
- Busca e listagem persistentes estão ativas.
- Criação persistente está ativa.
- Edição concluída (2026-12-05): formulário pré-preenchido a partir da lista e da ficha do contato, ligado à mutation updateContact; fechar o modal sem salvar agora limpa o estado de edição (closeFormModal); updateContact bloqueia e-mail/telefone já usados por outro contato, com a mesma normalização da criação.
- Filtros avançados, segmentação, paginação e responsável ainda estão pendentes.

## Funil de oportunidades — parcial
- Kanban por etapa, contagens e total real do pipeline estão ativos; a esteira inclui Visita agendada, Venda concluída e Desistência de compra.
- Criação persistente de negócio está ativa.
- Novo negócio gera automaticamente uma atividade vinculada ao contato e ao negócio.
- Mudança de etapa por arrastar/soltar concluída (2026-12-05): cartões arrastáveis com HTML5 nativo, sem dependência nova; coluna com estado visual de destino (drag-over); soltar em outra etapa chama a mutation updateLead existente, com status "perdido" para Desistência de compra e "aberto" nas demais; o clique continua abrindo a edição e Enter continua editando (o arrastar não abre o modal).
- Temperatura concluída (2026-12-05): campo Quente/Morno/Frio no formulário do negócio, persistido em public.negocios.temperatura (migração supabase/migrations/20261205215500_add_temperatura_negocios.sql, a aplicar no Supabase antes do deploy) e exibido como selo no cartão do Kanban.
- Probabilidade, responsáveis e histórico de transições ainda estão pendentes.

## Atividades — parcial
- Histórico real, registro de atividade e conclusão/reabertura persistentes estão ativos.
- Data prevista concluída (2026-12-06): o formulário de atividade tem tipo fixo (Visita, Ligação, Reunião, Follow-up, Proposta, E-mail) e campo de data e hora prevista, persistido em public.atividades.data_prevista na criação e na edição (limpar o campo apaga a data); as listas de atividades mostram a data prevista com o rótulo "Prevista para" quando é futura. É a base para a regra "toda atividade com data vira evento na Agenda" — a sincronização com o Google Agenda é feita por fora, pela Ginga, e não dentro do app.
- Tela de Atividades concluída (2026-12-06): "Atividades" no menu lateral, com duas colunas (Pendentes e Concluídas) usando os componentes ActivityBoardColumn, botão "Nova atividade" no topo da tela, busca por contato/tipo/nota e contador de pendentes no menu; a ficha do contato também ganhou o botão "Nova atividade", já pré-selecionando aquele contato. Clicar num cartão edita a atividade; o check marca como concluída.
- Filtros de agenda e notificações ainda estão pendentes.

## Fontes de dados e importação — parcial
- Notion e Google Sheets continuam somente como preparação visual.
- Importação manual CSV/XLSX está ativa no frontend com upload local, mapeamento sugerido, prévia, deduplicação por e-mail/telefone, revisão explícita e aprovação persistente.
- As tabelas de auditoria `crm_imports` e `crm_import_rows` registram o arquivo, o payload, decisões e contatos criados/associados.
- A sincronização das fontes deverá ser somente leitura e nunca alterar ou apagar as origens.

## Portfólio imobiliário — parcial
- Cadastro persistente de empreendimentos/imóveis com endereço, incorporadora, data de entrega, tipologias, valor inicial, descrição comercial, linktree, links de imagens e vídeo.
- A categoria Imóveis está disponível no CRM e usa as tabelas imobiliárias existentes do Supabase.
- Otimização visual concluída (2026-12-06), sem mudança no banco: cartão do imóvel no estilo de anúncio de portal, com foto no topo (primeira URL de imagens, com contador de fotos e bloco "Sem foto" quando não há imagem), preço "A partir de" em destaque, endereço, entrega e tipologias como dados rápidos; ficha detalhada ao clicar no cartão, com galeria de fotos (miniaturas clicáveis), preço, endereço, Descrição, Tipologias, Mais informações e seção "Links importantes" bem visível (Linktree, Vídeo, Ver no mapa e cada link de imagem); botão Compartilhar na ficha copia um texto pronto para WhatsApp (nome, preço, endereço, entrega, tipologias, descrição e link); campo do formulário renomeado para "Links importantes (Linktree / anúncio / tabela)", sem campo novo no banco. Área, quartos, vagas, estoque e estágio não existem nos campos atuais e não são exibidos.
- Editor de links de imagem concluído (2026-12-06), sem mudança no banco: o formulário de imóvel agora tem uma linha por link de imagem, com input próprio e botão de lixeira (Trash2) no final de cada linha, e botão "Adicionar link de imagem"; ao salvar, os links não vazios são juntados com ", " no campo imagesUrls existente. O editor aceita o formato antigo separado por vírgula e o formato JSON de array vindo do Notion (caso do Q Studios, com 17 UUIDs) e marca como "link inválido" tudo que não começa com http:// ou https://, para o usuário excluir uma a uma sem apagar nada sozinho. Cartão e ficha só exibem como imagem/link o que começa com http(s); entradas que não são URL não tentam carregar. A ficha detalhada tem rolagem vertical (max-height + overflow-y: auto).
- Campo "Foto de capa" concluído (2026-12-06), sem mudança no banco: a capa é o primeiro link http/https da lista imagesUrls existente. O formulário de imóvel ganhou o campo "Foto de capa" logo acima do editor de links, com prévia da imagem; ao abrir o Editar ele mostra a capa atual, ao colar um link ele substitui a capa sem duplicar (ou vira o primeiro da lista se não houver capa) e ao apagar o campo a capa é removida da lista, mantendo os demais links. Excluir a capa pela lixeira do editor limpa o campo; adicionar um link no editor só muda a capa se for o primeiro link válido da lista.
- Upload binário direto de imagens/vídeos ainda está pendente; nesta versão são aceitos links públicos de mídia.

## Segurança e produção — pendente
- As consultas e mutations CRM ainda precisam ser restritas à sessão autenticada Manus e a um escopo de workspace.
- É necessário substituir o fallback silencioso de banco por estado explícito de indisponibilidade.
- Validar o endpoint online após o redeploy e manter GitHub/Vercel sincronizados.

## Rotas e runtime
- Servir `GET /manus-routes.json` com as rotas declaradas.
- Manter a aplicação pronta para o comando de desenvolvimento declarado no Webdev.
