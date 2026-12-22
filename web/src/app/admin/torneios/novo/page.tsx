"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import { ImageUpload } from "@/components/ui/image-upload";

type Esporte = {
  id: string;
  nome: string;
  slug: string;
};

type CriarTorneioPayload = {
  nome: string;
  slug: string;
  descricao?: string;
  dataInicio: string;
  dataFim: string;
  local: string;
  esporteId: string;
  modeloTorneio?: "NORMAL" | "SUPERCAMPEONATO";
  superCampeonato?: boolean;
  superCampeonatoFormato?: "2_SET_SUPER_TIE" | "1_SET";
  cardApenasComFotos?: boolean;
  capitaesGerenciamJogos?: boolean;
  operacaoAoVivo?: boolean;
  layoutCards?: "NOVO" | "CLASSICO";
  toleranciaAtrasoMin?: number;
  checkinModo?: "QR" | "BOTAO" | "AMBOS";
  oculto?: boolean;
  inscricaoComIa?: boolean;
  valorPrimeiraInscricao?: string | null;
  valorInscricaoAdicional?: string | null;
  pixChave?: string | null;
  pixNome?: string | null;
  pixCidade?: string | null;
  camisetaOpcoes?: string[] | null;
  bannerUrl?: string;
  logoUrl?: string;
  templateUrl?: string;
  templateInscricaoUrl?: string;
  organizadorId?: string;
  administradorIds?: string[];
};

type TorneioForm = Omit<CriarTorneioPayload, "camisetaOpcoes"> & { camisetaOpcoesTexto: string };

type SessionUser = {
  id: string;
  nome: string;
  email: string;
  perfil: "ADMIN" | "ORGANIZADOR" | "ATLETA";
};

type UsuarioGestao = {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  perfil: "ADMIN" | "ORGANIZADOR" | "ATLETA";
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export default function AdminNovoTorneioPage() {
  const router = useRouter();
  const [esportes, setEsportes] = useState<Esporte[]>([]);
  const [usuarioAtual, setUsuarioAtual] = useState<SessionUser | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [slugManual, setSlugManual] = useState(false);
  const [organizadorBusca, setOrganizadorBusca] = useState("");
  const [organizadorSelecionado, setOrganizadorSelecionado] = useState<UsuarioGestao | null>(null);
  const [resultadosOrganizador, setResultadosOrganizador] = useState<UsuarioGestao[]>([]);
  const [adminBusca, setAdminBusca] = useState("");
  const [administradoresSelecionados, setAdministradoresSelecionados] = useState<UsuarioGestao[]>([]);
  const [resultadosAdmin, setResultadosAdmin] = useState<UsuarioGestao[]>([]);
  const [buscandoOrganizador, setBuscandoOrganizador] = useState(false);
  const [buscandoAdmin, setBuscandoAdmin] = useState(false);
  const [form, setForm] = useState<TorneioForm>({
    nome: "",
    slug: "",
    descricao: "",
    dataInicio: "",
    dataFim: "",
    local: "",
    esporteId: "",
    modeloTorneio: "NORMAL",
    superCampeonato: false,
    superCampeonatoFormato: "2_SET_SUPER_TIE",
    cardApenasComFotos: false,
    capitaesGerenciamJogos: false,
    operacaoAoVivo: false,
    layoutCards: "CLASSICO",
    toleranciaAtrasoMin: 15,
    checkinModo: "AMBOS",
    oculto: false,
    inscricaoComIa: false,
    valorPrimeiraInscricao: "",
    valorInscricaoAdicional: "",
    pixChave: "",
    pixNome: "",
    pixCidade: "",
    camisetaOpcoesTexto: "",
    bannerUrl: "",
    logoUrl: "",
    templateUrl: "",
    templateInscricaoUrl: "",
  });

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        setCarregando(true);
        const [resEsportes, resMe] = await Promise.all([
          fetch("/api/v1/esportes", { cache: "no-store" }),
          fetch("/api/v1/auth/me", { cache: "no-store" }),
        ]);
        if (!resEsportes.ok) throw new Error("Falha ao carregar esportes");
        if (!resMe.ok) throw new Error("Falha ao carregar sessão");
        const dados = (await resEsportes.json()) as Esporte[];
        const sessao = (await resMe.json()) as { user: SessionUser };
        if (!ativo) return;
        setEsportes(dados);
        setUsuarioAtual(sessao.user);
        setForm((prev) => ({
          ...prev,
          esporteId: prev.esporteId || dados.find((e) => e.slug === "beach-tennis")?.id || dados[0]?.id || "",
        }));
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
  }, []);

  const podeEditarPermissoes = usuarioAtual?.perfil === "ADMIN";

  useEffect(() => {
    if (!podeEditarPermissoes) {
      setOrganizadorSelecionado(null);
      setOrganizadorBusca("");
      setResultadosOrganizador([]);
      setBuscandoOrganizador(false);
      return;
    }

    const q = organizadorBusca.trim();
    if (q.length < 2) {
      setResultadosOrganizador([]);
      setBuscandoOrganizador(false);
      return;
    }

    let ativo = true;
    const timer = window.setTimeout(async () => {
      try {
        setBuscandoOrganizador(true);
        const res = await fetch(`/api/v1/usuarios?q=${encodeURIComponent(q)}&perfis=ADMIN,ORGANIZADOR&limit=8`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Falha ao buscar organizadores");
        const lista = (await res.json()) as UsuarioGestao[];
        if (ativo) {
          setResultadosOrganizador(lista);
        }
      } catch (e: any) {
        if (ativo) setErro(e?.message || "Erro ao buscar organizadores");
      } finally {
        if (ativo) setBuscandoOrganizador(false);
      }
    }, 250);

    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [organizadorBusca, podeEditarPermissoes]);

  useEffect(() => {
    if (!podeEditarPermissoes) {
      setAdministradoresSelecionados([]);
      setAdminBusca("");
      setResultadosAdmin([]);
      setBuscandoAdmin(false);
      return;
    }

    const q = adminBusca.trim();
    if (q.length < 2) {
      setResultadosAdmin([]);
      setBuscandoAdmin(false);
      return;
    }

    let ativo = true;
    const timer = window.setTimeout(async () => {
      try {
        setBuscandoAdmin(true);
        const res = await fetch(`/api/v1/usuarios?q=${encodeURIComponent(q)}&perfis=ADMIN,ORGANIZADOR&limit=8`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Falha ao buscar administradores");
        const lista = (await res.json()) as UsuarioGestao[];
        if (ativo) {
          setResultadosAdmin(lista);
        }
      } catch (e: any) {
        if (ativo) setErro(e?.message || "Erro ao buscar administradores");
      } finally {
        if (ativo) setBuscandoAdmin(false);
      }
    }, 250);

    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [adminBusca, podeEditarPermissoes]);

  const podeSalvar = useMemo(() => {
    return Boolean(form.nome && form.slug && form.dataInicio && form.dataFim && form.local && form.esporteId);
  }, [form]);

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
      const payload: CriarTorneioPayload = {
        nome: form.nome,
        slug: form.slug,
        descricao: form.descricao?.trim() ? form.descricao : undefined,
        dataInicio: form.dataInicio,
        dataFim: form.dataFim,
        local: form.local,
        esporteId: form.esporteId,
        modeloTorneio: form.modeloTorneio,
        superCampeonato: form.modeloTorneio === "SUPERCAMPEONATO",
        superCampeonatoFormato: form.superCampeonatoFormato,
        cardApenasComFotos: form.cardApenasComFotos,
        capitaesGerenciamJogos: form.capitaesGerenciamJogos,
        operacaoAoVivo: form.operacaoAoVivo,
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
        bannerUrl: form.bannerUrl?.trim() ? form.bannerUrl : undefined,
        logoUrl: form.logoUrl?.trim() ? form.logoUrl : undefined,
        templateUrl: form.templateUrl?.trim() ? form.templateUrl : undefined,
        templateInscricaoUrl: form.templateInscricaoUrl?.trim() ? form.templateInscricaoUrl : undefined,
        organizadorId: podeEditarPermissoes ? organizadorSelecionado?.id : undefined,
        administradorIds: podeEditarPermissoes ? administradoresSelecionados.map((usuario) => usuario.id) : undefined,
      };

      const res = await fetch("/api/v1/torneios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao criar torneio");
      }

      const novo = (await res.json()) as { slug: string };
      router.push(`/admin/torneios/${novo.slug}`);
      router.refresh();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvando(false);
    }
  }

  function onChangeNome(nome: string) {
    setForm((prev) => {
      const next = { ...prev, nome };
      if (!slugManual) next.slug = slugify(nome);
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-600">
          </div>
          <h1 className="font-display text-[32px] font-bold leading-none text-ink sm:text-[40px]">Novo torneio</h1>
          <p className="text-sm text-slate-600">Cadastre as informações básicas do evento.</p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 space-y-6">
        {erro && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Nome *</label>
            <input
              value={form.nome}
              onChange={(e) => onChangeNome(e.target.value)}
              placeholder="Ex: Brasileirão - 8ª Temporada"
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
              placeholder="brasileirao-8a-temporada"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Esporte *</label>
            <select
              value={form.esporteId}
              disabled={carregando}
              onChange={(e) => setForm((prev) => ({ ...prev, esporteId: e.target.value }))}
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
            <label className="text-sm font-medium text-slate-700">Local *</label>
            <input
              value={form.local}
              onChange={(e) => setForm((prev) => ({ ...prev, local: e.target.value }))}
              placeholder="Ex: Arena Beach Club - São Paulo"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Modelo</label>
            <select
              value={form.modeloTorneio}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  modeloTorneio: e.target.value as "NORMAL" | "SUPERCAMPEONATO",
                  superCampeonato: e.target.value === "SUPERCAMPEONATO",
                }))
              }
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
              value={form.valorPrimeiraInscricao ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, valorPrimeiraInscricao: e.target.value }))}
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Valor inscrição adicional (por atleta)</label>
            <input
              value={form.valorInscricaoAdicional ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, valorInscricaoAdicional: e.target.value }))}
              type="number"
              step="0.01"
              min="0"
              placeholder="0,00"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Chave PIX</label>
            <input
              value={form.pixChave ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, pixChave: e.target.value }))}
              placeholder="CPF, email, telefone, EVP…"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Nome PIX</label>
            <input
              value={form.pixNome ?? ""}
              onChange={(e) => setForm((prev) => ({ ...prev, pixNome: e.target.value }))}
              placeholder="Nome do recebedor"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Cidade PIX</label>
            <input
              value={form.pixCidade ?? ""}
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
            <div className="text-xs text-slate-500">Use enquanto organiza o evento. Depois é só desmarcar.</div>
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
            <div className="text-xs text-slate-500">Quando marcado, o torneio pode aparecer no fluxo do agente e exibe o chat público de inscrição no site.</div>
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
            placeholder="Texto institucional do torneio…"
            className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
          />
        </div>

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
            <p className="text-xs text-slate-500">Usado nos cards de dupla confirmada. Mesmo formato recomendado do template dos jogos.</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Organizador principal</h2>
            <p className="text-xs text-slate-500">
              {podeEditarPermissoes
                ? "Esse usuario passa a administrar este torneio. Se nao selecionar ninguem, o torneio fica com o usuario que criou."
                : "Como organizador, este torneio sera criado em seu nome. Administradores adicionais podem ser definidos depois por um admin global."}
            </p>
          </div>

          <div className="space-y-2">
            <input
              value={organizadorBusca}
              disabled={!podeEditarPermissoes}
              onChange={(e) => setOrganizadorBusca(e.target.value)}
              placeholder="Buscar por nome, email ou telefone"
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 disabled:bg-slate-100"
            />
            {buscandoOrganizador ? <div className="text-xs text-slate-500">Buscando...</div> : null}
            {organizadorSelecionado ? (
              <div className="flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{organizadorSelecionado.nome}</div>
                  <div className="text-xs text-slate-600">
                    {organizadorSelecionado.email} · {organizadorSelecionado.perfil}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOrganizadorSelecionado(null);
                    setOrganizadorBusca("");
                    setResultadosOrganizador([]);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Limpar
                </button>
              </div>
            ) : null}
            {resultadosOrganizador.length > 0 ? (
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                {resultadosOrganizador.map((usuario) => (
                  <button
                    key={usuario.id}
                    type="button"
                    onClick={() => {
                      setOrganizadorSelecionado(usuario);
                      setAdministradoresSelecionados((prev) => prev.filter((item) => item.id !== usuario.id));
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

          {podeEditarPermissoes ? (
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Administradores adicionais</label>
              <input
                value={adminBusca}
                onChange={(e) => setAdminBusca(e.target.value)}
                placeholder="Buscar administradores adicionais"
                className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
              {buscandoAdmin ? <div className="text-xs text-slate-500">Buscando...</div> : null}
              {administradoresSelecionados.length > 0 ? (
                <div className="space-y-2">
                  {administradoresSelecionados.map((usuario) => (
                    <div key={usuario.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{usuario.nome}</div>
                        <div className="text-xs text-slate-500">
                          {usuario.email} · {usuario.perfil}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAdministradoresSelecionados((prev) => prev.filter((item) => item.id !== usuario.id))
                        }
                        className="rounded-md border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">Nenhum administrador adicional selecionado.</div>
              )}
              {resultadosAdmin.length > 0 ? (
                <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                  {resultadosAdmin.map((usuario) => {
                    const jaSelecionado =
                      organizadorSelecionado?.id === usuario.id || administradoresSelecionados.some((item) => item.id === usuario.id);
                    if (jaSelecionado) return null;

                    return (
                      <button
                        key={usuario.id}
                        type="button"
                        onClick={() => {
                          setAdministradoresSelecionados((prev) => [...prev, usuario].sort((a, b) => a.nome.localeCompare(b.nome)));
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
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            href="/admin/torneios"
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={!podeSalvar || salvando}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {salvando ? "Salvando…" : "Criar torneio"}
          </button>
        </div>
      </form>
    </div>
  );
}
