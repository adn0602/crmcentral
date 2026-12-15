import { useMemo, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

const aparelhos = ["geladeira frost free", "side by side", "freezer", "lava e seca", "lavadora", "outro"] as const;
const statusList = [
  ["orcamento", "Orçamento"],
  ["aguardando_aprovacao", "Aguardando aprovação"],
  ["aguardando_peca", "Aguardando peça"],
  ["em_conserto", "Em conserto"],
  ["pronto", "Pronto"],
  ["entregue", "Entregue"],
  ["cancelado", "Cancelado"],
] as const;
type Status = (typeof statusList)[number][0];
const origens = [
  ["getninjas", "GetNinjas"],
  ["whatsapp", "WhatsApp"],
  ["indicacao", "Indicação"],
  ["google", "Google"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["outro", "Outro"],
] as const;
type Origem = (typeof origens)[number][0];
const origemLabel = (o: string | null) => origens.find(([k]) => k === o)?.[1] ?? null;
const statusLabel = (s: string) => statusList.find(([k]) => k === s)?.[1] ?? s;
const currency = (v: string | null) => (v ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
const waLink = (phone: string | null) => {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}`;
};
// Vencimento da garantia = data de entrega + meses de garantia.
const garantiaInfo = (dataEntrega: string | null, meses: number | null) => {
  if (!dataEntrega || meses == null) return null;
  const venc = new Date(`${dataEntrega.slice(0, 10)}T12:00:00`);
  venc.setMonth(venc.getMonth() + meses);
  const dias = Math.ceil((venc.getTime() - Date.now()) / 86400000);
  return { venc, dias };
};

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white";
const labelCls = "block text-xs font-semibold text-slate-600 mb-1";

export default function Adneletro() {
  const utils = trpc.useUtils();
  const [filtro, setFiltro] = useState<Status | "todas">("todas");
  const [filtroOrigem, setFiltroOrigem] = useState<Origem | "todas">("todas");
  const [editCliente, setEditCliente] = useState<{ id: string; nome: string; telefone: string; endereco: string; bairro: string; origem: Origem | "" } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [clienteModo, setClienteModo] = useState<"existente" | "novo">("novo");
  const [form, setForm] = useState({ clienteId: "", nome: "", telefone: "", endereco: "", bairro: "", origem: "whatsapp" as Origem, aparelho: "geladeira frost free" as (typeof aparelhos)[number], marcaModelo: "", defeitoRelatado: "", orcamentoValor: "", garantiaMeses: "3", status: "orcamento" as Status });

  const clientes = trpc.adn.listClientes.useQuery();
  const ordens = trpc.adn.listOrdens.useQuery(filtro === "todas" ? undefined : { status: filtro });
  const invalidate = () => { void utils.adn.listOrdens.invalidate(); void utils.adn.listClientes.invalidate(); };
  const createCliente = trpc.adn.createCliente.useMutation({ onError: e => toast.error(e.message) });
  const createOrdem = trpc.adn.createOrdem.useMutation({ onSuccess: () => { toast.success("Ordem de serviço criada"); setShowForm(false); invalidate(); }, onError: e => toast.error(e.message) });
  const updateCliente = trpc.adn.updateCliente.useMutation({ onSuccess: () => { toast.success("Cliente atualizado"); setEditCliente(null); invalidate(); }, onError: e => toast.error(e.message) });
  const updateOrdem = trpc.adn.updateOrdem.useMutation({ onSuccess: () => { toast.success("Ordem atualizada"); invalidate(); }, onError: e => toast.error(e.message) });

  const erroBanco = clientes.error || ordens.error;
  const rows = useMemo(() => (ordens.data ?? []).filter(o => filtroOrigem === "todas" || o.clienteOrigem === filtroOrigem), [ordens.data, filtroOrigem]);

  const submit = async () => {
    let clienteId = form.clienteId;
    if (clienteModo === "novo") {
      if (form.nome.trim().length < 2) return toast.error("Informe o nome do cliente");
      const c = await createCliente.mutateAsync({ nome: form.nome, telefone: form.telefone, endereco: form.endereco, bairro: form.bairro, origem: form.origem });
      clienteId = c.id;
    }
    if (!clienteId) return toast.error("Selecione o cliente");
    createOrdem.mutate({
      clienteId,
      aparelho: form.aparelho,
      marcaModelo: form.marcaModelo || undefined,
      defeitoRelatado: form.defeitoRelatado || undefined,
      orcamentoValor: form.orcamentoValor ? form.orcamentoValor.replace(",", ".") : undefined,
      garantiaMeses: form.garantiaMeses === "" ? null : Number(form.garantiaMeses),
      status: form.status,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-[#0b3d66] text-white px-4 py-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold leading-tight">ADNELETRO Soluções</h1>
          <p className="text-xs text-blue-200">Ordens de serviço · orçamento · garantia</p>
        </div>
        <a href="/" className="text-xs underline text-blue-200">CRM corretor</a>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4 space-y-4">
        {erroBanco && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>As tabelas da Adneletro ainda não existem no banco.</strong>
            <p className="mt-1">Aplique a migration <code>migrations-adneletro.sql</code> no Supabase (após aprovação) para ativar clientes e ordens de serviço. Detalhe técnico: {erroBanco.message}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setFiltro("todas")} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filtro === "todas" ? "bg-[#0b3d66] text-white" : "bg-white border border-slate-300"}`}>Todas</button>
          {statusList.map(([k, label]) => (
            <button key={k} onClick={() => setFiltro(k)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filtro === k ? "bg-[#0b3d66] text-white" : "bg-white border border-slate-300"}`}>{label}</button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Origem:</span>
          <button onClick={() => setFiltroOrigem("todas")} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filtroOrigem === "todas" ? "bg-emerald-700 text-white" : "bg-white border border-slate-300"}`}>Todas</button>
          {origens.map(([k, label]) => (
            <button key={k} onClick={() => setFiltroOrigem(k)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filtroOrigem === k ? "bg-emerald-700 text-white" : "bg-white border border-slate-300"}`}>{label}</button>
          ))}
        </div>

        <button onClick={() => setShowForm(v => !v)} className="w-full rounded-xl bg-[#0b3d66] py-3 text-sm font-bold text-white">
          {showForm ? "Fechar formulário" : "+ Nova ordem de serviço"}
        </button>

        {showForm && (
          <section className="rounded-xl bg-white p-4 shadow-sm space-y-3">
            <div className="flex gap-2">
              {(["novo", "existente"] as const).map(m => (
                <button key={m} onClick={() => setClienteModo(m)} className={`flex-1 rounded-lg py-2 text-xs font-semibold ${clienteModo === m ? "bg-blue-100 text-[#0b3d66]" : "bg-slate-100"}`}>{m === "novo" ? "Cliente novo" : "Cliente existente"}</button>
              ))}
            </div>
            {clienteModo === "novo" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={labelCls}>Nome *</label><input className={inputCls} value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></div>
                <div><label className={labelCls}>Telefone / WhatsApp</label><input className={inputCls} inputMode="tel" value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} placeholder="(21) 9xxxx-xxxx" /></div>
                <div><label className={labelCls}>Endereço</label><input className={inputCls} value={form.endereco} onChange={e => setForm({ ...form, endereco: e.target.value })} /></div>
                <div><label className={labelCls}>Bairro</label><input className={inputCls} value={form.bairro} onChange={e => setForm({ ...form, bairro: e.target.value })} placeholder="Barra da Tijuca, Recreio..." /></div>
                <div><label className={labelCls}>Origem do lead</label>
                  <select className={inputCls} value={form.origem} onChange={e => setForm({ ...form, origem: e.target.value as Origem })}>
                    {origens.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </div>
              </div>
            ) : (
              <div><label className={labelCls}>Cliente</label>
                <select className={inputCls} value={form.clienteId} onChange={e => setForm({ ...form, clienteId: e.target.value })}>
                  <option value="">Selecione...</option>
                  {(clientes.data ?? []).map(c => <option key={c.id} value={c.id}>{c.nome}{c.telefone ? ` · ${c.telefone}` : ""}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={labelCls}>Aparelho</label>
                <select className={inputCls} value={form.aparelho} onChange={e => setForm({ ...form, aparelho: e.target.value as (typeof aparelhos)[number] })}>
                  {aparelhos.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div><label className={labelCls}>Marca / modelo</label><input className={inputCls} value={form.marcaModelo} onChange={e => setForm({ ...form, marcaModelo: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Defeito relatado</label><textarea className={inputCls} rows={2} value={form.defeitoRelatado} onChange={e => setForm({ ...form, defeitoRelatado: e.target.value })} /></div>
              <div><label className={labelCls}>Orçamento (R$)</label><input className={inputCls} inputMode="decimal" value={form.orcamentoValor} onChange={e => setForm({ ...form, orcamentoValor: e.target.value })} placeholder="0,00" /></div>
              <div><label className={labelCls}>Garantia (meses)</label><input className={inputCls} inputMode="numeric" value={form.garantiaMeses} onChange={e => setForm({ ...form, garantiaMeses: e.target.value })} /></div>
              <div><label className={labelCls}>Status inicial</label>
                <select className={inputCls} value={form.status} onChange={e => setForm({ ...form, status: e.target.value as Status })}>
                  {statusList.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
            </div>
            <button onClick={() => void submit()} disabled={createOrdem.isPending || createCliente.isPending} className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white disabled:opacity-60">
              {createOrdem.isPending || createCliente.isPending ? "Salvando..." : "Salvar ordem de serviço"}
            </button>
          </section>
        )}

        <section className="space-y-3">
          {ordens.isLoading && <p className="text-sm text-slate-500">Carregando ordens...</p>}
          {!ordens.isLoading && !erroBanco && rows.length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-slate-500">Nenhuma ordem de serviço neste filtro. Crie a primeira pelo botão acima.</p>}
          {rows.map(o => {
            const g = garantiaInfo(o.dataEntrega, o.garantiaMeses);
            const wa = waLink(o.clienteTelefone);
            return (
              <article key={o.id} className={`rounded-xl bg-white p-4 shadow-sm ${g && g.dias >= 0 && g.dias <= 30 ? "ring-2 ring-amber-400" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold">{o.clienteNome}{origemLabel(o.clienteOrigem) && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">{origemLabel(o.clienteOrigem)}</span>}</h2>
                    <p className="text-sm capitalize">{o.aparelho}{o.marcaModelo ? ` · ${o.marcaModelo}` : ""}</p>
                    {(o.clienteTelefone || o.clienteEndereco || o.clienteBairro) && (
                      <p className="mt-1 text-sm text-slate-600">
                        {o.clienteTelefone && <>{o.clienteTelefone}<br /></>}
                        {[o.clienteEndereco, o.clienteBairro].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0b3d66]">{statusLabel(o.status)}</span>
                </div>
                {o.defeitoRelatado && <p className="mt-2 text-sm text-slate-600">{o.defeitoRelatado}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><span className="text-xs text-slate-500">Orçamento</span><br /><strong>{currency(o.orcamentoValor)}</strong>{o.orcamentoAprovado ? " · aprovado" : ""}</div>
                  <div><span className="text-xs text-slate-500">Garantia</span><br />
                    {o.garantiaMeses != null ? `${o.garantiaMeses} meses` : "—"}
                    {g && <><br /><span className={g.dias < 0 ? "text-red-600 font-semibold" : g.dias <= 30 ? "text-amber-600 font-semibold" : "text-slate-600"}>vence {g.venc.toLocaleDateString("pt-BR")}{g.dias < 0 ? " (vencida)" : g.dias <= 30 ? ` (${g.dias} dias)` : ""}</span></>}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select aria-label="Mudar status" className="rounded-lg border border-slate-300 px-2 py-2 text-xs font-semibold" value={o.status}
                    onChange={e => {
                      const status = e.target.value as Status;
                      updateOrdem.mutate({ id: o.id, data: { status, ...(status === "entregue" && !o.dataEntrega ? { dataEntrega: new Date().toISOString().slice(0, 10) } : {}) } });
                    }}>
                    {statusList.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  {!o.orcamentoAprovado && o.orcamentoValor && (
                    <button onClick={() => updateOrdem.mutate({ id: o.id, data: { orcamentoAprovado: true } })} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">Aprovar orçamento</button>
                  )}
                  {wa && <a href={wa} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">WhatsApp</a>}
                </div>
              </article>
            );
          })}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-700">Clientes ({(clientes.data ?? []).length})</h2>
          {(clientes.data ?? []).filter(c => filtroOrigem === "todas" || c.origem === filtroOrigem).map(c => (
            <article key={c.id} className="rounded-xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold">{c.nome}{origemLabel(c.origem) && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">{origemLabel(c.origem)}</span>}</h3>
                  <p className="text-sm text-slate-600">
                    {c.telefone ?? "sem telefone"}
                    {(c.endereco || c.bairro) && <><br />{[c.endereco, c.bairro].filter(Boolean).join(" · ")}</>}
                  </p>
                </div>
                <div className="flex gap-2">
                  {waLink(c.telefone) && <a href={waLink(c.telefone)!} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">WhatsApp</a>}
                  <button onClick={() => setEditCliente({ id: c.id, nome: c.nome, telefone: c.telefone ?? "", endereco: c.endereco ?? "", bairro: c.bairro ?? "", origem: (c.origem as Origem) ?? "" })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Editar</button>
                </div>
              </div>
              {editCliente?.id === c.id && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className={labelCls}>Nome *</label><input className={inputCls} value={editCliente.nome} onChange={e => setEditCliente({ ...editCliente, nome: e.target.value })} /></div>
                  <div><label className={labelCls}>Telefone / WhatsApp</label><input className={inputCls} inputMode="tel" value={editCliente.telefone} onChange={e => setEditCliente({ ...editCliente, telefone: e.target.value })} placeholder="(21) 9xxxx-xxxx" /></div>
                  <div><label className={labelCls}>Endereço</label><input className={inputCls} value={editCliente.endereco} onChange={e => setEditCliente({ ...editCliente, endereco: e.target.value })} /></div>
                  <div><label className={labelCls}>Bairro</label><input className={inputCls} value={editCliente.bairro} onChange={e => setEditCliente({ ...editCliente, bairro: e.target.value })} placeholder="Barra da Tijuca, Recreio..." /></div>
                  <div><label className={labelCls}>Origem do lead</label>
                    <select className={inputCls} value={editCliente.origem} onChange={e => setEditCliente({ ...editCliente, origem: e.target.value as Origem | "" })}>
                      <option value="">Não informada</option>
                      {origens.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  </div>
                  <div className="flex items-end gap-2">
                    <button disabled={updateCliente.isPending} onClick={() => updateCliente.mutate({ id: editCliente.id, data: { nome: editCliente.nome, telefone: editCliente.telefone, endereco: editCliente.endereco, bairro: editCliente.bairro, ...(editCliente.origem ? { origem: editCliente.origem } : {}) } })} className="flex-1 rounded-lg bg-[#0b3d66] py-2.5 text-xs font-bold text-white disabled:opacity-60">Salvar</button>
                    <button onClick={() => setEditCliente(null)} className="rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-bold">Cancelar</button>
                  </div>
                </div>
              )}
            </article>
          ))}
          {!clientes.isLoading && (clientes.data ?? []).length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-slate-500">Nenhum cliente cadastrado ainda.</p>}
        </section>
      </main>
    </div>
  );
}
