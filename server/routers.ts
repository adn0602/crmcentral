import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { approveCrmImport, createAdnCliente, createAdnOrdem, createCrmActivity, createCrmContact, createCrmLead, createCrmProperty, deleteCrmContact, getCrmCounts, listAdnClientes, listAdnOrdens, listCrmActivities, listCrmContacts, listCrmLeads, listCrmProperties, listCrmSources, previewCrmImport, searchCrmContacts, setCrmActivityCompleted, updateAdnCliente, updateAdnOrdem, updateCrmActivity, updateCrmContact, updateCrmLead, updateCrmProperty } from "./db";
import { z } from "zod";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  crm: router({
    counts: publicProcedure.query(() => getCrmCounts()),
    contacts: publicProcedure.input(z.object({ search: z.string().optional() }).optional()).query(({ input }) => input?.search ? searchCrmContacts(input.search) : listCrmContacts()),
    leads: publicProcedure.query(() => listCrmLeads()),
    activities: publicProcedure.query(() => listCrmActivities()),
    sources: publicProcedure.query(() => listCrmSources()),
    properties: publicProcedure.query(() => listCrmProperties()),
    createProperty: publicProcedure.input(z.object({ name: z.string().min(2), developer: z.string().optional(), region: z.string().optional(), neighborhood: z.string().optional(), address: z.string().optional(), deliveryDate: z.string().optional(), startingPrice: z.string().optional(), typology: z.string().optional(), linktreeUrl: z.string().url().optional().or(z.literal("")), linkMaterialDrive: z.string().url().optional().or(z.literal("")), description: z.string().optional(), imagesUrls: z.string().optional(), videoUrl: z.string().url().optional().or(z.literal("")) })).mutation(({ input }) => createCrmProperty(input)),
    updateProperty: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ name: z.string().min(2).optional(), developer: z.string().optional(), region: z.string().optional(), neighborhood: z.string().optional(), address: z.string().optional(), deliveryDate: z.string().optional(), startingPrice: z.string().optional(), typology: z.string().optional(), linktreeUrl: z.string().url().optional().or(z.literal("")), linkMaterialDrive: z.string().url().optional().or(z.literal("")), description: z.string().optional(), imagesUrls: z.string().optional(), videoUrl: z.string().url().optional().or(z.literal("")) }) })).mutation(({ input }) => updateCrmProperty(input.id, input.data)),
    createContact: publicProcedure.input(z.object({ name: z.string().min(2), email: z.string().email().optional().or(z.literal("")), phone: z.string().optional(), profile: z.string().optional(), region: z.string().optional(), neighborhood: z.string().optional(), notes: z.string().optional(), businessFront: z.enum(["Imobiliário", "Assistência Técnica"]).optional() })).mutation(({ input }) => createCrmContact(input)),
    updateContact: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ name: z.string().min(2).optional(), email: z.string().email().optional().or(z.literal("")), phone: z.string().optional(), profile: z.string().optional(), region: z.string().optional(), neighborhood: z.string().optional(), notes: z.string().optional(), businessFront: z.enum(["Imobiliário", "Assistência Técnica"]).optional() }) })).mutation(({ input }) => updateCrmContact(input.id, input.data)),
    deleteContact: publicProcedure.input(z.object({ id: z.string().uuid() })).mutation(({ input }) => deleteCrmContact(input.id)),
    createLead: publicProcedure.input(z.object({ contactId: z.string().uuid(), stage: z.string().optional(), status: z.string().optional(), temperature: z.string().optional(), objective: z.string().optional(), estimatedValue: z.string().optional(), nextAction: z.string().optional(), businessFront: z.enum(["Imobiliário", "Assistência Técnica"]).optional() })).mutation(({ input }) => createCrmLead(input)),
    updateLead: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ stage: z.string().optional(), status: z.string().optional(), temperature: z.string().optional(), objective: z.string().optional(), estimatedValue: z.string().optional(), nextAction: z.string().optional(), businessFront: z.enum(["Imobiliário", "Assistência Técnica"]).optional() }) })).mutation(({ input }) => updateCrmLead(input.id, input.data)),
    createActivity: publicProcedure.input(z.object({ contactId: z.string().uuid().optional(), leadId: z.string().uuid().optional(), type: z.string().min(2), notes: z.string().optional(), nextAction: z.string().optional(), stage: z.string().optional(), occurredAt: z.coerce.date().optional(), nextActionAt: z.coerce.date().nullable().optional() })).mutation(({ input }) => createCrmActivity(input)),
    updateActivity: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ type: z.string().min(2).optional(), notes: z.string().optional(), nextAction: z.string().optional(), nextActionAt: z.coerce.date().nullable().optional(), stage: z.string().optional(), leadId: z.string().uuid().optional() }) })).mutation(({ input }) => updateCrmActivity(input.id, input.data)),
    setActivityCompleted: publicProcedure.input(z.object({ id: z.string().uuid(), completed: z.boolean() })).mutation(({ input }) => setCrmActivityCompleted(input.id, input.completed)),
    previewImport: publicProcedure.input(z.object({ sourceName: z.string().min(1), mapping: z.object({ name: z.string().min(1), email: z.string().optional(), phone: z.string().optional(), profile: z.string().optional(), region: z.string().optional(), neighborhood: z.string().optional(), notes: z.string().optional() }), rows: z.array(z.record(z.string(), z.string())).min(1).max(2000) })).mutation(({ input }) => previewCrmImport(input)),
    approveImport: publicProcedure.input(z.object({ importId: z.string().uuid(), decisions: z.array(z.object({ rowNumber: z.number().int().positive(), decision: z.enum(["approve", "reject"]) })) })).mutation(({ input }) => approveCrmImport(input)),
  }),

  // Adneletro Soluções — assistência técnica, separado do corretor
  adn: router({
    listClientes: publicProcedure.query(() => listAdnClientes()),
    createCliente: publicProcedure.input(z.object({ nome: z.string().min(2), telefone: z.string().optional(), endereco: z.string().optional(), bairro: z.string().optional(), origem: z.enum(["getninjas", "whatsapp", "indicacao", "google", "facebook", "instagram", "outro"]).optional(), observacoes: z.string().optional() })).mutation(({ input }) => createAdnCliente(input)),
    updateCliente: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ nome: z.string().min(2).optional(), telefone: z.string().optional(), endereco: z.string().optional(), bairro: z.string().optional(), origem: z.enum(["getninjas", "whatsapp", "indicacao", "google", "facebook", "instagram", "outro"]).optional(), observacoes: z.string().optional() }) })).mutation(({ input }) => updateAdnCliente(input.id, input.data)),
    listOrdens: publicProcedure.input(z.object({ status: z.enum(["orcamento", "aguardando_aprovacao", "aguardando_peca", "em_conserto", "pronto", "entregue", "cancelado"]).optional() }).optional()).query(({ input }) => listAdnOrdens(input?.status)),
    createOrdem: publicProcedure.input(z.object({ clienteId: z.string().uuid(), aparelho: z.enum(["geladeira frost free", "side by side", "freezer", "lava e seca", "lavadora", "outro"]), marcaModelo: z.string().optional(), defeitoRelatado: z.string().optional(), diagnostico: z.string().optional(), servicoRealizado: z.string().optional(), orcamentoValor: z.string().optional(), orcamentoAprovado: z.boolean().optional(), status: z.enum(["orcamento", "aguardando_aprovacao", "aguardando_peca", "em_conserto", "pronto", "entregue", "cancelado"]).optional(), garantiaMeses: z.number().int().min(0).max(120).nullable().optional(), dataEntrega: z.string().nullable().optional(), observacoes: z.string().optional() })).mutation(({ input }) => createAdnOrdem(input)),
    updateOrdem: publicProcedure.input(z.object({ id: z.string().uuid(), data: z.object({ aparelho: z.enum(["geladeira frost free", "side by side", "freezer", "lava e seca", "lavadora", "outro"]).optional(), marcaModelo: z.string().optional(), defeitoRelatado: z.string().optional(), diagnostico: z.string().optional(), servicoRealizado: z.string().optional(), orcamentoValor: z.string().optional(), orcamentoAprovado: z.boolean().optional(), status: z.enum(["orcamento", "aguardando_aprovacao", "aguardando_peca", "em_conserto", "pronto", "entregue", "cancelado"]).optional(), garantiaMeses: z.number().int().min(0).max(120).nullable().optional(), dataEntrega: z.string().nullable().optional(), observacoes: z.string().optional() }) })).mutation(({ input }) => updateAdnOrdem(input.id, input.data)),
  }),
});

export type AppRouter = typeof appRouter;
