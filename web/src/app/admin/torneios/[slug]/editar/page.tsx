"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Save, Trash2 } from "lucide-react";
import { ImageUpload } from "@/components/ui/image-upload";

type Esporte = {
  id: string;
  nome: string;
  slug: string;
};

type Torneio = {
  id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  dataInicio: string;
  dataFim: string;
  local: string;
  status: "RASCUNHO" | "ABERTO" | "EM_ANDAMENTO" | "FINALIZADO" | "CANCELADO";
  modeloTorneio: "NORMAL" | "SUPERCAMPEONATO";
  superCampeonato: boolean;
  superCampeonatoFormato: "2_SET_SUPER_TIE" | "1_SET";
  cardApenasComFotos: boolean;
  capitaesGerenciamJogos: boolean;
  operacaoAoVivo: boolean;
  demo: boolean;
  layoutCards: "NOVO" | "CLASSICO";
  toleranciaAtrasoMin?: number;
  checkinModo?: "QR" | "BOTAO" | "AMBOS";
  oculto: boolean;
  inscricaoComIa: boolean;
  valorPrimeiraInscricao: string | null;
  valorInscricaoAdicional: string | null;
  pixChave: string | null;
  pixNome: string | null;
  pixCidade: string | null;
  camisetaOpcoes: string[] | null;
  pointIdSede: string | null;
  bannerUrl: string | null;
  logoUrl: string | null;
  templateUrl: string | null;
  templateInscricaoUrl: string | null;
  /** so vem preenchido quando o torneio e etapa de uma liga */
  fundoLigaUrl?: string | null;
  organizadorId: string;
  esporteId: string | null;
  esporteNome: string | null;
};

type UsuarioGestao = {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  perfil: "ADMIN" | "ORGANIZADOR" | "ATLETA";
};

type GestaoAdministradores = {
  podeEditarPermissoes: boolean;
  organizadorPrincipal: UsuarioGestao | null;
  administradores: UsuarioGestao[];
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export default function AdminEditarDadosTorneioPage() {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const slugAtual = params.slug;

  const [esportes, setEsportes] = useState<Esporte[]>([]);
  const [torneio, setTorneio] = useState<Torneio | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [slugManual, setSlugManual] = useState(false);
  const [gestao, setGestao] = useState<GestaoAdministradores | null>(null);
  const [salvandoGestao, setSalvandoGestao] = useState(false);
  const [erroGestao, setErroGestao] = useState<string | null>(null);
  const [organizadorBusca, setOrganizadorBusca] = useState("");
  const [resultadosOrganizador, setResultadosOrganizador] = useState<UsuarioGestao[]>([]);
  const [adminBusca, setAdminBusca] = useState("");
  const [resultadosAdmin, setResultadosAdmin] = useState<UsuarioGestao[]>([]);
  const [buscandoUsuarios, setBuscandoUsuarios] = useState<"organizador" | "admin" | null>(null);

  const [form, setForm] = useState({
    nome: "",
    slug: "",
    descricao: "",
    dataInicio: "",
    dataFim: "",
    local: "",
    esporteId: "",
    bannerUrl: "",
    logoUrl: "",
    templateUrl: "",
    templateInscricaoUrl: "",
    status: "RASCUNHO" as Torneio["status"],
    modeloTorneio: "NORMAL" as Torneio["modeloTorneio"],
    superCampeonato: false,
    superCampeonatoFormato: "2_SET_SUPER_TIE" as "2_SET_SUPER_TIE" | "1_SET",
    cardApenasComFotos: false,
    capitaesGerenciamJogos: false,
    operacaoAoVivo: false,
    demo: false,
    layoutCards: "CLASSICO",
    toleranciaAtrasoMin: 15,
    checkinModo: "AMBOS" as "QR" | "BOTAO" | "AMBOS",
    oculto: false,
    inscricaoComIa: false,
    valorPrimeiraInscricao: "",
    valorInscricaoAdicional: "",
    pixChave: "",
    pixNome: "",
    pixCidade: "",
    camisetaOpcoesTexto: "",
    pointIdSede: "",
  });
  const [arenasPlay, setArenasPlay] = useState<{ pointId: string; nome: string }[]>([]);

  useEffect(() => {
    let ativo = true;

    async function carregar() {
      try {
        setCarregando(true);
        setErro(null);

        const [resT, resE, resA] = await Promise.all([
          fetch(`/api/v1/torneios/${slugAtual}`, { cache: "no-store" }),
          fetch("/api/v1/esportes", { cache: "no-store" }),
          fetch(`/api/v1/torneios/${slugAtual}/administradores`, { cache: "no-store" }),
        ]);

        if (!resT.ok) {
          const msg = await resT.json().catch(() => null);
          throw new Error(msg?.error || "Falha ao carregar torneio");
        }
        if (!resE.ok) throw new Error("Falha ao carregar esportes");
        if (!resA.ok) {
          const msg = await resA.json().catch(() => null);
          throw new Error(msg?.error || "Falha ao carregar administradores");
        }

        const t = (await resT.json()) as Torneio;
        const e = (await resE.json()) as Esporte[];
        const a = (await resA.json()) as GestaoAdministradores;

        if (!ativo) return;

        setTorneio(t);
        setEsportes(e);
        setGestao(a);
        setOrganizadorBusca(a.organizadorPrincipal?.nome ?? "");
        setForm({
          nome: t.nome,
          slug: t.slug,
          descricao: t.descricao ?? "",
          dataInicio: t.dataInicio,
          dataFim: t.dataFim,
          local: t.local,
          esporteId: t.esporteId ?? e[0]?.id ?? "",
          bannerUrl: t.bannerUrl ?? "",
          logoUrl: t.logoUrl ?? "",
          templateUrl: t.templateUrl ?? "",
          templateInscricaoUrl: t.templateInscricaoUrl ?? "",
          status: t.status,
          modeloTorneio: t.modeloTorneio ?? (t.superCampeonato ? "SUPERCAMPEONATO" : "NORMAL"),
          superCampeonato: Boolean(t.superCampeonato),
          superCampeonatoFormato: t.superCampeonatoFormato ?? "2_SET_SUPER_TIE",
          cardApenasComFotos: Boolean(t.cardApenasComFotos),
          capitaesGerenciamJogos: Boolean(t.capitaesGerenciamJogos),
          operacaoAoVivo: Boolean(t.operacaoAoVivo),
          demo: Boolean(t.demo),
          layoutCards: t.layoutCards === "NOVO" ? "NOVO" : "CLASSICO",
          toleranciaAtrasoMin: typeof t.toleranciaAtrasoMin === "number" ? t.toleranciaAtrasoMin : 15,
          checkinModo: t.checkinModo === "QR" || t.checkinModo === "BOTAO" ? t.checkinModo : "AMBOS",
          oculto: Boolean(t.oculto),
          inscricaoComIa: Boolean(t.inscricaoComIa),
          valorPrimeiraInscricao: t.valorPrimeiraInscricao ?? "",
          valorInscricaoAdicional: t.valorInscricaoAdicional ?? "",
          pixChave: t.pixChave ?? "",
          pixNome: t.pixNome ?? "",
          pixCidade: t.pixCidade ?? "",
          camisetaOpcoesTexto: (t.camisetaOpcoes ?? []).join("\n"),
          pointIdSede: t.pointIdSede ?? "",
        });

        // Arenas do Play na Quadra para escolher a sede (a rota sincroniza com os points ativos)
        fetch(`/api/v1/torneios/${slugAtual}/arenas`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : []))
          .then((lista: { pointId: string | null; nome: string }[]) => {
            if (!ativo || !Array.isArray(lista)) return;
            setArenasPlay(
              lista
                .filter((a): a is { pointId: string; nome: string } => Boolean(a.pointId))
                .map((a) => ({ pointId: a.pointId, nome: a.nome }))
            );
          })
          .catch(() => undefined);
      } catch (e: any) {
        if (ativo) setErro(e?.message || "Erro inesperado");
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    void carregar();
    return () => {
      ativo = false;
    };
  }, [slugAtual]);

  useEffect(() => {
    const q = organizadorBusca.trim();
    if (!gestao?.podeEditarPermissoes || q.length < 2) {
      setResultadosOrganizador([]);
      if (buscandoUsuarios === "organizador") setBuscandoUsuarios(null);
      return;
    }

    let ativo = true;
    const timer = window.setTimeout(async () => {
      try {
        setBuscandoUsuarios("organizador");
        const res = await fetch(`/api/v1/usuarios?q=${encodeURIComponent(q)}&perfis=ADMIN,ORGANIZADOR&limit=8`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Falha ao buscar organizadores");
        const lista = (await res.json()) as UsuarioGestao[];
        if (ativo) setResultadosOrganizador(lista);
      } catch (e: any) {
        if (ativo) setErroGestao(e?.message || "Erro ao buscar organizadores");
      } finally {
        if (ativo && buscandoUsuarios === "organizador") setBuscandoUsuarios(null);
      }
    }, 250);

    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [organizadorBusca, gestao?.podeEditarPermissoes]);

  useEffect(() => {
    const q = adminBusca.trim();
    if (!gestao?.podeEditarPermissoes || q.length < 2) {
      setResultadosAdmin([]);
      if (buscandoUsuarios === "admin") setBuscandoUsuarios(null);
      return;
    }

    let ativo = true;
    const timer = window.setTimeout(async () => {
      try {
        setBuscandoUsuarios("admin");
        const res = await fetch(`/api/v1/usuarios?q=${encodeURIComponent(q)}&perfis=ADMIN,ORGANIZADOR&limit=8`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Falha ao buscar administradores");
        const lista = (await res.json()) as UsuarioGestao[];
        if (ativo) setResultadosAdmin(lista);
      } catch (e: any) {
        if (ativo) setErroGestao(e?.message || "Erro ao buscar administradores");
      } finally {
        if (ativo && buscandoUsuarios === "admin") setBuscandoUsuarios(null);
      }
    }, 250);

    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [adminBusca, gestao?.podeEditarPermissoes]);

  const podeSalvar = useMemo(() => {
    return Boolean(form.nome && form.slug && form.dataInicio && form.dataFim && form.local && form.esporteId);
  }, [form]);

  const bloqueioEstrutural = torneio?.status !== "RASCUNHO";

  function onChangeNome(nome: string) {
    setForm((prev) => {
      const next = { ...prev, nome };
      if (!slugManual) next.slug = slugify(nome);
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!podeSalvar) {
      setErro("Preencha os campos obrigatórios.");
      return;
    }

    try {
      setSalvando(true);
      const camisetaOpcoes = form.camisetaOpcoesTexto
        .split(/\r?\n/g)
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        nome: form.nome,
        slug: form.slug,
        descricao: form.descricao?.trim() ? form.descricao : null,
        dataInicio: form.dataInicio,
        dataFim: form.dataFim,
        local: form.local,
        esporteId: form.esporteId,
        bannerUrl: form.bannerUrl?.trim() ? form.bannerUrl : null,
        logoUrl: form.logoUrl?.trim() ? form.logoUrl : null,
        templateUrl: form.templateUrl?.trim() ? form.templateUrl : null,
        templateInscricaoUrl: form.templateInscricaoUrl?.trim() ? form.templateInscricaoUrl : null,
        status: form.status,
        modeloTorneio: form.modeloTorneio,
        superCampeonato: form.modeloTorneio === "SUPERCAMPEONATO",
        superCampeonatoFormato: form.superCampeonatoFormato,
        cardApenasComFotos: form.cardApenasComFotos,
        capitaesGerenciamJogos: form.capitaesGerenciamJogos,
        operacaoAoVivo: form.operacaoAoVivo,
        demo: form.demo,
        layoutCards: form.layoutCards,
        toleranciaAtrasoMin: form.toleranciaAtrasoMin,
        checkinModo: form.checkinModo,
        oculto: form.oculto,
        inscricaoComIa: form.inscricaoComIa,
        valorPrimeiraInscricao: form.valorPrimeiraInscricao?.trim() ? form.valorPrimeiraInscricao : null,
        valorInscricaoAdicional: form.valorInscricaoAdicional?.trim() ? form.valorInscricaoAdicional : null,
        pixChave: form.pixChave?.trim() ? form.pixChave : null,
        pixNome: form.pixNome?.trim() ? form.pixNome : null,
        pixCidade: form.pixCidade?.trim() ? form.pixCidade : null,
        camisetaOpcoes: camisetaOpcoes.length > 0 ? camisetaOpcoes : null,
        pointIdSede: form.pointIdSede || null,
      };

      const res = await fetch(`/api/v1/torneios/${slugAtual}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao salvar alterações");
      }

      const atualizado = (await res.json()) as Torneio;

      if (atualizado.slug !== slugAtual) {
        router.replace(`/admin/torneios/${atualizado.slug}/editar`);
      }

      setTorneio(atualizado);
      router.refresh();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvando(false);
    }
  }

  async function onExcluir() {
    setErro(null);
    const ok = window.confirm("Deseja excluir este torneio? Essa ação não pode ser desfeita.");
    if (!ok) return;

    try {
      setExcluindo(true);
      const res = await fetch(`/api/v1/torneios/${slugAtual}`, { method: "DELETE" });
      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao excluir torneio");
      }
      router.push("/admin/torneios");
      router.refresh();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setExcluindo(false);
    }
  }

  async function salvarGestaoAdministradores() {
    if (!gestao?.podeEditarPermissoes || !gestao.organizadorPrincipal) return;

    try {
      setSalvandoGestao(true);
      setErroGestao(null);
      const res = await fetch(`/api/v1/torneios/${slugAtual}/administradores`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizadorId: gestao.organizadorPrincipal.id,
          administradorIds: gestao.administradores.map((item) => item.id),
        }),
      });

      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao salvar administradores");
      }

      const atualizado = (await res.json()) as GestaoAdministradores;
      setGestao(atualizado);
      setOrganizadorBusca(atualizado.organizadorPrincipal?.nome ?? "");
      setAdminBusca("");
      setResultadosAdmin([]);
      setResultadosOrganizador([]);
    } catch (e: any) {
      setErroGestao(e?.message || "Erro inesperado");
    } finally {
      setSalvandoGestao(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[32px] font-bold leading-none text-ink sm:text-[40px]">Editar dados do torneio</h1>
          <p className="text-sm text-slate-600">Atualize informações básicas e status.</p>
        </div>
        {torneio && (
          <Link
            href={`/torneios/${torneio.slug}`}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-4 w-4" />
            Abrir público
          </Link>
        )}
      </div>

      {carregando && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 text-slate-600">Carregando…</div>
      )}

      {!carregando && !torneio && erro && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 text-red-600">{erro}</div>
      )}

      {!carregando && torneio && (
        <form onSubmit={onSubmit} className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 space-y-6">
          {erro && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}
          {bloqueioEstrutural ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Esporte, modelo e formato estrutural ficam bloqueados depois que o torneio sai de RASCUNHO.
            </div>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Nome *</label>
              <input
                value={form.nome}
                onChange={(e) => onChangeNome(e.target.value)}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Slug *</label>
              <input
                value={form.slug}
                onChange={(e) => {
                  setSlugManual(true);
                  setForm((prev) => ({ ...prev, slug: slugify(e.target.value) }));
                }}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Esporte *</label>
              <select
                value={form.esporteId}
                onChange={(e) => setForm((prev) => ({ ...prev, esporteId: e.target.value }))}
                disabled={bloqueioEstrutural}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                {esportes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Status *</label>
              <select
                value={form.status}
                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as Torneio["status"] }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="RASCUNHO">RASCUNHO</option>
                <option value="ABERTO">ABERTO</option>
                <option value="EM_ANDAMENTO">EM_ANDAMENTO</option>
                <option value="FINALIZADO">FINALIZADO</option>
                <option value="CANCELADO">CANCELADO</option>
              </select>
            </div>

            <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Modelo</label>
            <select
              value={form.modeloTorneio}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  modeloTorneio: e.target.value as Torneio["modeloTorneio"],
                  superCampeonato: e.target.value === "SUPERCAMPEONATO",
                }))
              }
              disabled={bloqueioEstrutural}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
            >
              <option value="NORMAL">Normal</option>
              <option value="SUPERCAMPEONATO">Super Campeonato</option>
            </select>
            <div className="text-xs text-slate-500">A classificação usa pontuação especial no Super Campeonato.</div>
          </div>

          {form.modeloTorneio === "SUPERCAMPEONATO" && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Formato do Super Campeonato</label>
              <select
                value={form.superCampeonatoFormato}
                onChange={(e) => setForm((prev) => ({ ...prev, superCampeonatoFormato: e.target.value as "2_SET_SUPER_TIE" | "1_SET" }))}
                disabled={bloqueioEstrutural}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="2_SET_SUPER_TIE">2 Sets + Super Tie</option>
                <option value="1_SET">1 Set</option>
              </select>
              <div className="text-xs text-slate-500">
                {form.superCampeonatoFormato === "2_SET_SUPER_TIE"
                  ? "3 pontos para vitória por 2-0, 2 pontos para vitória por 2-1, 1 ponto para derrota por 1-2."
                  : "3 pontos para vitória sem tie-break, 2 pontos para vitória com tie-break, 1 ponto para derrota com tie-break."}
              </div>
            </div>
          )}

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Valor 1ª inscrição (por atleta)</label>
              <input
                value={form.valorPrimeiraInscricao}
                onChange={(e) => setForm((prev) => ({ ...prev, valorPrimeiraInscricao: e.target.value }))}
                type="number"
                step="0.01"
                min="0"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Valor inscrição adicional (por atleta)</label>
              <input
                value={form.valorInscricaoAdicional}
                onChange={(e) => setForm((prev) => ({ ...prev, valorInscricaoAdicional: e.target.value }))}
                type="number"
                step="0.01"
                min="0"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Chave PIX</label>
              <input
                value={form.pixChave}
                onChange={(e) => setForm((prev) => ({ ...prev, pixChave: e.target.value }))}
                placeholder="CPF, email, telefone, EVP…"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Nome PIX</label>
              <input
                value={form.pixNome}
                onChange={(e) => setForm((prev) => ({ ...prev, pixNome: e.target.value }))}
                placeholder="Nome do recebedor"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Cidade PIX</label>
              <input
                value={form.pixCidade}
                onChange={(e) => setForm((prev) => ({ ...prev, pixCidade: e.target.value }))}
                placeholder="Ex: PORTO ALEGRE"
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-slate-700">Opções de camiseta (uma por linha)</label>
              <textarea
                value={form.camisetaOpcoesTexto}
                onChange={(e) => setForm((prev) => ({ ...prev, camisetaOpcoesTexto: e.target.value }))}
                rows={4}
                placeholder={"Ex:\nBaby Look M\nCamiseta M\nRegata G"}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Visibilidade</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.oculto)}
                  onChange={(e) => setForm((prev) => ({ ...prev, oculto: e.target.checked }))}
                />
                Oculto (não aparece para usuários)
              </label>
              <div className="text-xs text-slate-500">Quando marcado, o torneio não aparece no site público.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Inscrição com IA</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.inscricaoComIa)}
                  onChange={(e) => setForm((prev) => ({ ...prev, inscricaoComIa: e.target.checked }))}
                />
                Habilitar atendimento virtual com IA neste torneio
              </label>
              <div className="text-xs text-slate-500">Controla a exibição do chat público e se o agente pode atender inscrições deste torneio.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Operação ao vivo</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.operacaoAoVivo)}
                  onChange={(e) => setForm((prev) => ({ ...prev, operacaoAoVivo: e.target.checked }))}
                />
                Habilitar operação ao vivo com chamadas por voz
              </label>
              <div className="text-xs text-slate-500">Fila automática por quadra, tela da quadra no celular e telão que anuncia os jogos. Para torneios de um dia; o supercampeonato não usa.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Torneio de demonstração</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={Boolean(form.demo)} onChange={(e) => setForm((prev) => ({ ...prev, demo: e.target.checked }))} />
                Torneio demo (atletas fictícios)
              </label>
              <div className="text-xs text-slate-500">Mesmo oculto, as páginas públicas de ao vivo e painel de quadras abrem para a demonstração.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Jogos pelo app</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.capitaesGerenciamJogos)}
                  onChange={(e) => setForm((prev) => ({ ...prev, capitaesGerenciamJogos: e.target.checked }))}
                />
                {form.modeloTorneio === "SUPERCAMPEONATO" ? "Atletas agendam o jogo e informam o placar pelo app" : "Atletas informam o placar pelo app"}
              </label>
              <div className="text-xs text-slate-500">{form.modeloTorneio === "SUPERCAMPEONATO"
                ? "Qualquer atleta do jogo define data, hora e arena e informa o placar, que já vale como oficial."
                : "Qualquer atleta do jogo informa o placar, que já vale como oficial. Data e horário só a organização altera."}</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Card dos jogos</label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.cardApenasComFotos)}
                  onChange={(e) => setForm((prev) => ({ ...prev, cardApenasComFotos: e.target.checked }))}
                />
                Card apenas com fotos
              </label>
              <div className="text-xs text-slate-500">Quando marcado, o card do jogo não mostra categoria, data nem arena.</div>
            </div>

            <div className="space-y-2">
              <label htmlFor="layoutCards" className="text-sm font-medium text-slate-700">Modelo dos cards de divulgação</label>
              <select
                id="layoutCards"
                value={form.layoutCards ?? "CLASSICO"}
                onChange={(e) => setForm((prev) => ({ ...prev, layoutCards: e.target.value === "NOVO" ? "NOVO" : "CLASSICO" }))}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-300 focus:ring-2 focus:ring-slate-900/10"
              >
                <option value="CLASSICO">Clássico — modelo atual</option>
                <option value="NOVO">Novo — duplas em blocos, horário em destaque</option>
              </select>
              <div className="text-xs text-slate-500">Vale para os cards de jogo e de inscrição deste torneio.</div>
            </div>

            <div className="space-y-2">
              <label htmlFor="toleranciaAtrasoMin" className="text-sm font-medium text-slate-700">Tolerância de atraso (minutos)</label>
              <input
                id="toleranciaAtrasoMin"
                type="number"
                min={0}
                max={120}
                value={form.toleranciaAtrasoMin ?? 15}
                onChange={(e) => setForm((prev) => ({ ...prev, toleranciaAtrasoMin: Number(e.target.value) }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-300 focus:ring-2 focus:ring-slate-900/10"
              />
              <div className="text-xs text-slate-500">Conta a partir da chamada do jogo para a quadra. Ao estourar, o sistema só sugere W.O.</div>
            </div>

            <div className="space-y-2">
              <label htmlFor="checkinModo" className="text-sm font-medium text-slate-700">Check-in do atleta</label>
              <select
                id="checkinModo"
                value={form.checkinModo ?? "AMBOS"}
                onChange={(e) => setForm((prev) => ({ ...prev, checkinModo: e.target.value as "QR" | "BOTAO" | "AMBOS" }))}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-300 focus:ring-2 focus:ring-slate-900/10"
              >
                <option value="AMBOS">QR da entrada ou botão no app</option>
                <option value="QR">Só pelo QR da entrada</option>
                <option value="BOTAO">Só pelo botão no app</option>
              </select>
              <div className="text-xs text-slate-500">Vale para o check-in feito pelo próprio atleta. O árbitro sempre pode marcar presença na lista de chamada.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Local *</label>
              <input
                value={form.local}
                onChange={(e) => setForm((prev) => ({ ...prev, local: e.target.value }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="pointIdSede" className="text-sm font-medium text-slate-700">Arena sede (Play na Quadra)</label>
              <select
                id="pointIdSede"
                value={form.pointIdSede}
                onChange={(e) => setForm((prev) => ({ ...prev, pointIdSede: e.target.value }))}
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-300 focus:ring-2 focus:ring-slate-900/10"
              >
                <option value="">Nenhuma</option>
                {form.pointIdSede && !arenasPlay.some((a) => a.pointId === form.pointIdSede) ? (
                  <option value={form.pointIdSede}>Arena atual (inativa)</option>
                ) : null}
                {arenasPlay.map((a) => (
                  <option key={a.pointId} value={a.pointId}>
                    {a.nome}
                  </option>
                ))}
              </select>
              <div className="text-xs text-slate-500">A arena sede vê o torneio no Play na Quadra e pode gerar as comandas das inscrições.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Data início *</label>
              <input
                type="date"
                value={form.dataInicio}
                onChange={(e) => setForm((prev) => ({ ...prev, dataInicio: e.target.value }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Data fim *</label>
              <input
                type="date"
                value={form.dataFim}
                onChange={(e) => setForm((prev) => ({ ...prev, dataFim: e.target.value }))}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Descrição</label>
            <textarea
              value={form.descricao}
              onChange={(e) => setForm((prev) => ({ ...prev, descricao: e.target.value }))}
              rows={5}
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          {torneio?.fundoLigaUrl && (
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${torneio.fundoLigaUrl}?tipo=capa`} alt="Capa automática da etapa" className="aspect-video w-full rounded-lg sm:w-64" />
              <p className="text-sm text-slate-600">
                <strong className="block text-slate-900">Esta etapa já tem capa, logo e cards da Liga.</strong>
                Deixe os campos abaixo vazios para usar esta arte, que acompanha a data e a arena. Uma imagem enviada aqui fica no lugar dela.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="space-y-2">
              <ImageUpload
                label="Banner do Torneio"
                value={form.bannerUrl}
                onChange={(url) => setForm((prev) => ({ ...prev, bannerUrl: url }))}
              folder="campeonatos/banners"
            />
            <p className="text-xs text-slate-500">Recomendado: 1920x480px (4:1). As laterais serão cortadas no mobile.</p>
          </div>
          <div className="space-y-2">
            <ImageUpload
              label="Logo do Torneio"
              value={form.logoUrl}
              onChange={(url) => setForm((prev) => ({ ...prev, logoUrl: url }))}
              folder="campeonatos/logos"
            />
            <p className="text-xs text-slate-500">Recomendado: 500x500px (Quadrado/Círculo)</p>
          </div>
          <div className="space-y-2">
            <ImageUpload
              label="Template dos Cards de Jogos"
              value={form.templateUrl}
              onChange={(url) => setForm((prev) => ({ ...prev, templateUrl: url }))}
              folder="campeonatos/templates"
            />
            <p className="text-xs text-slate-500">Recomendado: 1080x1350px (4:5) ou 1080x1080px (1:1)</p>
          </div>
          <div className="space-y-2">
            <ImageUpload
              label="Template dos Cards de Inscrição"
              value={form.templateInscricaoUrl}
              onChange={(url) => setForm((prev) => ({ ...prev, templateInscricaoUrl: url }))}
              folder="campeonatos/templates"
            />
            <p className="text-xs text-slate-500">Usado no card de dupla confirmada e demais cards de inscrição.</p>
          </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Administracao do torneio</h2>
                <p className="text-xs text-slate-500">
                  O organizador principal e os administradores adicionais so acessam este torneio.
                </p>
              </div>
              {gestao && !gestao.podeEditarPermissoes ? (
                <div className="text-xs font-medium text-slate-500">Somente admin global altera permissoes</div>
              ) : null}
            </div>

            {erroGestao ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroGestao}</div>
            ) : null}

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Organizador principal</label>
              <input
                value={organizadorBusca}
                disabled={!gestao?.podeEditarPermissoes}
                onChange={(e) => setOrganizadorBusca(e.target.value)}
                placeholder="Buscar por nome, email ou telefone"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 disabled:bg-slate-100"
              />
              {buscandoUsuarios === "organizador" ? <div className="text-xs text-slate-500">Buscando...</div> : null}
              {gestao?.organizadorPrincipal ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3">
                  <div className="text-sm font-semibold text-slate-900">{gestao.organizadorPrincipal.nome}</div>
                  <div className="text-xs text-slate-600">
                    {gestao.organizadorPrincipal.email} · {gestao.organizadorPrincipal.perfil}
                  </div>
                </div>
              ) : null}
              {gestao?.podeEditarPermissoes && resultadosOrganizador.length > 0 ? (
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                  {resultadosOrganizador.map((usuario) => (
                    <button
                      key={usuario.id}
                      type="button"
                      onClick={() => {
                        setGestao((prev) =>
                          prev
                            ? {
                                ...prev,
                                organizadorPrincipal: usuario,
                                administradores: prev.administradores.filter((item) => item.id !== usuario.id),
                              }
                            : prev
                        );
                        setOrganizadorBusca(usuario.nome);
                        setResultadosOrganizador([]);
                      }}
                      className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="text-sm font-semibold text-slate-900">{usuario.nome}</div>
                      <div className="text-xs text-slate-500">
                        {usuario.email} · {usuario.perfil}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Administradores adicionais</label>
              <input
                value={adminBusca}
                disabled={!gestao?.podeEditarPermissoes}
                onChange={(e) => setAdminBusca(e.target.value)}
                placeholder="Buscar administradores adicionais"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 disabled:bg-slate-100"
              />
              {buscandoUsuarios === "admin" ? <div className="text-xs text-slate-500">Buscando...</div> : null}
              {gestao?.administradores.length ? (
                <div className="space-y-2">
                  {gestao.administradores.map((usuario) => (
                    <div key={usuario.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{usuario.nome}</div>
                        <div className="text-xs text-slate-500">
                          {usuario.email} · {usuario.perfil}
                        </div>
                      </div>
                      {gestao.podeEditarPermissoes ? (
                        <button
                          type="button"
                          onClick={() =>
                            setGestao((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    administradores: prev.administradores.filter((item) => item.id !== usuario.id),
                                  }
                                : prev
                            )
                          }
                          className="rounded-md border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Remover
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">Nenhum administrador adicional vinculado.</div>
              )}
              {gestao?.podeEditarPermissoes && resultadosAdmin.length > 0 ? (
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                  {resultadosAdmin.map((usuario) => {
                    const jaSelecionado =
                      gestao.organizadorPrincipal?.id === usuario.id || gestao.administradores.some((item) => item.id === usuario.id);
                    if (jaSelecionado) return null;
                    return (
                      <button
                        key={usuario.id}
                        type="button"
                        onClick={() => {
                          setGestao((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  administradores: [...prev.administradores, usuario].sort((a, b) => a.nome.localeCompare(b.nome)),
                                }
                              : prev
                          );
                          setAdminBusca("");
                          setResultadosAdmin([]);
                        }}
                        className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-50"
                      >
                        <div className="text-sm font-semibold text-slate-900">{usuario.nome}</div>
                        <div className="text-xs text-slate-500">
                          {usuario.email} · {usuario.perfil}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {gestao?.podeEditarPermissoes ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void salvarGestaoAdministradores()}
                  disabled={!gestao.organizadorPrincipal || salvandoGestao}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {salvandoGestao ? "Salvando permissoes..." : "Salvar administradores"}
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onExcluir}
              disabled={excluindo}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {excluindo ? "Excluindo…" : "Excluir"}
            </button>

            <button
              type="submit"
              disabled={!podeSalvar || salvando}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {salvando ? "Salvando…" : "Salvar alterações"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
