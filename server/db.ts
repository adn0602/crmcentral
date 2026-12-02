import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;
let _sql: ReturnType<typeof postgres> | null = null;

// A conexão é criada sob demanda para manter o build local sem banco obrigatório.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const client = postgres(process.env.DATABASE_URL, { prepare: false });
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
    _sql = postgres(process.env.DATABASE_URL, { prepare: false });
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
  profile: string | null;
  region: string | null;
  neighborhood: string | null;
  notes: string | null;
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

const contactColumns = () => `
  id::text AS id,
  nome AS "name",
  email,
  telefone AS phone,
  telefone_normalizado AS "normalizedPhone",
  perfil AS profile,
  regiao_interesse AS region,
  bairros_interesse AS neighborhood,
  observacoes AS notes,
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

export async function getCrmCounts() {
  const sql = getSql();
  const [contacts, leads, activities] = await Promise.all([
    sql`SELECT COUNT(*)::int AS value FROM public.clientes`,
    sql`SELECT COUNT(*)::int AS value FROM public.negocios`,
    sql`SELECT COUNT(*)::int AS value FROM public.atividades`,
  ]);
  return {
    contacts: Number(contacts[0]?.value ?? 0),
    leads: Number(leads[0]?.value ?? 0),
    activities: Number(activities[0]?.value ?? 0),
    sources: 0,
  };
}

const normalizeEmail = (value?: string | null) => value?.trim().toLowerCase() || null;
const normalizePhone = (value?: string | null) => value?.replace(/\D/g, "") || null;

export async function createCrmContact(input: { name: string; email?: string; phone?: string; profile?: string; region?: string; neighborhood?: string; notes?: string }) {
  const sql = getSql();
  const email = normalizeEmail(input.email);
  const phone = normalizePhone(input.phone);
  const duplicate = email || phone
    ? await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE (${email ? sql`LOWER(email) = ${email}` : sql`FALSE`}) OR (${phone ? sql`telefone_normalizado = ${phone}` : sql`FALSE`}) LIMIT 1`
    : [];
  if (duplicate[0]) return { ...(duplicate[0] as ContactRow), duplicate: true };

  const result = await sql`
    INSERT INTO public.clientes (nome, email, telefone, telefone_normalizado, perfil, regiao_interesse, bairros_interesse, observacoes)
    VALUES (${input.name.trim()}, ${email}, ${input.phone?.trim() || null}, ${phone}, ${input.profile?.trim() || null}, ${input.region?.trim() || null}, ${input.neighborhood?.trim() || null}, ${input.notes?.trim() || null})
    RETURNING id::text AS id
  `;
  const created = await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE id = ${result[0].id} LIMIT 1`;
  return { ...(created[0] as ContactRow), duplicate: false };
}

export async function updateCrmContact(id: string, input: Partial<{ name: string; email: string; phone: string; profile: string; region: string; neighborhood: string; notes: string }>) {
  const sql = getSql();
  const hasEmail = input.email !== undefined;
  const hasPhone = input.phone !== undefined;
  const email = hasEmail ? normalizeEmail(input.email) : null;
  const phone = hasPhone ? normalizePhone(input.phone) : null;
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
      updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id
  `;
  if (!result[0]) return undefined;
  const updated = await sql`SELECT ${sql.unsafe(contactColumns())} FROM public.clientes WHERE id = ${id} LIMIT 1`;
  return updated[0] as ContactRow | undefined;
}

export async function createCrmLead(input: { contactId: string; stage?: string; status?: string; temperature?: string; objective?: string; estimatedValue?: string; nextAction?: string }) {
  const sql = getSql();
  const result = await sql`
    INSERT INTO public.negocios (cliente_id, etapa, status, temperatura, valor, proxima_acao, observacoes)
    VALUES (${input.contactId}, ${input.stage || "Novo lead"}, ${input.status || "aberto"}, ${input.temperature || null}, ${input.estimatedValue || null}, ${input.nextAction || null}, ${input.objective || null})
    RETURNING id::text AS id
  `;
  const created = await sql`SELECT ${sql.unsafe(leadColumns())} FROM public.negocios WHERE id = ${result[0].id} LIMIT 1`;
  return created[0] as LeadRow;
}

export async function updateCrmLead(id: string, input: Partial<{ stage: string; status: string; temperature: string; objective: string; estimatedValue: string; nextAction: string }>) {
  const sql = getSql();
  const result = await sql`
    UPDATE public.negocios SET
      etapa = COALESCE(${input.stage || null}, etapa),
      status = COALESCE(${input.status || null}, status),
      temperatura = CASE WHEN ${input.temperature !== undefined} THEN ${input.temperature || null} ELSE temperatura END,
      observacoes = CASE WHEN ${input.objective !== undefined} THEN ${input.objective || null} ELSE observacoes END,
      valor = CASE WHEN ${input.estimatedValue !== undefined} THEN ${input.estimatedValue || null} ELSE valor END,
      proxima_acao = CASE WHEN ${input.nextAction !== undefined} THEN ${input.nextAction || null} ELSE proxima_acao END,
      updated_at = now()
    WHERE id = ${id}
    RETURNING id::text AS id
  `;
  if (!result[0]) return undefined;
  const updated = await sql`SELECT ${sql.unsafe(leadColumns())} FROM public.negocios WHERE id = ${id} LIMIT 1`;
  return updated[0] as LeadRow | undefined;
}

export async function createCrmActivity(input: { contactId?: string; leadId?: string; type: string; notes?: string; nextAction?: string; occurredAt?: Date; nextActionAt?: Date }) {
  const sql = getSql();
  const description = [input.notes?.trim(), input.nextAction?.trim() ? `Próxima ação: ${input.nextAction.trim()}` : ""].filter(Boolean).join("\n") || null;
  const result = await sql`
    INSERT INTO public.atividades (cliente_id, negocio_id, tipo, descricao, data_prevista)
    VALUES (${input.contactId || null}, ${input.leadId || null}, ${input.type.trim()}, ${description}, ${input.nextActionAt || null})
    RETURNING id::text AS id
  `;
  const created = await sql`SELECT ${sql.unsafe(activityColumns())} FROM public.atividades WHERE id = ${result[0].id} LIMIT 1`;
  return created[0] as ActivityRow;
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
