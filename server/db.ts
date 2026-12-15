import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

const pgOptions = {
  prepare: false,
  // Serverless (Vercel): cada instância fria abre clientes próprios; sem limite,
  // o pool padrão do postgres.js (10 conexões/cliente) esgota o pooler do
  // Supabase e as queries passam a pendurar. 1 conexão por cliente, timeouts
  // curtos e reciclagem rápida mantêm o pooler livre.
  max: 1,
  idle_timeout: 20,
  connect_timeout: 10,
  max_lifetime: 60 * 5,
  // Pooler do Supabase (porta 6543) exige SSL; sem isso a conexão pendura
  // até o timeout da função no Vercel em vez de falhar com erro claro.
  ssl: "require",
  // Falha rápido com erro (QUERY_TIMEOUT/QUEUE_TIMEOUT) em vez de pendurar:
  // nenhuma query normal do CRM passa de poucos segundos.
  query_timeout: 30,
  queue_timeout: 15,
} as const;

let _db: ReturnType<typeof drizzle> | null = null;
let _sql: ReturnType<typeof postgres> | null = null;

// A conexão é criada sob demanda para manter o build local sem banco obrigatório.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const client = postgres(process.env.DATABASE_URL, pgOptions);
      _db = drizzle(client);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

function getSql() {
  if (!_sql && process.env.DATABASE_URL) {
    _sql = postgres(process.env.DATABASE_URL, pgOptions);
  }
  if (!_sql) throw new Error("Database is not available");
  return _sql;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  updateSet.updatedAt = new Date();

  try {
    await db.insert(users).values(values).onConflictDoUpdate({ target: users.openId, set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  origin: string | null;
  profile: string | null;
  region: string | null;
  neighborhood: string | null;
  notes: string | null;
  businessFront: string | null;
  dedupeStatus: "clear" | "review" | "merged";
  createdAt: Date;
  updatedAt: Date;
};

type LeadRow = {
  id: string;
  contactId: string;
  stage: string;
  status: string;
  temperature: string | null;
  objective: string | null;
  estimatedValue: string | null;
  nextAction: string | null;
  businessFront: string | null;
  enteredAt: Date;
  lastInteractionAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type ActivityRow = {
  id: string;
  contactId: string | null;
  leadId: string | null;
  type: string;
  result: "completed" | null;
  notes: string | null;
  nextAction: string | null;
  occurredAt: Date;
  nextActionAt: Date | null;
  createdAt: Date;
};

type PropertyRow = {
  id: string;
  name: string;
  developer: string | null;
  region: string | null;
  neighborhood: string | null;
  address: string | null;
  deliveryDate: string | null;
  startingPrice: string | null;
  typology: string | null;
  linktreeUrl: string | null;
  linkMaterialDrive: string | null;
  description: string | null;
  imagesUrls: string | null;
  videoUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type ImportMapping = {
  name: string;
  email?: string;
  phone?: string;
  profile?: string;
  region?: string;
  neighborhood?: string;
  notes?: string;
};

type ImportInputRow = Record<string, string>;

type ImportPreviewRow = {
  rowNumber: number;
  name: string;
  email: string | null;
  phone: string | null;
  profile: string | null;
  region: string | null;
  neighborhood: string | null;
  notes: string | null;
  dedupeStatus: "clear" | "review";
  errorMessage: string | null;
};

const contactColumns = () => `
  id::text AS id,
  nome AS "name",
  email,
  telefone AS phone,
  telefone_normalizado AS "normalizedPhone",
  origem AS origin,
  perfil AS profile,
  regiao_interesse AS region,
  bairros_interesse AS neighborhood,
  observacoes AS notes,
  frente_negocio AS "businessFront",
  'clear'::text AS "dedupeStatus",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const leadColumns = () => `
  id::text AS id,
  cliente_id::text AS "contactId",
  etapa AS stage,
  status,
  temperatura AS temperature,
  observacoes AS objective,
  valor::text AS "estimatedValue",
  proxima_acao AS "nextAction",
  frente_negocio AS "businessFront",
  created_at AS "enteredAt",
  updated_at AS "lastInteractionAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const activityColumns = () => `
  id::text AS id,
  cliente_id::text AS "contactId",
  negocio_id::text AS "leadId",
  tipo AS type,
  CASE WHEN concluida THEN 'completed' ELSE NULL END AS result,
  descricao AS notes,
  NULL::text AS "nextAction",
  created_at AS "occurredAt",
  data_prevista AS "nextActionAt",
  created_at AS "createdAt"
`;

const propertyColumns = () => `
  e.id::text AS id,
  e.nome AS name,
  p.nome AS developer,
  e.regiao AS region,
  e.bairro AS neighborhood,
  e.endereco AS address,
  e.entrega_prevista AS "deliveryDate",
  e.preco_a_partir::text AS "startingPrice",
  COALESCE((SELECT string_agg(t.nome, ', ' ORDER BY t.nome) FROM public.tipologias t WHERE t.empreendimento_id = e.id), '') AS typology,
  e.linktree_url AS "linktreeUrl",
  e.link_material_drive AS "linkMaterialDrive",
  e.descricao AS description,
  e.imagens_urls AS "imagesUrls",
  e.video_url AS "videoUrl",
  e.created_at AS "createdAt",
  e.updated_at AS "updatedAt"
`;

export async function listCrmContacts() {
  return searchCrmContacts();
}

export async function searchCrmContacts(search?: string): Promise<ContactRow[]> {
  const sql = getSql();
  const term = search?.trim();
  const rows = term
    ? await sql.unsafe(`SELECT ${contactColumns()} FROM public.clientes WHERE nome ILIKE $1 OR email ILIKE $1 OR telefone ILIKE $1 ORDER BY updated_at DESC LIMIT 500`, [`%${term}%`])
    : await sql.unsafe(`SELECT ${contactColumns()} FROM public.clientes ORDER BY updated_at DESC LIMIT 500`);
  return rows as unknown as ContactRow[];
}

export async function listCrmLeads(): Promise<LeadRow[]> {
  const sql = getSql();
  const rows = await sql.unsafe(`SELECT ${leadColumns()} FROM public.negocios ORDER BY updated_at DESC LIMIT 500`);
  return rows as unknown as LeadRow[];
}

export async function listCrmActivities(): Promise<ActivityRow[]> {
  const sql = getSql();
  const rows = await sql.unsafe(`SELECT ${activityColumns()} FROM public.atividades ORDER BY COALESCE(data_prevista, created_at) DESC LIMIT 500`);
  return rows as unknown as ActivityRow[];
}

export async function listCrmSources() {
  // O schema ativo registra a origem diretamente nos registros imobiliários.
  // A tabela antiga crm_sources foi removida pela migração do modelo imobiliário.
  return [] as Array<{ id: string; name: string; kind: string }>;
}

export async function listCrmProperties(): Promise<PropertyRow[]> {
  const sql = getSql();
  const rows = await sql.unsafe(`SELECT ${propertyColumns()} FROM public.empreendimentos e LEFT JOIN public.parceiros p ON p.id = e.parceiro_id ORDER BY e.updated_at DESC LIMIT 500`);
  return rows as unknown as PropertyRow[];
}

export async function createCrmProperty(input: { name: string; developer?: string; region?: string; neighborhood?: string; address?: string; deliveryDate?: string; startingPrice?: string; typology?: string; linktreeUrl?: string; linkMaterialDrive?: string; description?: string; imagesUrls?: string; videoUrl?: string }) {
  const sql = getSql();
  let developerId: string | null = null;
  if (input.developer?.trim()) {
    const developer = await sql`INSERT INTO public.parceiros (nome, tipo) VALUES (${input.developer.trim()}, 'incorporadora') RETURNING id::text AS id`;
    developerId = String(developer[0].id);
  }
  const created = await sql`
    INSERT INTO public.empreendimentos (nome, parceiro_id, regiao, bairro, endereco, entrega_prevista, preco_a_partir, linktree_url, link_material_drive, descricao, imagens_urls, video_url)
    VALUES (${input.name.trim()}, ${developerId}, ${input.region?.trim() || null}, ${input.neighborhood?.trim() || null}, ${input.address?.trim() || null}, ${input.deliveryDate || null}, ${input.startingPrice || null}, ${input.linktreeUrl?.trim() || null}, ${input.linkMaterialDrive?.trim() || null}, ${input.description?.trim() || null}, ${input.imagesUrls?.trim() || null}, ${input.videoUrl?.trim() || null})
    RETURNING id::text AS id
  `;
  if (input.typology?.trim()) await sql`INSERT INTO public.tipologias (empreendimento_id, nome, observacoes) VALUES (${created[0].id}, ${input.typology.trim()}, NULL)`;
  const rows = await sql`SELECT ${sql.unsafe(propertyColumns())} FROM public.empreendimentos e LEFT JOIN public.parceiros p ON p.id = e.parceiro_id WHERE e.id = ${created[0].id} LIMIT 1`;
  return rows[0] as PropertyRow;
}

export async function updateCrmProperty(id: string, input: { name?: string; developer?: string; region?: string; neighborhood?: string; address?: string; deliveryDate?: string; startingPrice?: string; typology?: string; linktreeUrl?: string; linkMaterialDrive?: string; description?: string; imagesUrls?: string; videoUrl?: string }) {
  const sql = getSql();
  return sql.begin(async transaction => {
    let developerId: string | null | undefined;
    if (input.developer !== undefined) {
      if (input.developer.trim()) {
        const developer = await transaction`INSERT INTO public.parceiros (nome, tipo) VALUES (${input.developer.trim()}, 'incorporadora') RETURNING id::text AS id`;
        developerId = String(developer[0].id);
      } else developerId = null;
    }
    const updated = await transaction`
      UPDATE public.empreendimentos SET
        nome = COALESCE(${input.name?.trim() || null}, nome),
        parceiro_id = CASE WHEN ${developerId !== undefined} THEN ${developerId ?? null} ELSE parceiro_id END,
        regiao = CASE WHEN ${input.region !== undefined} THEN ${input.region?.trim() || null} ELSE regiao END,
        bairro = CASE WHEN ${input.neighborhood !== undefined} THEN ${input.neighborhood?.trim() || null} ELSE bairro END,
        endereco = CASE WHEN ${input.address !== undefined} THEN ${input.address?.trim() || null} ELSE endereco END,
        entrega_prevista = CASE WHEN ${input.deliveryDate !== undefined} THEN ${input.deliveryDate || null} ELSE entrega_prevista END,
        preco_a_partir = CASE WHEN ${input.startingPrice !== undefined} THEN ${input.startingPrice || null} ELSE preco_a_partir END,
        linktree_url = CASE WHEN ${input.linktreeUrl !== undefined} THEN ${input.linktreeUrl?.trim() || null} ELSE linktree_url END,
        link_material_drive = CASE WHEN ${input.linkMaterialDrive !== undefined} THEN ${input.linkMaterialDrive?.trim() || null} ELSE link_material_drive END,
        descricao = CASE WHEN ${input.description !== undefined} THEN ${input.description?.trim() || null} ELSE descricao END,
        imagens_urls = CASE WHEN ${input.imagesUrls !== undefined} THEN ${input.imagesUrls?.trim() || null} ELSE imagens_urls END,
        video_url = CASE WHEN ${input.videoUrl !== undefined} THEN ${input.videoUrl?.trim() || null} ELSE video_url END,
        updated_at = now()
      WHERE id = ${id}
      RETURNING id::text AS id
    `;
    if (!updated[0]) return undefined;
    if (input.typology !== undefined) {
      await transaction`DELETE FROM public.tipologias WHERE empreendimento_id = ${id}`;
      if (input.typology.trim()) await transaction`INSERT INTO public.tipologias (empreendimento_id, nome, observacoes) VALUES (${id}, ${input.typology.trim()}, NULL)`;
    }
    const rows = await transaction`SELECT ${transaction.unsafe(propertyColumns())} FROM public.empreendimentos e LEFT JOIN public.parceiros p ON p.id = e.parceiro_id WHERE e.id = ${id} LIMIT 1`;
    return rows[0] as PropertyRow | undefined;
  });
}

export async function getCrmCounts() {
  const sql = getSql();
  // Query única com subselects: Promise.all sobre max:1 via pooler de
  // transações pendura até QUERY_TIMEOUT; uma query só responde em <1s.
  const rows = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM public.clientes) AS contacts,
      (SELECT COUNT(*)::int FROM public.negocios) AS leads,
      (SELECT COUNT(*)::int FROM public.atividades) AS activities
  `;
  return {
    contacts: Number(rows[0]?.contacts ?? 0),
    leads: Number(rows[0]?.leads ?? 0),
    activities: Number(rows[0]?.activities ?? 0),
    sources: 0,
  };
}

const normalizeEmail = (value?: string | null) => value?.trim().toLowerCase() || null;
const normalizePhone = (value?: string | null) => value?.replace(/\D/g, "") || null;
// Só os dois valores válidos entram no banco; qualquer outro vira Imobiliário.
const normalizeBusinessFront = (value?: string | null) => value === "Assistência Técnica" ? "Assistência Técnica" : "Imobiliário";

async function ensureContactJourney(sql: ReturnType<typeof postgres>, contactId: string, contactName: string) {
  const existingLead = await sql`
    SELECT id::text AS id FROM public.negocios
    WHERE cliente_id = ${contactId}
    ORDER BY created_at ASC
    LIMIT 1
  `;
  const leadId = existingLead[0]?.id ?? (await sql`
    INSERT INTO public.negocios (cliente_id, etapa, status, observacoes)
    VALUES (${contactId}, 'Novo lead', 'aberto', ${`Contato criado: ${contactName}`})
    RETURNING id::text AS id
  `)[0]?.id;
  if (!leadId) throw new Error("Não foi possível criar o vínculo do contato com o pipeline");

  const existingActivity = await sql`
    SELECT id FROM public.atividades
    WHERE cliente_id = ${contactId}
      AND tipo = 'Contato criado'
    LIMIT 1
  `;
  if (!existingActivity[0]) {
    await sql`
      INSERT INTO public.atividades (cliente_id, negocio_id, tipo, descricao)
      VALUES (${contactId}, ${leadId}, 'Contato criado', ${`Contato ${contactName} cadastrado e pronto para acompanhamento.`})
    `;
  }
  return { leadId: String(leadId) };
}

export async function createCrmContact(input: { name: string; email?: string; phone?: string; profile?: string; region?: string; neighborhood?: string; notes?: string; businessFront?: string }) {
  const sql = getSql();
  const email = normalizeEmail(input.email);
  const phone = normalizePhone(input.phone);
  const duplicate = email || phone
    ? await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE (${email ? sql`LOWER(email) = ${email}` : sql`FALSE`}) OR (${phone ? sql`telefone_normalizado = ${phone}` : sql`FALSE`}) LIMIT 1`
    : [];
  if (duplicate[0]) {
    const journey = await ensureContactJourney(sql, String(duplicate[0].id), String(duplicate[0].name));
    return { ...(duplicate[0] as ContactRow), ...journey, duplicate: true };
  }

  const result = await sql`
    INSERT INTO public.clientes (nome, email, telefone, telefone_normalizado, perfil, regiao_interesse, bairros_interesse, observacoes, frente_negocio)
    VALUES (${input.name.trim()}, ${email}, ${input.phone?.trim() || null}, ${phone}, ${input.profile?.trim() || null}, ${input.region?.trim() || null}, ${input.neighborhood?.trim() || null}, ${input.notes?.trim() || null}, ${normalizeBusinessFront(input.businessFront)})
    RETURNING id::text AS id
  `;
  const created = await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE id = ${result[0].id} LIMIT 1`;
  const journey = await ensureContactJourney(sql, String(result[0].id), input.name.trim());
  return { ...(created[0] as ContactRow), ...journey, duplicate: false };
}

export async function updateCrmContact(id: string, input: Partial<{ name: string; email: string; phone: string; profile: string; region: string; neighborhood: string; notes: string; businessFront: string }>) {
  const sql = getSql();
  const hasEmail = input.email !== undefined;
  const hasPhone = input.phone !== undefined;
  const email = hasEmail ? normalizeEmail(input.email) : null;
  const phone = hasPhone ? normalizePhone(input.phone) : null;
  // Mesma regra de deduplicação da criação: e-mail ou telefone já usados por
  // outro contato bloqueiam a atualização, em vez de sobrescrever em silêncio.
  if (email || phone) {
    const duplicate = await sql`SELECT id::text AS id FROM public.clientes WHERE id <> ${id} AND ((${email ? sql`LOWER(email) = ${email}` : sql`FALSE`}) OR (${phone ? sql`telefone_normalizado = ${phone}` : sql`FALSE`})) LIMIT 1`;
    if (duplicate[0]) throw new Error("Já existe outro contato com esse e-mail ou telefone");
  }
  const result = await sql`
    UPDATE public.clientes SET
      nome = COALESCE(${input.name?.trim() || null}, nome),
      email = CASE WHEN ${hasEmail} THEN ${email} ELSE email END,
      telefone = CASE WHEN ${hasPhone} THEN ${input.phone?.trim() || null} ELSE telefone END,
      telefone_normalizado = CASE WHEN ${hasPhone} THEN ${phone} ELSE telefone_normalizado END,
      perfil = CASE WHEN ${input.profile !== undefined} THEN ${input.profile?.trim() || null} ELSE perfil END,
      regiao_interesse = CASE WHEN ${input.region !== undefined} THEN ${input.region?.trim() || null} ELSE regiao_interesse END,
      bairros_interesse = CASE WHEN ${input.neighborhood !== undefined} THEN ${input.neighborhood?.trim() || null} ELSE bairros_interesse END,
      observacoes = CASE WHEN ${input.notes !== undefined} THEN ${input.notes?.trim() || null} ELSE observacoes END,
      frente_negocio = CASE WHEN ${input.businessFront !== undefined} THEN ${normalizeBusinessFront(input.businessFront)} ELSE frente_negocio END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id
  `;
  if (!result[0]) return undefined;
  const updated = await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE id = ${id} LIMIT 1`;
  return updated[0] as ContactRow | undefined;
}

export async function deleteCrmContact(id: string) {
  const sql = getSql();
  return sql.begin(async transaction => {
    const contact = await transaction`SELECT id::text AS id FROM public.clientes WHERE id = ${id} LIMIT 1`;
    if (!contact[0]) return { deleted: false };

    // As atividades apontam para o negócio; removê-las antes evita referências órfãs.
    await transaction`DELETE FROM public.atividades WHERE cliente_id = ${id} OR negocio_id IN (SELECT id FROM public.negocios WHERE cliente_id = ${id})`;
    await transaction`DELETE FROM public.negocios WHERE cliente_id = ${id}`;
    // Importações podem manter apenas o vínculo histórico com o contato.
    await transaction`UPDATE public.crm_import_rows SET created_contact_id = NULL WHERE created_contact_id = ${id}`;
    await transaction`DELETE FROM public.clientes WHERE id = ${id}`;
    return { deleted: true };
  });
}

export async function createCrmLead(input: { contactId: string; stage?: string; status?: string; temperature?: string; objective?: string; estimatedValue?: string; nextAction?: string; businessFront?: string }) {
  const sql = getSql();
  const existing = await sql`SELECT id::text AS id FROM public.negocios WHERE cliente_id = ${input.contactId} ORDER BY updated_at DESC LIMIT 1`;
  if (existing[0]) {
    await sql`
      UPDATE public.negocios SET
        etapa = COALESCE(${input.stage || null}, etapa),
        status = COALESCE(${input.status || null}, status),
        temperatura = CASE WHEN ${input.temperature !== undefined} THEN ${input.temperature || null} ELSE temperatura END,
        observacoes = CASE WHEN ${input.objective !== undefined} THEN ${input.objective || null} ELSE observacoes END,
        valor = CASE WHEN ${input.estimatedValue !== undefined} THEN ${input.estimatedValue || null} ELSE valor END,
        proxima_acao = CASE WHEN ${input.nextAction !== undefined} THEN ${input.nextAction || null} ELSE proxima_acao END,
        frente_negocio = CASE WHEN ${input.businessFront !== undefined} THEN ${normalizeBusinessFront(input.businessFront)} ELSE frente_negocio END,
        updated_at = now()
      WHERE id = ${existing[0].id}
    `;
    const updated = await sql`SELECT ${sql.unsafe(leadColumns())} FROM public.negocios WHERE id = ${existing[0].id} LIMIT 1`;
    return updated[0] as LeadRow;
  }
  const result = await sql`
    INSERT INTO public.negocios (cliente_id, etapa, status, temperatura, valor, proxima_acao, observacoes, frente_negocio)
    VALUES (${input.contactId}, ${input.stage || "Novo lead"}, ${input.status || "aberto"}, ${input.temperature || null}, ${input.estimatedValue || null}, ${input.nextAction || null}, ${input.objective || null}, ${normalizeBusinessFront(input.businessFront)})
    RETURNING id::text AS id
  `;
  const created = await sql`SELECT ${sql.unsafe(leadColumns())} FROM public.negocios WHERE id = ${result[0].id} LIMIT 1`;
  await sql`
    INSERT INTO public.atividades (cliente_id, negocio_id, tipo, descricao)
    VALUES (${input.contactId}, ${result[0].id}, 'Novo negócio', ${`Lead criado no pipeline: ${input.objective?.trim() || "acompanhar atendimento"}`})
  `;
  return created[0] as LeadRow;
}

export async function updateCrmLead(id: string, input: Partial<{ stage: string; status: string; temperature: string; objective: string; estimatedValue: string; nextAction: string; businessFront: string }>) {
  const sql = getSql();
  const result = await sql`
    UPDATE public.negocios SET
      etapa = COALESCE(${input.stage || null}, etapa),
      status = COALESCE(${input.status || null}, status),
      temperatura = CASE WHEN ${input.temperature !== undefined} THEN ${input.temperature || null} ELSE temperatura END,
      observacoes = CASE WHEN ${input.objective !== undefined} THEN ${input.objective || null} ELSE observacoes END,
      valor = CASE WHEN ${input.estimatedValue !== undefined} THEN ${input.estimatedValue || null} ELSE valor END,
      proxima_acao = CASE WHEN ${input.nextAction !== undefined} THEN ${input.nextAction || null} ELSE proxima_acao END,
      frente_negocio = CASE WHEN ${input.businessFront !== undefined} THEN ${normalizeBusinessFront(input.businessFront)} ELSE frente_negocio END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id
  `;
  if (!result[0]) return undefined;
  const updated = await sql`SELECT ${sql.unsafe(leadColumns())} FROM public.negocios WHERE id = ${id} LIMIT 1`;
  return updated[0] as LeadRow | undefined;
}

export async function createCrmActivity(input: { contactId?: string; leadId?: string; type: string; notes?: string; nextAction?: string; stage?: string; occurredAt?: Date; nextActionAt?: Date | null }) {
  const sql = getSql();
  const description = [input.notes?.trim(), input.nextAction?.trim() ? `Próxima ação: ${input.nextAction.trim()}` : ""].filter(Boolean).join("\n") || null;
  const linkedLeadId = input.leadId || (input.contactId ? (await ensureContactJourney(sql, input.contactId, "contato")).leadId : null);
  const result = await sql`
    INSERT INTO public.atividades (cliente_id, negocio_id, tipo, descricao, data_prevista)
    VALUES (${input.contactId || null}, ${linkedLeadId || null}, ${input.type.trim()}, ${description}, ${input.nextActionAt || null})
    RETURNING id::text AS id
  `;
  if (input.stage && linkedLeadId) {
    await sql`UPDATE public.negocios SET etapa = ${input.stage}, status = ${input.stage === "Desistência de compra" ? "perdido" : "aberto"}, updated_at = now() WHERE id = ${linkedLeadId}`;
  }
  const created = await sql`SELECT ${sql.unsafe(activityColumns())} FROM public.atividades WHERE id = ${result[0].id} LIMIT 1`;
  return created[0] as ActivityRow;
}

export async function updateCrmActivity(id: string, input: { type?: string; notes?: string; nextAction?: string; nextActionAt?: Date | null; stage?: string; leadId?: string }) {
  const sql = getSql();
  const current = await sql`SELECT id::text AS id, cliente_id::text AS "contactId", negocio_id::text AS "leadId", descricao FROM public.atividades WHERE id = ${id} LIMIT 1`;
  if (!current[0]) return undefined;
  const leadId = input.leadId || current[0].leadId;
  const description = [input.notes?.trim(), input.nextAction?.trim() ? `Próxima ação: ${input.nextAction.trim()}` : ""].filter(Boolean).join("\n") || null;
  await sql`
    UPDATE public.atividades SET
      tipo = COALESCE(${input.type?.trim() || null}, tipo),
      descricao = CASE WHEN ${input.notes !== undefined || input.nextAction !== undefined} THEN ${description} ELSE descricao END,
      data_prevista = CASE WHEN ${input.nextActionAt !== undefined} THEN ${input.nextActionAt || null} ELSE data_prevista END,
      negocio_id = COALESCE(${leadId || null}, negocio_id),
      updated_at = now()
    WHERE id = ${id}
  `;
  if (input.stage && leadId) {
    await sql`UPDATE public.negocios SET etapa = ${input.stage}, status = ${input.stage === "Desistência de compra" ? "perdido" : "aberto"}, updated_at = now() WHERE id = ${leadId}`;
  }
  const updated = await sql`SELECT ${sql.unsafe(activityColumns())} FROM public.atividades WHERE id = ${id} LIMIT 1`;
  return updated[0] as ActivityRow | undefined;
}

export async function setCrmActivityCompleted(id: string, completed: boolean) {
  const sql = getSql();
  const result = await sql`
    UPDATE public.atividades SET concluida = ${completed}, concluida_em = ${completed ? new Date() : null}, updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id
  `;
  if (!result[0]) return undefined;
  const updated = await sql`SELECT ${sql.unsafe(activityColumns())} FROM public.atividades WHERE id = ${id} LIMIT 1`;
  return updated[0] as ActivityRow | undefined;
}

export async function previewCrmImport(input: { sourceName: string; mapping: ImportMapping; rows: ImportInputRow[] }) {
  if (input.rows.length === 0) throw new Error("O arquivo não contém linhas para importar");
  if (input.rows.length > 2000) throw new Error("A importação manual aceita no máximo 2.000 linhas por arquivo");
  const sql = getSql();
  const createdImport = await sql`
    INSERT INTO public.crm_imports (source_kind, source_name, status, rows_read, mapping_json)
    VALUES ('file', ${input.sourceName}, 'preview', ${input.rows.length}, ${JSON.stringify(input.mapping)})
    RETURNING id::text AS id
  `;
  const importId = String(createdImport[0].id);
  const seenEmails = new Set<string>();
  const seenPhones = new Set<string>();
  const previewRows: ImportPreviewRow[] = [];
  let rowsReview = 0;

  for (const [index, row] of input.rows.entries()) {
    const name = row[input.mapping.name]?.trim() || "";
    const email = normalizeEmail(input.mapping.email ? row[input.mapping.email] : null);
    const phone = input.mapping.phone ? row[input.mapping.phone]?.trim() || null : null;
    const normalizedPhone = normalizePhone(phone);
    const profile = input.mapping.profile ? row[input.mapping.profile]?.trim() || null : null;
    const region = input.mapping.region ? row[input.mapping.region]?.trim() || null : null;
    const neighborhood = input.mapping.neighborhood ? row[input.mapping.neighborhood]?.trim() || null : null;
    const notes = input.mapping.notes ? row[input.mapping.notes]?.trim() || null : null;
    const existing = email || normalizedPhone
      ? await sql`SELECT id::text AS id FROM public.clientes WHERE (${email ? sql`LOWER(email) = ${email}` : sql`FALSE`}) OR (${normalizedPhone ? sql`telefone_normalizado = ${normalizedPhone}` : sql`FALSE`}) LIMIT 1`
      : [];
    const duplicateInFile = Boolean((email && seenEmails.has(email)) || (normalizedPhone && seenPhones.has(normalizedPhone)));
    const duplicate = Boolean(existing[0]) || duplicateInFile;
    const errorMessage = name ? null : "Nome obrigatório";
    const dedupeStatus: "clear" | "review" = name && !duplicate ? "clear" : "review";
    if (email) seenEmails.add(email);
    if (normalizedPhone) seenPhones.add(normalizedPhone);
    if (dedupeStatus === "review") rowsReview += 1;
    const storedPayload = { ...row, __crm: { name, email, phone, profile, region, neighborhood, notes, existingId: existing[0]?.id ?? null } };
    await sql`
      INSERT INTO public.crm_import_rows (import_id, row_number, payload, normalized_email, normalized_phone, dedupe_status)
      VALUES (${importId}, ${index + 2}, ${JSON.stringify(storedPayload)}, ${email}, ${normalizedPhone})
    `;
    previewRows.push({ rowNumber: index + 2, name, email, phone, profile, region, neighborhood, notes, dedupeStatus, errorMessage });
  }
  await sql`UPDATE public.crm_imports SET rows_review = ${rowsReview} WHERE id = ${importId}`;
  return { importId, rowsRead: input.rows.length, rowsReview, rows: previewRows };
}

export async function approveCrmImport(input: { importId: string; decisions: Array<{ rowNumber: number; decision: "approve" | "reject" }> }) {
  const sql = getSql();
  const rows = await sql`
    SELECT id::text AS id, row_number AS "rowNumber", payload, dedupe_status AS "dedupeStatus"
    FROM public.crm_import_rows WHERE import_id = ${input.importId} ORDER BY row_number ASC LIMIT 2000
  `;
  if (!rows.length) throw new Error("Importação não encontrada ou sem linhas");
  const decisions = new Map(input.decisions.map(item => [item.rowNumber, item.decision]));
  const unresolved = rows.filter(row => row.dedupeStatus === "review" && !decisions.has(row.rowNumber));
  if (unresolved.length) throw new Error(`${unresolved.length} linha(s) precisam de decisão por causa de duplicidade ou nome ausente`);

  return sql.begin(async transaction => {
    let imported = 0;
    let merged = 0;
    let rejected = 0;
    for (const row of rows) {
      const explicitDecision = decisions.get(row.rowNumber);
      const decision = explicitDecision ?? (row.dedupeStatus === "clear" ? "approve" : "reject");
      if (decision === "reject") {
        rejected += 1;
        await transaction`UPDATE public.crm_import_rows SET decision = 'reject' WHERE id = ${row.id}`;
        continue;
      }
      const payload = row.payload as { __crm?: { name?: string; email?: string | null; phone?: string | null; profile?: string | null; region?: string | null; neighborhood?: string | null; notes?: string | null } };
      const item = payload.__crm;
      if (!item?.name) throw new Error(`A linha ${row.rowNumber} não possui nome`);
      const existing = item.email || item.phone
        ? await transaction`SELECT id::text AS id FROM public.clientes WHERE (${item.email ? transaction`LOWER(email) = ${item.email}` : transaction`FALSE`}) OR (${item.phone ? transaction`telefone_normalizado = ${normalizePhone(item.phone)}` : transaction`FALSE`}) LIMIT 1`
        : [];
      if (existing[0]) {
        merged += 1;
        await transaction`UPDATE public.crm_import_rows SET decision = 'approve', dedupe_status = 'merged', created_contact_id = ${existing[0].id} WHERE id = ${row.id}`;
        continue;
      }
      const created = await transaction`
        INSERT INTO public.clientes (nome, email, telefone, telefone_normalizado, perfil, regiao_interesse, bairros_interesse, observacoes)
        VALUES (${item.name}, ${item.email || null}, ${item.phone || null}, ${normalizePhone(item.phone)}, ${item.profile || null}, ${item.region || null}, ${item.neighborhood || null}, ${item.notes || null})
        RETURNING id::text AS id
      `;
      imported += 1;
      await transaction`UPDATE public.crm_import_rows SET decision = 'approve', created_contact_id = ${created[0].id} WHERE id = ${row.id}`;
    }
    await transaction`
      UPDATE public.crm_imports SET status = 'completed', rows_imported = ${imported + merged}, rows_review = ${rejected}, completed_at = now()
      WHERE id = ${input.importId}
    `;
    return { importId: input.importId, imported, merged, rejected };
  });
}

// ===== Adneletro Soluções =====
export type AdnClienteRow = { id: string; nome: string; telefone: string | null; endereco: string | null; bairro: string | null; origem: string | null; observacoes: string | null; createdAt: Date; updatedAt: Date };
export type AdnOrdemRow = { id: string; clienteId: string; clienteNome: string; clienteTelefone: string | null; clienteEndereco: string | null; clienteBairro: string | null; clienteOrigem: string | null; aparelho: string; marcaModelo: string | null; defeitoRelatado: string | null; diagnostico: string | null; servicoRealizado: string | null; orcamentoValor: string | null; orcamentoAprovado: boolean; status: string; garantiaMeses: number | null; dataEntrega: string | null; observacoes: string | null; createdAt: Date; updatedAt: Date };

const adnClienteColumns = `id::text AS id, nome, telefone, endereco, bairro, origem, observacoes, created_at AS "createdAt", updated_at AS "updatedAt"`;
const adnOrdemColumns = `o.id::text AS id, o.cliente_id::text AS "clienteId", c.nome AS "clienteNome", c.telefone AS "clienteTelefone", c.endereco AS "clienteEndereco", c.bairro AS "clienteBairro", c.origem AS "clienteOrigem", o.aparelho, o.marca_modelo AS "marcaModelo", o.defeito_relatado AS "defeitoRelatado", o.diagnostico, o.servico_realizado AS "servicoRealizado", o.orcamento_valor::text AS "orcamentoValor", o.orcamento_aprovado AS "orcamentoAprovado", o.status, o.garantia_meses AS "garantiaMeses", o.data_entrega::text AS "dataEntrega", o.observacoes, o.created_at AS "createdAt", o.updated_at AS "updatedAt"`;

export async function listAdnClientes(): Promise<AdnClienteRow[]> {
  const sql = getSql();
  const rows = await sql.unsafe(`SELECT ${adnClienteColumns} FROM public.adn_clientes ORDER BY updated_at DESC LIMIT 500`);
  return rows as unknown as AdnClienteRow[];
}

export async function createAdnCliente(input: { nome: string; telefone?: string; endereco?: string; bairro?: string; origem?: string; observacoes?: string }) {
  const sql = getSql();
  const rows = await sql`
    INSERT INTO public.adn_clientes (nome, telefone, endereco, bairro, origem, observacoes)
    VALUES (${input.nome.trim()}, ${input.telefone?.trim() || null}, ${input.endereco?.trim() || null}, ${input.bairro?.trim() || null}, ${input.origem?.trim() || null}, ${input.observacoes?.trim() || null})
    RETURNING ${sql.unsafe(adnClienteColumns)}`;
  return rows[0] as unknown as AdnClienteRow;
}

export async function updateAdnCliente(id: string, input: Partial<{ nome: string; telefone: string; endereco: string; bairro: string; origem: string; observacoes: string }>) {
  const sql = getSql();
  const rows = await sql`
    UPDATE public.adn_clientes SET
      nome = COALESCE(${input.nome?.trim() || null}, nome),
      telefone = CASE WHEN ${input.telefone !== undefined} THEN ${input.telefone?.trim() || null} ELSE telefone END,
      endereco = CASE WHEN ${input.endereco !== undefined} THEN ${input.endereco?.trim() || null} ELSE endereco END,
      bairro = CASE WHEN ${input.bairro !== undefined} THEN ${input.bairro?.trim() || null} ELSE bairro END,
      origem = CASE WHEN ${input.origem !== undefined} THEN ${input.origem?.trim() || null} ELSE origem END,
      observacoes = CASE WHEN ${input.observacoes !== undefined} THEN ${input.observacoes?.trim() || null} ELSE observacoes END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING ${sql.unsafe(adnClienteColumns)}`;
  return rows[0] as unknown as AdnClienteRow | undefined;
}

export async function listAdnOrdens(status?: string): Promise<AdnOrdemRow[]> {
  const sql = getSql();
  const rows = status
    ? await sql`SELECT ${sql.unsafe(adnOrdemColumns)} FROM public.adn_ordens o JOIN public.adn_clientes c ON c.id = o.cliente_id WHERE o.status = ${status} ORDER BY o.updated_at DESC LIMIT 500`
    : await sql.unsafe(`SELECT ${adnOrdemColumns} FROM public.adn_ordens o JOIN public.adn_clientes c ON c.id = o.cliente_id ORDER BY o.updated_at DESC LIMIT 500`);
  return rows as unknown as AdnOrdemRow[];
}

type AdnOrdemInput = { clienteId: string; aparelho: string; marcaModelo?: string; defeitoRelatado?: string; diagnostico?: string; servicoRealizado?: string; orcamentoValor?: string; orcamentoAprovado?: boolean; status?: string; garantiaMeses?: number | null; dataEntrega?: string | null; observacoes?: string };

export async function createAdnOrdem(input: AdnOrdemInput) {
  const sql = getSql();
  const inserted = await sql`
    INSERT INTO public.adn_ordens (cliente_id, aparelho, marca_modelo, defeito_relatado, diagnostico, servico_realizado, orcamento_valor, orcamento_aprovado, status, garantia_meses, data_entrega, observacoes)
    VALUES (${input.clienteId}, ${input.aparelho}, ${input.marcaModelo?.trim() || null}, ${input.defeitoRelatado?.trim() || null}, ${input.diagnostico?.trim() || null}, ${input.servicoRealizado?.trim() || null}, ${input.orcamentoValor || null}, ${input.orcamentoAprovado ?? false}, ${input.status || "orcamento"}, ${input.garantiaMeses ?? null}, ${input.dataEntrega || null}, ${input.observacoes?.trim() || null})
    RETURNING id::text AS id`;
  const rows = await sql`SELECT ${sql.unsafe(adnOrdemColumns)} FROM public.adn_ordens o JOIN public.adn_clientes c ON c.id = o.cliente_id WHERE o.id = ${inserted[0].id} LIMIT 1`;
  return rows[0] as unknown as AdnOrdemRow;
}

export async function updateAdnOrdem(id: string, input: Partial<AdnOrdemInput>) {
  const sql = getSql();
  const has = (key: keyof AdnOrdemInput) => input[key] !== undefined;
  const updated = await sql`
    UPDATE public.adn_ordens SET
      aparelho = COALESCE(${input.aparelho || null}, aparelho),
      marca_modelo = CASE WHEN ${has("marcaModelo")} THEN ${input.marcaModelo?.trim() || null} ELSE marca_modelo END,
      defeito_relatado = CASE WHEN ${has("defeitoRelatado")} THEN ${input.defeitoRelatado?.trim() || null} ELSE defeito_relatado END,
      diagnostico = CASE WHEN ${has("diagnostico")} THEN ${input.diagnostico?.trim() || null} ELSE diagnostico END,
      servico_realizado = CASE WHEN ${has("servicoRealizado")} THEN ${input.servicoRealizado?.trim() || null} ELSE servico_realizado END,
      orcamento_valor = CASE WHEN ${has("orcamentoValor")} THEN ${input.orcamentoValor || null} ELSE orcamento_valor END,
      orcamento_aprovado = COALESCE(${input.orcamentoAprovado ?? null}, orcamento_aprovado),
      status = COALESCE(${input.status || null}, status),
      garantia_meses = CASE WHEN ${has("garantiaMeses")} THEN ${input.garantiaMeses ?? null} ELSE garantia_meses END,
      data_entrega = CASE WHEN ${has("dataEntrega")} THEN ${input.dataEntrega || null} ELSE data_entrega END,
      observacoes = CASE WHEN ${has("observacoes")} THEN ${input.observacoes?.trim() || null} ELSE observacoes END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id`;
  if (!updated[0]) return undefined;
  const rows = await sql`SELECT ${sql.unsafe(adnOrdemColumns)} FROM public.adn_ordens o JOIN public.adn_clientes c ON c.id = o.cliente_id WHERE o.id = ${id} LIMIT 1`;
  return rows[0] as unknown as AdnOrdemRow | undefined;
}
