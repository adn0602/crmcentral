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


type Ordem = {
  id: string; clienteNome: string; clienteTelefone: string | null; clienteEndereco: string | null;
  clienteBairro: string | null; aparelho: string; marcaModelo: string | null; defeitoRelatado: string | null;
  diagnostico: string | null; servicoRealizado: string | null; orcamentoValor: string | null; orcamentoAprovado: boolean; status: string;
  garantiaMeses: number | null; dataEntrega: string | null; createdAt: string | Date;
};

// Esteira do andamento: Orçamento -> Aprovado -> Em conserto -> Pronto -> Entregue.
// aguardando_aprovacao fica na etapa Orçamento; aguardando_peca é pausa após Aprovado.
const etapas = [
  { label: "Orçamento", status: "orcamento" },
  { label: "Aprovado", status: "aguardando_peca" },
  { label: "Em conserto", status: "em_conserto" },
  { label: "Pronto", status: "pronto" },
  { label: "Entregue", status: "entregue" },
] as const;
const etapaAtual = (o: Ordem): number => {
  switch (o.status) {
    case "orcamento": return 0;
    case "aguardando_aprovacao": return 0;
    case "aguardando_peca": return 1;
    case "em_conserto": return 2;
    case "pronto": return 3;
    case "entregue": return 4;
    default: return -1;
  }
};

const reciboTexto = (o: Ordem) => {
  const g = garantiaInfo(o.dataEntrega, o.garantiaMeses);
  const linhas = [
    "*ADNELETRO Soluções* — Recibo de serviço",
    "CNPJ 40.625.886/0001-83",
    "Assistência técnica: geladeiras, freezers, lava e seca e lavadoras",
    "Barra da Tijuca e Recreio · WhatsApp (21) 97873-2949",
    "",
    `Cliente: ${o.clienteNome}`,
    o.clienteTelefone ? `Telefone: ${o.clienteTelefone}` : null,
    [o.clienteEndereco, o.clienteBairro].filter(Boolean).length ? `Endereço: ${[o.clienteEndereco, o.clienteBairro].filter(Boolean).join(" · ")}` : null,
    `Aparelho: ${o.aparelho}${o.marcaModelo ? ` · ${o.marcaModelo}` : ""}`,
    o.defeitoRelatado ? `Defeito: ${o.defeitoRelatado}` : null,
    o.diagnostico ? `Diagnóstico: ${o.diagnostico}` : null,
    o.servicoRealizado ? `Serviço realizado: ${o.servicoRealizado}` : null,
    `Valor do serviço: ${currency(o.orcamentoValor)}`,
    o.garantiaMeses != null ? `Garantia: ${o.garantiaMeses} meses${g ? ` (vence ${g.venc.toLocaleDateString("pt-BR")})` : ""}` : null,
    `Data: ${new Date().toLocaleDateString("pt-BR")}`,
    "",
    "Obrigado pela confiança!",
  ].filter(Boolean);
  return linhas.join("\n");
};

// Formulário de nova ordem sempre abre limpo: nunca reaproveitar estado de abertura anterior.
const emptyForm = () => ({ clienteId: "", nome: "", telefone: "", endereco: "", bairro: "", origem: "whatsapp" as Origem, aparelho: "geladeira frost free" as (typeof aparelhos)[number], marcaModelo: "", defeitoRelatado: "", servicoRealizado: "", orcamentoValor: "", garantiaMeses: "3", status: "orcamento" as Status });

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white";
const labelCls = "block text-xs font-semibold text-slate-600 mb-1";

export default function Adneletro() {
  const utils = trpc.useUtils();
  const [filtro, setFiltro] = useState<Status | "todas">("todas");
  const [filtroOrigem, setFiltroOrigem] = useState<Origem | "todas">("todas");
  const [editCliente, setEditCliente] = useState<{ id: string; nome: string; telefone: string; endereco: string; bairro: string; origem: Origem | "" } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [recibo, setRecibo] = useState<Ordem | null>(null);
  const [editServico, setEditServico] = useState<{ id: string; texto: string } | null>(null);
  const [clienteModo, setClienteModo] = useState<"existente" | "novo">("novo");
  const [form, setForm] = useState(emptyForm);
  const abrirForm = () => { setForm(emptyForm()); setClienteModo("novo"); setShowForm(true); };
  const fecharForm = () => { setShowForm(false); setForm(emptyForm()); setClienteModo("novo"); };

  // Retry automático: 2 novas tentativas com espera crescente antes de
  // mostrar o erro (falha transitória de rede/banco não trava a tela).
  const queryOpts = { staleTime: 0, refetchOnMount: "always" as const, retry: 2, retryDelay: (tentativa: number) => Math.min(1000 * 2 ** tentativa, 8000) };
  const clientes = trpc.adn.listClientes.useQuery(undefined, queryOpts);
  const ordens = trpc.adn.listOrdens.useQuery(undefined, queryOpts);
  const tentandoDeNovo = clientes.isFetching || ordens.isFetching;
  const tentarDeNovo = () => { void clientes.refetch(); void ordens.refetch(); };
  // Dashboard, esteira e listas derivam destas duas queries. Toda mutação:
  // 1) grava o retorno do servidor direto no cache (atualiza na hora, sem
  //    depender do refetch) e 2) invalida para refetch de confirmação.
  const invalidate = () => { void utils.adn.listOrdens.invalidate(); void utils.adn.listClientes.invalidate(); };
  const patchOrdem = (ordem: NonNullable<Awaited<ReturnType<typeof utils.adn.listOrdens.fetch>>>[number]) =>
    utils.adn.listOrdens.setData(undefined, old => [ordem, ...(old ?? []).filter(o => o.id !== ordem.id)]);
  const patchCliente = (cliente: NonNullable<Awaited<ReturnType<typeof utils.adn.listClientes.fetch>>>[number]) =>
    utils.adn.listClientes.setData(undefined, old => [cliente, ...(old ?? []).filter(c => c.id !== cliente.id)]);
  const createCliente = trpc.adn.createCliente.useMutation({ onSuccess: c => { patchCliente(c); invalidate(); }, onError: e => toast.error(e.message) });
  const createOrdem = trpc.adn.createOrdem.useMutation({ onSuccess: o => { toast.success("Ordem de serviço criada"); fecharForm(); patchOrdem(o); invalidate(); }, onError: e => toast.error(e.message) });
  const updateCliente = trpc.adn.updateCliente.useMutation({ onSuccess: c => { toast.success("Cliente atualizado"); setEditCliente(null); if (c) patchCliente(c); invalidate(); }, onError: e => toast.error(e.message) });
  const updateOrdem = trpc.adn.updateOrdem.useMutation({ onSuccess: o => { toast.success("Ordem atualizada"); setEditServico(null); if (o) patchOrdem(o); invalidate(); }, onError: e => toast.error(e.message) });

  const erroBanco = clientes.error || ordens.error;
  const rows = useMemo(() => (ordens.data ?? []).filter(o =>
    (filtro === "todas" || o.status === filtro) &&
    (filtroOrigem === "todas" || o.clienteOrigem === filtroOrigem)), [ordens.data, filtro, filtroOrigem]);

  const dash = useMemo(() => {
    const all = ordens.data ?? [];
    const now = new Date();
    const abertas = all.filter(o => o.status !== "entregue" && o.status !== "cancelado");
    return [
      { label: "Ordens abertas", valor: String(abertas.length) },
      { label: "Aguardando aprovação", valor: String(all.filter(o => o.status === "aguardando_aprovacao" || o.status === "orcamento").length) },
      { label: "Em conserto", valor: String(all.filter(o => o.status === "em_conserto").length), sub: `${all.filter(o => o.status === "aguardando_peca").length} aguardando peça` },
      { label: "Prontas p/ entrega", valor: String(all.filter(o => o.status === "pronto").length) },
      { label: "Entregues no mês", valor: String(all.filter(o => {
          if (o.status !== "entregue" || !o.dataEntrega) return false;
          const d = new Date(`${o.dataEntrega.slice(0, 10)}T12:00:00`);
          return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        }).length) },
      { label: "Orçamentos aprovados em aberto", valor: currency(String(abertas.filter(o => o.orcamentoAprovado).reduce((acc, o) => acc + Number(o.orcamentoValor ?? 0), 0))) },
      { label: "Garantias vencendo (30 dias)", valor: String(all.filter(o => { const g = garantiaInfo(o.dataEntrega, o.garantiaMeses); return g != null && g.dias >= 0 && g.dias <= 30; }).length) },
    ];
  }, [ordens.data]);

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
      servicoRealizado: form.servicoRealizado || undefined,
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
          <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900" role="alert">
            <strong>Não consegui carregar os dados do banco.</strong>
            <p className="mt-1">Clientes e ordens não foram apagados — a leitura falhou (rede ou banco lento). Toque em "Tentar de novo"; se persistir, aguarde um minuto e recarregue a página. Detalhe técnico: {erroBanco.message}</p>
            <button onClick={tentarDeNovo} disabled={tentandoDeNovo} className="mt-3 rounded-lg bg-red-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">
              {tentandoDeNovo ? "Tentando de novo..." : "Tentar de novo"}
            </button>
          </div>
        )}


        {!erroBanco && (
          <section aria-label="Dashboard" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {dash.map(c => (
              <div key={c.label} className="rounded-xl bg-white p-3 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{c.label}</p>
                <p className="mt-1 text-xl font-bold text-[#0b3d66]">{ordens.isLoading ? "…" : c.valor}</p>
                {"sub" in c && c.sub && <p className="text-[11px] text-slate-500">{c.sub}</p>}
              </div>
            ))}
          </section>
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

        <button onClick={() => (showForm ? fecharForm() : abrirForm())} className="w-full rounded-xl bg-[#0b3d66] py-3 text-sm font-bold text-white">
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
              <div className="sm:col-span-2"><label className={labelCls}>Serviço realizado — descreva o que foi feito</label><textarea className={inputCls} rows={2} value={form.servicoRealizado} onChange={e => setForm({ ...form, servicoRealizado: e.target.value })} placeholder="Ex.: troca do compressor, recarga de gás, limpeza..." /></div>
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
          {ordens.isLoading && <p className="text-sm text-slate-500">Carregando ordens... buscando no banco, um instante.</p>}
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
                {o.servicoRealizado && editServico?.id !== o.id && (
                  <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-slate-700"><span className="font-semibold text-[#0b3d66]">Serviço realizado:</span> {o.servicoRealizado}</p>
                )}
                {editServico?.id === o.id && (
                  <div className="mt-2 space-y-2">
                    <label className={labelCls}>Serviço realizado — descreva o que foi feito</label>
                    <textarea className={inputCls} rows={3} value={editServico.texto} onChange={e => setEditServico({ ...editServico, texto: e.target.value })} placeholder="Ex.: troca do compressor, recarga de gás, limpeza..." />
                    <div className="flex gap-2">
                      <button disabled={updateOrdem.isPending} onClick={() => updateOrdem.mutate({ id: o.id, data: { servicoRealizado: editServico.texto } })} className="flex-1 rounded-lg bg-[#0b3d66] py-2.5 text-xs font-bold text-white disabled:opacity-60">Salvar descrição</button>
                      <button onClick={() => setEditServico(null)} className="rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-bold">Cancelar</button>
                    </div>
                  </div>
                )}
                {o.status === "cancelado" ? (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700">Ordem cancelada</p>
                ) : (
                  <div className="mt-3" aria-label="Andamento do serviço">
                    <div className="flex items-center">
                      {etapas.map((e, i) => {
                        const atual = etapaAtual(o as Ordem);
                        const feita = i < atual;
                        const corrente = i === atual;
                        return (
                          <div key={e.label} className="flex flex-1 items-center last:flex-none">
                            <button
                              title={`Mover para ${e.label}`}
                              onClick={() => {
                                if (i === atual) return;
                                if (i < atual && !window.confirm(`Voltar a ordem para a etapa "${e.label}"?`)) return;
                                updateOrdem.mutate({ id: o.id, data: {
                                  status: e.status as Status,
                                  ...(i >= 1 ? { orcamentoAprovado: true } : {}),
                                  ...(e.status === "entregue" && !o.dataEntrega ? { dataEntrega: new Date().toISOString().slice(0, 10) } : {}),
                                } });
                              }}
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${feita ? "bg-emerald-600 text-white" : corrente ? "bg-[#0b3d66] text-white ring-4 ring-blue-100" : "bg-slate-200 text-slate-500"}`}
                            >{feita ? "✓" : i + 1}</button>
                            {i < etapas.length - 1 && <div className={`h-1 flex-1 ${i < atual ? "bg-emerald-600" : "bg-slate-200"}`} />}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] font-semibold text-slate-500">
                      {etapas.map((e, i) => <span key={e.label} className={i === etapaAtual(o as Ordem) ? "text-[#0b3d66]" : ""}>{e.label}</span>)}
                    </div>
                    {o.status === "aguardando_peca" && <p className="mt-1 text-[11px] font-semibold text-amber-600">Pausado: aguardando peça</p>}
                    {o.status === "aguardando_aprovacao" && <p className="mt-1 text-[11px] font-semibold text-amber-600">Aguardando aprovação do orçamento</p>}
                  </div>
                )}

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
                  <button onClick={() => setEditServico({ id: o.id, texto: o.servicoRealizado ?? "" })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">{o.servicoRealizado ? "Editar serviço realizado" : "Descrever serviço realizado"}</button>
                  <button onClick={() => setRecibo(o as Ordem)} className="rounded-lg border border-[#0b3d66] px-3 py-2 text-xs font-bold text-[#0b3d66]">Recibo</button>
                </div>
              </article>
            );
          })}
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-700">Clientes ({(clientes.data ?? []).length})</h2>
          {clientes.isLoading && <p className="text-sm text-slate-500">Carregando clientes... buscando no banco, um instante.</p>}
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
          {!clientes.isLoading && !erroBanco && (clientes.data ?? []).length === 0 && <p className="rounded-xl bg-white p-4 text-sm text-slate-500">Nenhum cliente cadastrado ainda.</p>}
        </section>
      </main>
    
      {recibo && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 print:bg-white print:p-0">
          <style>{`@media print { body * { visibility: hidden; } #recibo-print, #recibo-print * { visibility: visible; } #recibo-print { position: absolute; inset: 0; box-shadow: none !important; } }`}</style>
          <div id="recibo-print" className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="border-b-2 border-[#0b3d66] pb-3 text-center">
              <h2 className="text-xl font-bold text-[#0b3d66]">ADNELETRO Soluções</h2>
              <p className="text-xs font-semibold text-slate-600">CNPJ 40.625.886/0001-83</p>
              <p className="text-xs text-slate-600">Assistência técnica — geladeiras frost free e side by side, freezers, lava e seca e lavadoras</p>
              <p className="text-xs text-slate-600">Barra da Tijuca e Recreio · WhatsApp (21) 97873-2949</p>
            </div>
            <h3 className="mt-4 text-center text-sm font-bold uppercase tracking-wide">Recibo de serviço</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="text-xs font-semibold text-slate-500">Cliente</dt><dd className="font-semibold">{recibo.clienteNome}</dd></div>
              {recibo.clienteTelefone && <div><dt className="text-xs font-semibold text-slate-500">Telefone</dt><dd>{recibo.clienteTelefone}</dd></div>}
              {[recibo.clienteEndereco, recibo.clienteBairro].filter(Boolean).length > 0 && (
                <div><dt className="text-xs font-semibold text-slate-500">Endereço</dt><dd>{[recibo.clienteEndereco, recibo.clienteBairro].filter(Boolean).join(" · ")}</dd></div>
              )}
              <div><dt className="text-xs font-semibold text-slate-500">Aparelho</dt><dd className="capitalize">{recibo.aparelho}{recibo.marcaModelo ? ` · ${recibo.marcaModelo}` : ""}</dd></div>
              {recibo.defeitoRelatado && <div><dt className="text-xs font-semibold text-slate-500">Defeito relatado</dt><dd>{recibo.defeitoRelatado}</dd></div>}
              {recibo.diagnostico && <div><dt className="text-xs font-semibold text-slate-500">Diagnóstico</dt><dd>{recibo.diagnostico}</dd></div>}
              {recibo.servicoRealizado && <div><dt className="text-xs font-semibold text-slate-500">Serviço realizado</dt><dd>{recibo.servicoRealizado}</dd></div>}
              <div className="flex justify-between border-t border-slate-200 pt-2"><dt className="font-semibold">Valor do serviço</dt><dd className="text-base font-bold">{currency(recibo.orcamentoValor)}</dd></div>
              {recibo.garantiaMeses != null && (
                <div className="flex justify-between"><dt className="font-semibold">Garantia</dt>
                  <dd>{recibo.garantiaMeses} meses{(() => { const g = garantiaInfo(recibo.dataEntrega, recibo.garantiaMeses); return g ? ` · vence ${g.venc.toLocaleDateString("pt-BR")}` : ""; })()}</dd></div>
              )}
              <div className="flex justify-between"><dt className="font-semibold">Data</dt><dd>{new Date().toLocaleDateString("pt-BR")}</dd></div>
            </dl>
            <p className="mt-4 text-center text-xs text-slate-500">Obrigado pela confiança!</p>
            <div className="mt-5 flex flex-wrap gap-2 print:hidden">
              <button onClick={() => window.print()} className="flex-1 rounded-lg bg-[#0b3d66] py-2.5 text-xs font-bold text-white">Imprimir recibo</button>
              {waLink(recibo.clienteTelefone) && (
                <a href={`${waLink(recibo.clienteTelefone)}?text=${encodeURIComponent(reciboTexto(recibo))}`} target="_blank" rel="noreferrer"
                   className="flex-1 rounded-lg bg-emerald-600 py-2.5 text-center text-xs font-bold text-white">Enviar recibo no WhatsApp</a>
              )}
              <button onClick={() => setRecibo(null)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-bold">Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
