"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, DollarSign, RefreshCw } from "lucide-react";
import { CobrancaOnline } from "@/components/admin/torneios/cobranca-online";
import { LinkPagamento } from "@/components/admin/torneios/link-pagamento";

type CobrancaItem = {
  inscricaoId: string;
  inscricaoStatus: string;
  categoriaId: string;
  categoriaNome: string;
  categoriaGenero: string;
  valor: string;
  pago: boolean;
  pagamentoStatus: string | null;
};

type CobrancaAtleta = {
  atletaId: string;
  nome: string;
  email: string;
  telefone: string | null;
  total: string;
  totalPendente: string;
  /** cobranca online: link para o atleta pagar sem login */
  link: { caminho: string; valor: number } | null;
  itens: CobrancaItem[];
};

type ApiResponse = {
  torneio: { id: string; nome: string; slug: string };
  atletas: CobrancaAtleta[];
};

function formatCurrency(value?: string | null) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "R$ 0,00";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function normalizeText(value?: string | null) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function AdminCobrancaInscricoesPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [data, setData] = useState<ApiResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [valorMinimoPendente, setValorMinimoPendente] = useState("");
  const [somenteMultiplasInscricoes, setSomenteMultiplasInscricoes] = useState(false);
  const [expandido, setExpandido] = useState<Record<string, boolean>>({});
  const [salvandoChave, setSalvandoChave] = useState<string | null>(null);
  const [recalculando, setRecalculando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  // aplica os valores atuais do torneio (1a inscricao / adicional) nas inscricoes ainda nao pagas
  async function recalcularValores() {
    const fmt = (v: string | null) => (v === null ? "sem valor" : formatCurrency(v));
    try {
      setRecalculando(true);
      setErro(null);
      setAviso(null);
      const previa = await fetch(`/api/v1/torneios/${slug}/cobranca/recalcular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aplicar: false }),
      });
      const dadosPrevia = (await previa.json().catch(() => null)) as any;
      if (!previa.ok) throw new Error(dadosPrevia?.error || "Falha ao calcular os novos valores");
      const alteracoes = (dadosPrevia?.alteracoes ?? []) as {
        atletaNome: string;
        categoriaNome: string;
        ordem: number;
        valorAtual: string | null;
        valorNovo: string | null;
      }[];
      if (alteracoes.length === 0) {
        setAviso("Todas as inscrições não pagas já estão com os valores atuais do torneio.");
        return;
      }
      const linhas = alteracoes
        .slice(0, 15)
        .map((a) => `• ${a.atletaNome} (${a.categoriaNome}, ${a.ordem}ª inscrição): ${fmt(a.valorAtual)} → ${fmt(a.valorNovo)}`);
      if (alteracoes.length > 15) linhas.push(`… e mais ${alteracoes.length - 15}`);
      const ok = window.confirm(
        [
          `${alteracoes.length} inscrição(ões) não paga(s) vão mudar de valor:`,
          "",
          ...linhas,
          "",
          "Inscrições já pagas não mudam. Confirmar?",
        ].join(String.fromCharCode(10))
      );
      if (!ok) return;
      const res = await fetch(`/api/v1/torneios/${slug}/cobranca/recalcular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aplicar: true }),
      });
      const dados = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(dados?.error || "Falha ao atualizar os valores");
      setAviso(`${dados?.alteracoes?.length ?? alteracoes.length} valor(es) atualizado(s).`);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || "Erro ao recalcular valores");
    } finally {
      setRecalculando(false);
    }
  }

  async function carregar() {
    try {
      setCarregando(true);
      setErro(null);
      const res = await fetch(`/api/v1/torneios/${slug}/cobranca`, { cache: "no-store" });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao carregar cobrança");
      setData(payload as ApiResponse);
    } catch (e: any) {
      setErro(e?.message || "Erro ao carregar cobrança");
      setData(null);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, [slug]);

  async function setAtletaPago(params: { inscricaoId: string; atletaId: string; pago: boolean }) {
    const key = `${params.inscricaoId}:${params.atletaId}`;
    try {
      setSalvandoChave(key);
      setErro(null);
      const res = await fetch(`/api/v1/torneios/${slug}/inscricoes/${params.inscricaoId}/pagamentos`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ atletaId: params.atletaId, pago: params.pago }),
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao salvar pagamento");
      await carregar();
    } catch (e: any) {
      setErro(e?.message || "Erro ao salvar pagamento");
    } finally {
      setSalvandoChave(null);
    }
  }

  async function marcarPendenciasComoPagas(atleta: CobrancaAtleta) {
    const pendentes = atleta.itens.filter((item) => !item.pago);
    if (pendentes.length === 0) return;

    const ok = window.confirm(`Marcar como pago as ${pendentes.length} pendências de ${atleta.nome}?`);
    if (!ok) return;

    try {
      setErro(null);
      setSalvandoChave(`bulk:${atleta.atletaId}`);
      await Promise.all(
        pendentes.map((item) =>
          fetch(`/api/v1/torneios/${slug}/inscricoes/${item.inscricaoId}/pagamentos`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ atletaId: atleta.atletaId, pago: true }),
          }).then(async (res) => {
            if (res.ok) return;
            const payload = (await res.json().catch(() => null)) as any;
            throw new Error(payload?.error || "Falha ao salvar pagamento");
          })
        )
      );
      await carregar();
    } catch (e: any) {
      setErro(e?.message || "Erro ao salvar pagamentos");
    } finally {
      setSalvandoChave(null);
    }
  }

  const atletasFiltrados = useMemo(() => {
    const query = normalizeText(busca);
    const valorMinimo = Number(
      valorMinimoPendente
        .trim()
        .replace(/\s+/g, "")
        .replace(/\./g, "")
        .replace(",", ".")
        .replace(/[^0-9.]/g, "")
    );
    const atletas = data?.atletas || [];

    return atletas.filter((a) => {
      const blob = normalizeText(`${a.nome} ${a.email} ${a.telefone || ""}`);
      const matchBusca = !query || blob.includes(query);
      const totalPendenteAtleta = Number(a.totalPendente || 0);
      const matchValor = !valorMinimoPendente.trim() || (Number.isFinite(valorMinimo) && totalPendenteAtleta >= valorMinimo);
      const matchMultiplas = !somenteMultiplasInscricoes || a.itens.length > 1;

      return matchBusca && matchValor && matchMultiplas;
    });
  }, [busca, data, somenteMultiplasInscricoes, valorMinimoPendente]);

  const totalAtletas = data?.atletas?.length ?? 0;
  const totalPendente = useMemo(() => {
    const sum = (data?.atletas || []).reduce((acc, a) => acc + Number(a.totalPendente || 0), 0);
    return sum.toFixed(2);
  }, [data]);

  type ResumoValor = {
    valor: string;
    quantidadeAtletas: number;
    quantidadeInscricoes: number;
    quantidadeInscricoesPagas: number;
    quantidadeInscricoesPendentes: number;
    total: string;
    totalPendente: string;
  };

  function calcularResumoPorValor(lista: CobrancaAtleta[]): ResumoValor[] {
    const porValor = new Map<
      string,
      {
        atletas: Set<string>;
        qtdInscricoes: number;
        qtdPagas: number;
        qtdPendentes: number;
        total: number;
        totalPendente: number;
      }
    >();

    for (const atleta of lista) {
      for (const item of atleta.itens) {
        const v = Number(item.valor || 0);
        const chave = v.toFixed(2);
        const bucket =
          porValor.get(chave) ??
          {
            atletas: new Set<string>(),
            qtdInscricoes: 0,
            qtdPagas: 0,
            qtdPendentes: 0,
            total: 0,
            totalPendente: 0,
          };
        bucket.atletas.add(atleta.atletaId);
        bucket.qtdInscricoes += 1;
        bucket.total += v;
        if (item.pago) {
          bucket.qtdPagas += 1;
        } else {
          bucket.qtdPendentes += 1;
          bucket.totalPendente += v;
        }
        porValor.set(chave, bucket);
      }
    }

    return Array.from(porValor.entries())
      .sort((a, b) => Number(b[0]) - Number(a[0]))
      .map(([valor, b]) => ({
        valor,
        quantidadeAtletas: b.atletas.size,
        quantidadeInscricoes: b.qtdInscricoes,
        quantidadeInscricoesPagas: b.qtdPagas,
        quantidadeInscricoesPendentes: b.qtdPendentes,
        total: b.total.toFixed(2),
        totalPendente: b.totalPendente.toFixed(2),
      }));
  }

  const resumoPorValorGeral = useMemo(() => calcularResumoPorValor(data?.atletas || []), [data]);
  const resumoPorValorFiltrado = useMemo(() => calcularResumoPorValor(atletasFiltrados), [atletasFiltrados]);

  const temFiltroAtivo = Boolean(
    busca.trim() || valorMinimoPendente.trim() || somenteMultiplasInscricoes
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="font-display text-[32px] font-bold leading-none text-ink sm:text-[40px]">Cobrança de inscrições</h1>
          <p className="text-sm text-slate-600">
            {data?.torneio?.nome ? `${data.torneio.nome} • ` : ""}
            {totalAtletas} atletas • pendente total {formatCurrency(totalPendente)}
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:w-auto">
          <button
            type="button"
            onClick={() => void carregar()}
            disabled={carregando}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => void recalcularValores()}
            disabled={carregando || recalculando}
            title="Aplica o valor da 1ª inscrição e o valor adicional atuais do torneio nas inscrições ainda não pagas"
            className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <DollarSign className="h-4 w-4" />
            {recalculando ? "Recalculando…" : "Recalcular valores"}
          </button>
        </div>
      </div>

      {erro ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div> : null}
      {aviso ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{aviso}</div> : null}

      <CobrancaOnline slug={slug} atualizar={data} onPagamentos={() => void carregar()} />

      {!carregando && data && resumoPorValorGeral.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <DollarSign className="h-4 w-4 text-blue-600" />
              Resumo por valor de inscrição
              {temFiltroAtivo ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  Abaixo, visão Geral
                </span>
              ) : null}
            </div>
            <div className="text-xs text-slate-500">
              Ordenado do maior valor para o menor
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {resumoPorValorGeral.map((r) => (
              <div
                key={r.valor}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Valor
                  </div>
                  <div className="text-lg font-bold text-blue-700">
                    {formatCurrency(r.valor)}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Atletas</div>
                    <div className="font-semibold text-slate-900">
                      {r.quantidadeAtletas}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Inscrições</div>
                    <div className="font-semibold text-slate-900">
                      {r.quantidadeInscricoes}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Pagas</div>
                    <div className="font-semibold text-emerald-700">
                      {r.quantidadeInscricoesPagas}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Pendentes</div>
                    <div className="font-semibold text-amber-700">
                      {r.quantidadeInscricoesPendentes}
                    </div>
                  </div>
                </div>
                <div className="mt-1 border-t border-slate-100 pt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Total geral</div>
                    <div className="font-semibold text-slate-900">
                      {formatCurrency(r.total)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">Total pendente</div>
                    <div className="font-semibold text-amber-700">
                      {formatCurrency(r.totalPendente)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {temFiltroAtivo && resumoPorValorFiltrado.length > 0 ? (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-slate-800">
                  Visão do resultado filtrado
                </div>
                <div className="text-xs text-slate-500">
                  Apenas os atletas/itens abaixo dos filtros
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {resumoPorValorFiltrado.map((r) => (
                  <div
                    key={r.valor}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Valor
                      </div>
                      <div className="font-bold text-blue-700">
                        {formatCurrency(r.valor)}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs text-slate-500">Atletas</div>
                        <div className="font-semibold text-slate-900">
                          {r.quantidadeAtletas}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Inscrições</div>
                        <div className="font-semibold text-slate-900">
                          {r.quantidadeInscricoes}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Total</div>
                        <div className="font-semibold text-slate-900">
                          {formatCurrency(r.total)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">Pendente</div>
                        <div className="font-semibold text-amber-700">
                          {formatCurrency(r.totalPendente)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <DollarSign className="h-4 w-4 text-emerald-600" />
            Extrato por atleta
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto]">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, email ou telefone"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400"
            />
            <input
              value={valorMinimoPendente}
              onChange={(e) => setValorMinimoPendente(e.target.value)}
              placeholder="Pendente a partir de R$"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400"
            />
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={somenteMultiplasInscricoes}
                onChange={(e) => setSomenteMultiplasInscricoes(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              Mais de uma inscrição
            </label>
          </div>
        </div>
      </div>

      {carregando ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">Carregando…</div>
      ) : !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">Sem dados.</div>
      ) : atletasFiltrados.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">Nenhum atleta encontrado.</div>
      ) : (
        <div className="space-y-4">
          {atletasFiltrados.map((atleta) => {
            const aberto = Boolean(expandido[atleta.atletaId]);
            const pendente = Number(atleta.totalPendente || 0) > 0;
            const bulkKey = `bulk:${atleta.atletaId}`;

            return (
              <div key={atleta.atletaId} className="rounded-xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-col gap-3 p-5 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-lg font-bold text-slate-900">{atleta.nome}</div>
                      {pendente ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          Pendente {formatCurrency(atleta.totalPendente)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                          Em dia
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        Total {formatCurrency(atleta.total)}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-slate-600">
                      {atleta.email}
                      {atleta.telefone ? <span> • {atleta.telefone}</span> : null}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandido((prev) => ({ ...prev, [atleta.atletaId]: !aberto }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {aberto ? "Ocultar detalhes" : "Ver detalhes"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void marcarPendenciasComoPagas(atleta)}
                        disabled={!pendente || salvandoChave === bulkKey}
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {salvandoChave === bulkKey ? "Salvando..." : "Marcar pendências como pagas"}
                      </button>
                      {atleta.link && (
                        <LinkPagamento {...atleta.link} nome={atleta.nome} telefone={atleta.telefone} torneio={data.torneio.nome} />
                      )}
                    </div>
                  </div>
                </div>

                {aberto ? (
                  <div className="border-t border-slate-100 px-5 py-4">
                    <div className="overflow-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                            <th className="py-2 pr-3">Categoria</th>
                            <th className="py-2 pr-3">Valor</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2 pr-3">Ajustes</th>
                            <th className="py-2 pr-3 text-right">Pago</th>
                          </tr>
                        </thead>
                        <tbody>
                          {atleta.itens.map((item, idx) => {
                            const key = `${item.inscricaoId}:${atleta.atletaId}`;
                            const rowClass = idx % 2 === 0 ? "bg-white" : "bg-violet-50/40";
                            return (
                              <tr key={key} className={rowClass}>
                                <td className="py-3 pr-3 font-semibold text-slate-900">
                                  {item.categoriaNome} <span className="font-normal text-slate-500">({item.categoriaGenero})</span>
                                </td>
                                <td className="py-3 pr-3 text-slate-800">{formatCurrency(item.valor)}</td>
                                <td className="py-3 pr-3">
                                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                                    {item.inscricaoStatus}
                                  </span>
                                </td>
                                <td className="py-3 pr-3">
                                  <Link
                                    href={`/admin/torneios/${slug}/categorias/${item.categoriaId}/inscricoes?editar=${encodeURIComponent(
                                      item.inscricaoId
                                    )}`}
                                    className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                                  >
                                    Editar inscrição
                                  </Link>
                                </td>
                                <td className="py-3 pr-3 text-right">
                                  <label className="inline-flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={item.pago}
                                      disabled={salvandoChave === key}
                                      onChange={(e) =>
                                        void setAtletaPago({
                                          inscricaoId: item.inscricaoId,
                                          atletaId: atleta.atletaId,
                                          pago: e.target.checked,
                                        })
                                      }
                                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                                    />
                                    <span className="text-xs font-semibold text-slate-600">
                                      {salvandoChave === key ? "Salvando..." : item.pago ? "Sim" : "Não"}
                                    </span>
                                  </label>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
