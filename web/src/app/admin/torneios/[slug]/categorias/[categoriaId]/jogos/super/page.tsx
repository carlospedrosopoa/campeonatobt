﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Banknote, Calendar, Clock, Crown, FileText, Gamepad2, ImageIcon, Info, MapPin, Network, Pencil, Save, Settings, Smartphone, Swords, Trophy, Trash2, X } from "lucide-react";
import { CategoriaHeader } from "@/components/admin/categoria-header";
import { gerarCardPartidaAdmin, gerarCardProgramacaoAdmin } from "@/lib/match-card-client";
import { abrirTabelaJogosPdfPorChaves } from "@/lib/jogos-tabela-pdf-client";
import { exportarPlanilhaContingenciaCategoria } from "@/lib/jogos-contingencia-excel-client";
import { isRegrasBeachTennisSets, isRegrasVoleiSets, obterRegrasPartidaEfetivas, type RegrasPartidaConfig, type RegrasPartidaPorFase } from "@/lib/regras-partida";
import { PartidaHeadToHeadButton } from "@/components/admin/PartidaHeadToHeadButton";
import { NomeEquipeComSobrenome } from "@/lib/nome-atleta";

type Categoria = {
  id: string;
  torneioId: string;
  nome: string;
  genero: "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
  valorInscricao: string | null;
  vagasMaximas: number | null;
  dataHorario?: string | null;
};

type CategoriaConfig = {
  versao: 1;
  formato: "GRUPOS" | "MATA_MATA" | "LIGA";
  tipoParticipacao?: "DUPLAS" | "SIMPLES";
  grupos?: { modo: "AUTO" | "MANUAL"; tamanhoAlvo: number; quantidade?: number };
  classificacao?: { porGrupo: number; melhoresTerceiros?: number };
  fase2?: { habilitada: boolean; temFinal: boolean; disputaTerceiroLugar?: boolean };
  mataMata?: {
    estrutura: "PADRAO" | "SUPER_CAMPEONATO_6" | "GRUPOS_6_MELHORES_PRIMEIROS_BYE" | "GRUPOS_8_CRUZAMENTO_PADRAO" | "GRUPOS_10_CRUZAMENTO_PADRAO";
    quantidadeClassificados?: number;
    habilitarReseed?: boolean;
  };
  regrasPartida?: RegrasPartidaConfig;
  regrasPartidaPorFase?: RegrasPartidaPorFase;
};

type GrupoClassificacao = {
  grupoId: string;
  grupoNome: string;
  equipes: {
    equipeId: string;
    equipeNome?: string;
    pontos: number;
    jogosJogados: number;
    jogosAnulados?: number;
    jogosVencidos: number;
    jogosPerdidos: number;
    saldoGames: number;
    gamesPro?: number;
    setsPro?: number;
  }[];
};

type Partida = {
  id: string;
  fase: string;
  status: string;
  rodadaId: string | null;
  rodadaNome: string | null;
  rodadaNumero: number | null;
  grupoId: string | null;
  grupoNome: string | null;
  arenaId?: string | null;
  arenaNome?: string | null;
  arenaLogoUrl?: string | null;
  quadra?: string | null;
  dataHorario?: string | null;
  dataLimite?: string | null;
  fotoUrl?: string | null;
  transmissaoUrl?: string | null;
  equipeAId: string;
  equipeANome: string | null;
  equipeAAtletas?: { id: string; nome: string; fotoUrl?: string | null }[];
  equipeBId: string;
  equipeBNome: string | null;
  equipeBAtletas?: { id: string; nome: string; fotoUrl?: string | null }[];
  vencedorId: string | null;
  placarA: number;
  placarB: number;
  detalhesPlacar: { set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[] | null;
};

type ResultadoFinal = { campeao: string; vice: string } | null;

type Inscricao = { status: string; equipe: { id: string; nome: string | null } };
type Arena = { id: string; nome: string; logoUrl?: string | null };

function ordinalRodada(n: number) {
  return `${n}ª Rodada`;
}

const getStatusBadge = (status: string, dataHorario?: string | null) => {
  if (status === "AGENDADA" && !dataHorario) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-50 text-amber-700 border-amber-100">
        A definir
      </span>
    );
  }
  const styles: Record<string, string> = {
    AGENDADA: "bg-blue-50 text-blue-700 border-blue-100",
    FINALIZADA: "bg-green-50 text-green-700 border-green-100",
    WO: "bg-red-50 text-red-700 border-red-100",
    CANCELADA: "bg-slate-100 text-slate-500 border-slate-200",
  };
  const className = styles[status] || "bg-slate-50 text-slate-600 border-slate-100";
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${className}`}>
      {status === "CANCELADA" ? "ANULADA" : status}
    </span>
  );
};

function labelFasePartida(fase?: string | null) {
  if (fase === "TERCEIRO_LUGAR") return "3º lugar";
  if (fase === "FINAL") return "Final";
  if (fase === "SEMI") return "Semifinal";
  if (fase === "QUARTAS") return "Quartas";
  if (fase === "OITAVAS") return "Oitavas";
  return "Grupo";
}

function ordemFaseDecisiva(fase?: string | null) {
  if (fase === "FINAL") return 0;
  if (fase === "TERCEIRO_LUGAR") return 1;
  return 99;
}

const REGRA_JOGO_VOLEI_PRAIA = "VOLEI_3_21";
const REGRAS_VOLEI_PRAIA = ["VOLEI_3_21", "VOLEI_1_21"];

function normalizarTexto(value?: string | null) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isEsporteVoleiPraia(esporteNome?: string | null) {
  const normalizado = normalizarTexto(esporteNome);
  return normalizado.includes("volei de praia") || normalizado.includes("beach volleyball");
}

function getRegraJogoValue(regras?: CategoriaConfig["regrasPartida"]) {
  if (isRegrasVoleiSets(regras)) {
    if (regras.melhorDe === 1) return "VOLEI_1_21";
    if (regras.melhorDe === 5) return "VOLEI_5_25";
    if (regras.pontosPorSet === 21) return "VOLEI_3_21";
    return "VOLEI_3_25";
  }
  if (regras?.melhorDe === 3 && regras?.superTiebreakDecisivo?.habilitado) {
    if (regras?.gamesPorSet === 4 && regras?.tiebreak?.habilitado && regras?.tiebreak?.em === 3) return "2SETS_4_TB3x3_SUPER10";
    return "2SETS_SUPER10";
  }
  if (regras?.melhorDe === 1 && regras?.gamesPorSet === 6 && regras?.tiebreak?.habilitado === false) return "1SET_6_SEM_TB";
  if (regras?.melhorDe === 1 && regras?.gamesPorSet === 5 && regras?.tiebreak?.habilitado === false) return "1SET_5_SEM_TB";
  return "1SET_6_TB";
}

function buildRegrasPartidaPreset(valor: string): RegrasPartidaConfig {
  if (valor === "VOLEI_5_25") {
    return {
      tipo: "VOLEI_SETS",
      melhorDe: 5,
      pontosPorSet: 25,
      tieBreakDecisivo: { habilitado: true, ate: 15, diffMin: 2 },
      diffMin: 2,
    };
  }
  if (valor === "VOLEI_1_21") {
    return {
      tipo: "VOLEI_SETS",
      melhorDe: 1,
      pontosPorSet: 21,
      tieBreakDecisivo: { habilitado: false, ate: 15, diffMin: 2 },
      diffMin: 2,
    };
  }
  if (valor === "VOLEI_3_21") {
    return {
      tipo: "VOLEI_SETS",
      melhorDe: 3,
      pontosPorSet: 21,
      tieBreakDecisivo: { habilitado: true, ate: 15, diffMin: 2 },
      diffMin: 2,
    };
  }
  if (valor === "VOLEI_3_25") {
    return {
      tipo: "VOLEI_SETS",
      melhorDe: 3,
      pontosPorSet: 25,
      tieBreakDecisivo: { habilitado: true, ate: 15, diffMin: 2 },
      diffMin: 2,
    };
  }
  if (valor === "2SETS_4_TB3x3_SUPER10") {
    return {
      tipo: "BT_SETS",
      melhorDe: 3,
      gamesPorSet: 4,
      tiebreak: { habilitado: true, em: 3, ate: 5, diffMin: 2 },
      superTiebreakDecisivo: { habilitado: true, ate: 10, diffMin: 2 },
      incluirSuperTieEmGames: false,
    };
  }
  if (valor === "2SETS_SUPER10") {
    return {
      tipo: "BT_SETS",
      melhorDe: 3,
      gamesPorSet: 6,
      tiebreak: { habilitado: true, em: 6, ate: 7, diffMin: 2 },
      superTiebreakDecisivo: { habilitado: true, ate: 10, diffMin: 2 },
      incluirSuperTieEmGames: false,
    };
  }
  if (valor === "1SET_6_SEM_TB") {
    return {
      tipo: "BT_SETS",
      melhorDe: 1,
      gamesPorSet: 6,
      tiebreak: { habilitado: false, em: 6, ate: 0, diffMin: 2 },
      superTiebreakDecisivo: { habilitado: false, ate: 10, diffMin: 2 },
      incluirSuperTieEmGames: false,
    };
  }
  if (valor === "1SET_5_SEM_TB") {
    return {
      tipo: "BT_SETS",
      melhorDe: 1,
      gamesPorSet: 5,
      tiebreak: { habilitado: false, em: 5, ate: 0, diffMin: 2 },
      superTiebreakDecisivo: { habilitado: false, ate: 10, diffMin: 2 },
      incluirSuperTieEmGames: false,
    };
  }
  return {
    tipo: "BT_SETS",
    melhorDe: 1,
    gamesPorSet: 6,
    tiebreak: { habilitado: true, em: 6, ate: 7, diffMin: 2 },
    superTiebreakDecisivo: { habilitado: false, ate: 10, diffMin: 2 },
    incluirSuperTieEmGames: false,
  };
}

export default function AdminCategoriaJogosSuperPage() {
  const params = useParams<{ slug: string; categoriaId: string }>();
  const slug = params.slug;
  const categoriaId = params.categoriaId;
  const router = useRouter();
  const searchParams = useSearchParams();

  const [categoria, setCategoria] = useState<Categoria | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [categoriaDataHorario, setCategoriaDataHorario] = useState("");
  const [salvandoCategoriaDataHorario, setSalvandoCategoriaDataHorario] = useState(false);

  const [config, setConfig] = useState<CategoriaConfig | null>(null);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [gerandoGrupos, setGerandoGrupos] = useState(false);
  const [gerandoRodadasRestantes, setGerandoRodadasRestantes] = useState(false);
  const [aPartirDaRodada, setAPartirDaRodada] = useState<number>(2);
  const [abaAtiva, setAbaAtiva] = useState<"jogos" | "dinamica">("jogos");
  const [recalculando, setRecalculando] = useState(false);
  const [gerandoMataMata, setGerandoMataMata] = useState(false);
  const [gerandoProximaFase, setGerandoProximaFase] = useState(false);
  const [resetando, setResetando] = useState(false);

  const [classificacao, setClassificacao] = useState<GrupoClassificacao[]>([]);

  const [fase, setFase] = useState<"GRUPOS" | "OITAVAS" | "QUARTAS" | "SEMI" | "FINAL">("GRUPOS");
  const [partidas, setPartidas] = useState<Partida[]>([]);
  const [carregandoPartidas, setCarregandoPartidas] = useState(false);
  const [temResultadoGrupos, setTemResultadoGrupos] = useState(false);
  const [filtroAtletaId, setFiltroAtletaId] = useState("");

  const [resultadoFinal, setResultadoFinal] = useState<ResultadoFinal>(null);

  const [editPartidaId, setEditPartidaId] = useState<string | null>(null);
  const [editPartidaFase, setEditPartidaFase] = useState<string | null>(null);
  const [pendingOpenPartidaId, setPendingOpenPartidaId] = useState<string | null>(null);
  const [salvandoPartida, setSalvandoPartida] = useState(false);
  const [editConfrontoId, setEditConfrontoId] = useState<string | null>(null);
  const [salvandoConfronto, setSalvandoConfronto] = useState(false);
  const [equipes, setEquipes] = useState<{ id: string; nome: string }[]>([]);
  const [carregandoEquipes, setCarregandoEquipes] = useState(false);
  const [confrontoEquipeAId, setConfrontoEquipeAId] = useState("");
  const [confrontoEquipeBId, setConfrontoEquipeBId] = useState("");
  const [modoManutencaoConfronto, setModoManutencaoConfronto] = useState(false);
  const [editAgendamentoId, setEditAgendamentoId] = useState<string | null>(null);
  const [salvandoAgendamento, setSalvandoAgendamento] = useState(false);
  const [arenas, setArenas] = useState<Arena[]>([]);
  const [carregandoArenas, setCarregandoArenas] = useState(false);
  const [agendaArenaId, setAgendaArenaId] = useState("");
  const [agendaQuadra, setAgendaQuadra] = useState("");
  const [agendaDataHorario, setAgendaDataHorario] = useState("");
  const [agendaDataLimite, setAgendaDataLimite] = useState("");
  const [editRodadaId, setEditRodadaId] = useState<string | null>(null);
  const [rodadaDataLimite, setRodadaDataLimite] = useState("");
  const [salvandoRodada, setSalvandoRodada] = useState(false);
  const [torneioNome, setTorneioNome] = useState("Torneio");
  const [torneioEsporteNome, setTorneioEsporteNome] = useState<string | null>(null);
  const [torneioTemplateUrl, setTorneioTemplateUrl] = useState<string | null>(null);
  const [torneioBannerUrl, setTorneioBannerUrl] = useState<string | null>(null);
  const [torneioCardApenasComFotos, setTorneioCardApenasComFotos] = useState(false);
  const [torneioLayoutCards, setTorneioLayoutCards] = useState<string | null>(null);
  const [torneioSuperCampeonatoFormato, setTorneioSuperCampeonatoFormato] = useState<"2_SET_SUPER_TIE" | "1_SET">("2_SET_SUPER_TIE");
  const [gerandoRelatorioClassificacao, setGerandoRelatorioClassificacao] = useState(false);
  const [gerandoRelatorioJogos, setGerandoRelatorioJogos] = useState(false);
  const [gerandoPlanilhaContingencia, setGerandoPlanilhaContingencia] = useState(false);
  const [formPlacar, setFormPlacar] = useState({
    s1a: "",
    s1b: "",
    tb1a: "",
    tb1b: "",
    s2a: "",
    s2b: "",
    tb2a: "",
    tb2b: "",
    s3a: "",
    s3b: "",
  });

  const ehVoleiPraia = useMemo(() => isEsporteVoleiPraia(torneioEsporteNome), [torneioEsporteNome]);
  const regraJogoSelecionada = useMemo(
    () => (ehVoleiPraia && !REGRAS_VOLEI_PRAIA.includes(getRegraJogoValue(config?.regrasPartida)) ? REGRA_JOGO_VOLEI_PRAIA : getRegraJogoValue(config?.regrasPartida)),
    [ehVoleiPraia, config]
  );

  useEffect(() => {
    if (!ehVoleiPraia || !config) return;
    if (REGRAS_VOLEI_PRAIA.includes(getRegraJogoValue(config.regrasPartida))) return;
    setConfig((prev) => (prev ? { ...prev, regrasPartida: buildRegrasPartidaPreset(REGRA_JOGO_VOLEI_PRAIA) } : prev));
  }, [ehVoleiPraia, config]);

  async function carregarCategoria() {
    const resCat = await fetch(`/api/v1/torneios/${slug}/categorias`, { cache: "no-store" });
    if (!resCat.ok) {
      const msg = await resCat.json().catch(() => null);
      throw new Error(msg?.error || "Falha ao carregar categoria");
    }
    const cats = (await resCat.json()) as Categoria[];
    return cats.find((c) => c.id === categoriaId) ?? null;
  }

  async function carregarTorneio() {
    const res = await fetch(`/api/v1/torneios/${slug}`, { cache: "no-store" });
    if (!res.ok) return;
    const t = (await res.json()) as any;
    if (t?.nome) setTorneioNome(String(t.nome));
    setTorneioEsporteNome((t?.esporteNome as string | null | undefined) ?? null);
    setTorneioTemplateUrl((t?.templateUrl as string | null | undefined) ?? (t?.fundoLigaUrl as string | null | undefined) ?? null);
    setTorneioBannerUrl((t?.bannerUrl as string | null | undefined) ?? null);
    setTorneioCardApenasComFotos(Boolean(t?.cardApenasComFotos));
    setTorneioLayoutCards((t?.layoutCards as string | null | undefined) ?? null);
    setTorneioSuperCampeonatoFormato(t?.superCampeonatoFormato === "1_SET" ? "1_SET" : "2_SET_SUPER_TIE");
  }

  async function salvarCategoriaDataHorario() {
    try {
      setSalvandoCategoriaDataHorario(true);
      setErro(null);
      const iso = categoriaDataHorario.trim() ? new Date(categoriaDataHorario).toISOString() : null;
      if (iso && Number.isNaN(new Date(iso).getTime())) throw new Error("Data/hora inválida");
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataHorario: iso }),
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao salvar data/hora da categoria");
      setCategoria((prev) => (prev ? { ...prev, dataHorario: payload?.dataHorario ?? null } : prev));
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvandoCategoriaDataHorario(false);
    }
  }

  async function gerarRelatorioClassificacao() {
    if (!categoria) return;
    if (classificacao.length === 0) {
      alert("Nenhuma classificação disponível para gerar relatório.");
      return;
    }

    try {
      setGerandoRelatorioClassificacao(true);

      const escapeHtml = (value: string) =>
        value
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;")
          .replaceAll("'", "&#39;");

      const avatarPlaceholder =
        "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PGNpcmNsZSBjeD0iNTAiIGN5PSI1MCIgcj0iNTAiIGZpbGw9IiNlMmU4ZjAiLz48dGV4dCB4PSI1MCIgeT0iNTUiIGZvbnQtc2l6ZT0iMzUiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmaWxsPSIjOTRhN2IzIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmb250LXdlaWdodD0iYm9sZCI+UE48L3RleHQ+PC9zdmc+";

      const resPartidas = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=GRUPOS`, { cache: "no-store" });
      const partidasGrupos = (resPartidas.ok ? ((await resPartidas.json()) as Partida[]) : []) ?? [];

      const equipeAtletas = new Map<string, { id: string; nome: string; fotoUrl?: string | null }[]>();
      for (const p of partidasGrupos) {
        if (p.equipeAId && p.equipeAAtletas?.length) equipeAtletas.set(p.equipeAId, p.equipeAAtletas);
        if (p.equipeBId && p.equipeBAtletas?.length) equipeAtletas.set(p.equipeBId, p.equipeBAtletas);
      }

      const bannerHtml = torneioBannerUrl
        ? `<div class="mb-8 w-full"><img src="/api/image-proxy?url=${encodeURIComponent(torneioBannerUrl)}" class="w-full h-auto rounded-2xl shadow-sm" crossOrigin="anonymous" /></div>`
        : "";

      const gruposHtml = classificacao
        .map((g) => {
          const rowsHtml = g.equipes
            .map((e, idx) => {
              const atletas = equipeAtletas.get(e.equipeId) ?? [];
              const a1 = atletas[0];
              const a2 = atletas[1];
              const foto1 = a1?.fotoUrl ? `/api/image-proxy?url=${encodeURIComponent(a1.fotoUrl)}` : avatarPlaceholder;
              const foto2 = a2?.fotoUrl ? `/api/image-proxy?url=${encodeURIComponent(a2.fotoUrl)}` : avatarPlaceholder;
              const nome1 = escapeHtml(a1?.nome || "");
              const nome2 = escapeHtml(a2?.nome || "");
              const equipeNome = escapeHtml(e.equipeNome || e.equipeId.slice(0, 8));

              const destaque =
                idx === 0
                  ? "bg-gradient-to-r from-amber-50 to-white border-amber-100"
                  : idx === 1
                    ? "bg-gradient-to-r from-slate-50 to-white border-slate-100"
                    : "bg-white border-slate-100";

              return `
                <div class="flex items-center justify-between gap-4 rounded-xl border ${destaque} px-4 py-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="flex items-center justify-center h-8 w-8 rounded-lg bg-slate-900 text-white text-sm font-black">${idx + 1}</div>
                    <div class="flex items-center -space-x-2">
                      <img src="${foto1}" class="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm" onerror="this.src='${avatarPlaceholder}'" crossOrigin="anonymous" />
                      <img src="${foto2}" class="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm" onerror="this.src='${avatarPlaceholder}'" crossOrigin="anonymous" />
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 truncate">${equipeNome}</div>
                      <div class="text-xs text-slate-500 truncate">${[nome1, nome2].filter(Boolean).join(" / ")}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-4">
                    <div class="text-center">
                      <div class="text-[10px] font-bold text-slate-400">PTS</div>
                      <div class="text-lg font-black text-slate-900">${e.pontos}</div>
                    </div>
                    <div class="text-center">
                      <div class="text-[10px] font-bold text-slate-400">JOG</div>
                      <div class="text-lg font-black text-slate-900">${e.jogosJogados + (e.jogosAnulados ?? 0)}</div>
                    </div>
                    <div class="hidden sm:block text-center">
                      <div class="text-[10px] font-bold text-slate-400">V</div>
                      <div class="text-base font-bold text-slate-700">${e.jogosVencidos}</div>
                    </div>
                    <div class="hidden sm:block text-center">
                      <div class="text-[10px] font-bold text-slate-400">SP</div>
                      <div class="text-base font-bold text-slate-700">${e.setsPro ?? 0}</div>
                    </div>
                    <div class="text-center">
                      <div class="text-[10px] font-bold text-slate-400">SG</div>
                      <div class="text-base font-bold ${e.saldoGames >= 0 ? "text-green-700" : "text-red-700"}">${e.saldoGames}</div>
                    </div>
                    <div class="text-center">
                      <div class="text-[10px] font-bold text-slate-400">AP%</div>
                      <div class="text-base font-bold text-slate-700">${e.jogosJogados > 0 ? Math.round((e.pontos / (e.jogosJogados * 3)) * 100) : 0}%</div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join("");

          return `
            <section class="mb-8">
              <div class="flex items-center justify-between mb-3">
                <h2 class="text-sm font-black tracking-wider uppercase text-slate-700">${escapeHtml(g.grupoNome)}</h2>
                <div class="text-xs text-slate-400 font-semibold">Classificação</div>
              </div>
              <div class="space-y-2">${rowsHtml}</div>
            </section>
          `;
        })
        .join("");

      const htmlContent = `
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Classificação - ${escapeHtml(categoria.nome)} - ${escapeHtml(torneioNome)}</title>
          <script src="https://cdn.tailwindcss.com"></script>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
          <style>
            @media print { .no-print { display: none; } body { padding: 0; margin: 0; } }
            body { background-color: #f8fafc; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial, Noto Sans, sans-serif; }
            #capture-target { padding: 2rem; background: #f8fafc; }
          </style>
          <script>
            async function gerarImagem() {
              const btn = document.getElementById('btn-gerar-imagem');
              const originalText = btn.innerText;
              try {
                btn.innerText = 'Processando...';
                btn.disabled = true;
                await new Promise(r => setTimeout(r, 700));
                const element = document.getElementById('capture-target');
                const canvas = await html2canvas(element, { useCORS: true, scale: 3, backgroundColor: '#f8fafc', logging: false });
                const link = document.createElement('a');
                link.download = 'classificacao-${encodeURIComponent(categoria.nome)}.png';
                link.href = canvas.toDataURL('image/png');
                link.click();
              } catch (err) { alert('Erro ao gerar imagem.'); } finally { btn.innerText = originalText; btn.disabled = false; }
            }
          </script>
        </head>
        <body class="p-4 md:p-8">
          <div class="mx-auto" style="max-width: 1400px;">
            <div class="no-print flex justify-end gap-3 mb-6">
              <button id="btn-gerar-imagem" onclick="gerarImagem()" class="bg-orange-500 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-orange-600">Gerar Imagem (PNG)</button>
              <button onclick="window.print()" class="bg-slate-900 text-white px-4 py-2 rounded-md text-sm font-medium">Imprimir</button>
            </div>
            <div id="capture-target" class="rounded-3xl shadow-xl border border-slate-100 bg-slate-50">
              <div class="p-6 md:p-8">
                ${bannerHtml}
                <div class="mb-8">
                  <div class="text-xs font-black tracking-widest uppercase text-slate-400">Play Na Quadra</div>
                  <h1 class="text-3xl font-black text-slate-900 leading-tight">${escapeHtml(torneioNome)}</h1>
                  <div class="mt-2 flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-bold">${escapeHtml(categoria.nome)}</span>
                    <span class="text-xs text-slate-500 font-semibold">Classificação</span>
                    <span class="text-xs text-slate-400">•</span>
                    <span class="text-xs text-slate-500 font-semibold">${new Date().toLocaleDateString('pt-BR')}</span>
                  </div>
                </div>
                ${gruposHtml}
                <footer class="mt-10 pt-6 border-t border-slate-200 text-center text-slate-400 text-xs font-semibold">
                  Gerado por Play Na Quadra
                </footer>
              </div>
            </div>
          </div>
        </body>
        </html>
      `;

      const win = window.open("", "_blank");
      if (win) {
        win.document.write(htmlContent);
        win.document.close();
      }
    } catch (e: any) {
      setErro(e?.message || "Erro ao gerar relatório da classificação");
    } finally {
      setGerandoRelatorioClassificacao(false);
    }
  }

  async function gerarRelatorioJogos() {
    if (!categoria) return;
    try {
      setGerandoRelatorioJogos(true);

      const resPartidas = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=GRUPOS`, { cache: "no-store" });
      const partidasGruposRaw = (resPartidas.ok ? ((await resPartidas.json()) as Partida[]) : []) ?? [];
      const partidasGrupos = filtroAtletaId
        ? partidasGruposRaw.filter((p) => {
            const a = (p.equipeAAtletas ?? []).some((x) => x.id === filtroAtletaId);
            const b = (p.equipeBAtletas ?? []).some((x) => x.id === filtroAtletaId);
            return a || b;
          })
        : partidasGruposRaw;

      if (partidasGrupos.length === 0) {
        alert("Nenhum jogo encontrado para gerar o PDF.");
        return;
      }
      abrirTabelaJogosPdfPorChaves({
        torneioNome,
        categoriaNome: categoria.nome,
        torneioBannerUrl,
        partidas: partidasGrupos,
        config,
        classificacao,
        superCampeonato: true,
      });
    } catch (e: any) {
      setErro(e?.message || "Erro ao gerar PDF da tabela de jogos");
    } finally {
      setGerandoRelatorioJogos(false);
    }
  }

  async function gerarPlanilhaContingencia() {
    if (!categoria) return;
    try {
      setGerandoPlanilhaContingencia(true);
      setErro(null);

      const [resPartidas, resClassificacao] = await Promise.all([
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=GRUPOS`, { cache: "no-store" }),
        fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" }),
      ]);

      const partidasGrupos = (resPartidas.ok ? ((await resPartidas.json()) as Partida[]) : []) ?? [];
      const classificacaoAtual = (resClassificacao.ok ? ((await resClassificacao.json()) as GrupoClassificacao[]) : classificacao) ?? [];

      if (partidasGrupos.length === 0) {
        alert("Nenhum jogo de grupos encontrado para gerar a planilha.");
        return;
      }

      await exportarPlanilhaContingenciaCategoria({
        torneioNome,
        torneioSlug: slug,
        categoriaNome: categoria.nome,
        categoriaSlug: categoria.id,
        config,
        partidas: partidasGrupos,
        classificacao: classificacaoAtual,
        superCampeonato: true,
        superCampeonatoFormato: torneioSuperCampeonatoFormato,
      });
    } catch (e: any) {
      setErro(e?.message || "Erro ao gerar Excel de contingência");
    } finally {
      setGerandoPlanilhaContingencia(false);
    }
  }

  async function carregarConfigEClassificacao() {
    const [resConfig, resClass] = await Promise.all([
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, { cache: "no-store" }),
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" }),
    ]);

    if (resConfig.ok) setConfig((await resConfig.json()) as CategoriaConfig);
    if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
  }

  async function carregarPartidas(faseParam?: typeof fase) {
    try {
      setCarregandoPartidas(true);
      const faseQuery = faseParam ?? fase;
      const fasesConsulta = faseQuery === "FINAL" ? ["FINAL", "TERCEIRO_LUGAR"] : [faseQuery];
      const respostas = await Promise.all(
        fasesConsulta.map(async (faseAtual) => {
          const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=${faseAtual}`, { cache: "no-store" });
          if (!res.ok) return [] as Partida[];
          return (await res.json()) as Partida[];
        })
      );
      const lista = respostas
        .flat()
        .sort((a, b) => ordemFaseDecisiva(a.fase) - ordemFaseDecisiva(b.fase) || a.id.localeCompare(b.id));
      setPartidas(lista);
      if (faseQuery === "GRUPOS") {
        const iniciada = lista.some((p) => {
          if (p.status && p.status !== "AGENDADA") return true;
          if (p.vencedorId) return true;
          if ((p.placarA ?? 0) !== 0 || (p.placarB ?? 0) !== 0) return true;
          if (Array.isArray(p.detalhesPlacar) && p.detalhesPlacar.length > 0) return true;
          return false;
        });
        setTemResultadoGrupos(iniciada);
      }
    } finally {
      setCarregandoPartidas(false);
    }
  }

  async function carregarResultadoFinal() {
    try {
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=FINAL`, { cache: "no-store" });
      if (!res.ok) return setResultadoFinal(null);
      const jogos = (await res.json()) as Partida[];
      const final = jogos.find((p) => (p.status === "FINALIZADA" || p.status === "WO") && p.vencedorId);
      if (!final) return setResultadoFinal(null);

      const campeao = final.vencedorId === final.equipeAId ? final.equipeANome || final.equipeAId.slice(0, 8) : final.equipeBNome || final.equipeBId.slice(0, 8);
      const vice = final.vencedorId === final.equipeAId ? final.equipeBNome || final.equipeBId.slice(0, 8) : final.equipeANome || final.equipeAId.slice(0, 8);
      setResultadoFinal({ campeao, vice });
    } catch {
      setResultadoFinal(null);
    }
  }

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        setCarregando(true);
        setErro(null);
        await carregarTorneio();
        const cat = await carregarCategoria();
        if (!ativo) return;
        setCategoria(cat);
        const dt = cat?.dataHorario ? toLocalDateTimeInput(cat.dataHorario) : "";
        setCategoriaDataHorario(dt);
        await carregarConfigEClassificacao();
        await carregarResultadoFinal();
      } catch (e: any) {
        if (!ativo) return;
        setErro(e?.message || "Erro inesperado");
      } finally {
        if (!ativo) return;
        setCarregando(false);
      }
    }
    void carregar();
    return () => {
      ativo = false;
    };
  }, [slug, categoriaId]);

  useEffect(() => {
    void carregarPartidas();
  }, [slug, categoriaId, fase]);

  useEffect(() => {
    const partidaId = (searchParams.get("partidaId") || "").trim();
    if (!partidaId) return;

    const faseParam = (searchParams.get("fase") || "").trim().toUpperCase();
    if (faseParam === "GRUPOS" || faseParam === "OITAVAS" || faseParam === "QUARTAS" || faseParam === "SEMI" || faseParam === "FINAL") {
      setFase(faseParam as any);
    } else if (faseParam === "TERCEIRO_LUGAR") {
      setFase("FINAL");
    }
    setPendingOpenPartidaId(partidaId);
  }, [searchParams]);

  useEffect(() => {
    if (!pendingOpenPartidaId) return;
    const partida = partidas.find((p) => p.id === pendingOpenPartidaId);
    if (!partida) return;

    startEditPartida(partida);
    setPendingOpenPartidaId(null);

    const sp = new URLSearchParams(searchParams.toString());
    sp.delete("partidaId");
    sp.delete("fase");
    const qs = sp.toString();
    router.replace(`/admin/torneios/${slug}/categorias/${categoriaId}/jogos/super${qs ? `?${qs}` : ""}`);
  }, [pendingOpenPartidaId, partidas, router, searchParams, slug, categoriaId]);

  useEffect(() => {
    if (!editPartidaId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditPartidaId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editPartidaId]);

  useEffect(() => {
    if (!editConfrontoId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditConfrontoId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editConfrontoId]);

  useEffect(() => {
    if (!editAgendamentoId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditAgendamentoId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editAgendamentoId]);

  useEffect(() => {
    if (!editRodadaId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditRodadaId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editRodadaId]);

  const titulo = useMemo(() => (categoria ? `Jogos — ${categoria.nome} (Super Campeonato)` : "Jogos (Super Campeonato)"), [categoria]);

  const semifinalistasBye = useMemo(() => {
    const g0 = classificacao[0];
    const a = g0?.equipes?.[0];
    const b = g0?.equipes?.[1];
    if (!a?.equipeId || !b?.equipeId) return null;
    return {
      s1: { equipeId: a.equipeId, equipeNome: (a.equipeNome || a.equipeId.slice(0, 8)).toString() },
      s2: { equipeId: b.equipeId, equipeNome: (b.equipeNome || b.equipeId.slice(0, 8)).toString() },
    };
  }, [classificacao]);

  const equipeAtletasMap = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; fotoUrl?: string | null }[]>();
    for (const p of partidas) {
      if (p.equipeAId && p.equipeAAtletas?.length) map.set(p.equipeAId, p.equipeAAtletas);
      if (p.equipeBId && p.equipeBAtletas?.length) map.set(p.equipeBId, p.equipeBAtletas);
    }
    return map;
  }, [partidas]);

  function getPlacarSets(detalhes: Partida["detalhesPlacar"]) {
    if (!detalhes || detalhes.length === 0) return [];
    return detalhes
      .slice()
      .sort((a, b) => a.set - b.set)
      .map((s) => {
        if (s.tiebreak && s.tbA !== undefined && s.tbB !== undefined) {
          return `${s.a}-${s.b} (${s.tbA}-${s.tbB})`;
        }
        return `${s.a}-${s.b}`;
      })
  }

  function renderPlacarResumo(detalhes: Partida["detalhesPlacar"]) {
    const sets = getPlacarSets(detalhes);
    if (sets.length === 0) {
      return (
        <div className="flex min-w-[4.5rem] items-center justify-center rounded-md border border-slate-100 bg-slate-50 px-3 py-2">
          <span className="font-mono text-sm font-bold tracking-tight text-slate-500">X</span>
        </div>
      );
    }

    return (
      <div className="flex min-w-[4.75rem] flex-col items-center gap-1 rounded-md border border-slate-100 bg-slate-50 px-2 py-2">
        {sets.map((setScore, index) => (
          <span key={`${index}-${setScore}`} className="font-mono text-xs font-bold leading-none tracking-tight text-slate-900 whitespace-nowrap">
            {setScore}
          </span>
        ))}
      </div>
    );
  }

  function formatData(value?: string | null) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    // Ajuste para exibir a data correta independente do fuso horário (usa UTC pois salvamos como UTC midnight)
    const day = String(d.getUTCDate()).padStart(2, "0");
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}`;
  }

  function formatDataHora(value?: string | null) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const hour = String(d.getHours()).padStart(2, "0");
    const minute = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month} às ${hour}:${minute}`;
  }

  function startEditPartida(p: Partida) {
    const det = (p.detalhesPlacar ?? []).slice().sort((a, b) => a.set - b.set);
    setEditPartidaId(p.id);
    setEditPartidaFase(p.fase || null);
    setFormPlacar({
      s1a: det[0]?.a?.toString?.() ?? "",
      s1b: det[0]?.b?.toString?.() ?? "",
      tb1a: det[0]?.tbA?.toString?.() ?? "",
      tb1b: det[0]?.tbB?.toString?.() ?? "",
      s2a: det[1]?.a?.toString?.() ?? "",
      s2b: det[1]?.b?.toString?.() ?? "",
      tb2a: det[1]?.tbA?.toString?.() ?? "",
      tb2b: det[1]?.tbB?.toString?.() ?? "",
      s3a: det[2]?.a?.toString?.() ?? "",
      s3b: det[2]?.b?.toString?.() ?? "",
    });
  }

  async function abrirAlterarConfronto(p: Partida) {
    setEditConfrontoId(p.id);
    setConfrontoEquipeAId(p.equipeAId);
    setConfrontoEquipeBId(p.equipeBId);
    setModoManutencaoConfronto(false);
    if (equipes.length > 0) return;
    try {
      setCarregandoEquipes(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`, { cache: "no-store" });
      if (!res.ok) return;
      const rows = (await res.json()) as Inscricao[];
      const aprovadas = rows
        .filter((i) => i.status === "APROVADA")
        .map((i) => ({ id: i.equipe.id, nome: (i.equipe.nome || i.equipe.id.slice(0, 8)).trim() }))
        .sort((a, b) => a.nome.localeCompare(b.nome));
      setEquipes(aprovadas);
    } finally {
      setCarregandoEquipes(false);
    }
  }

  function toLocalDateInput(value: string | null | undefined) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    // Ajuste para input date: usar UTC para evitar o deslocamento de fuso (D-1)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  function toLocalDateTimeInput(value: string | null | undefined) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function abrirEditarRodada(rodadaId: string | null, dataLimiteAtual: string | null | undefined) {
    if (!rodadaId) return;
    setEditRodadaId(rodadaId);
    setRodadaDataLimite(toLocalDateInput(dataLimiteAtual));
  }

  async function gerarCardPartida(p: Partida) {
    try {
      setErro(null);
      if ((p.fotoUrl || "").trim()) {
        window.open(p.fotoUrl as string, "_blank");
        return;
      }
      const result = await gerarCardPartidaAdmin({
        superCampeonato: true,
        torneioNome,
        categoriaNome: categoria?.nome || "Categoria",
        cardApenasComFotos: torneioCardApenasComFotos,
        layout: torneioLayoutCards,
        templateUrl: torneioTemplateUrl,
        syncFotosUrl: `/api/public/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}/sincronizar-fotos`,
        salvarNoGcs: true,
        uploadFolder: `campeonatos/cards/partidas/${slug}`,
        persistFotoUrlApi: `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}`,
        partida: {
          id: p.id,
          fase: p.fase,
          rodadaNome: p.rodadaNome ?? null,
          rodadaNumero: p.rodadaNumero ?? null,
          dataHorario: p.dataHorario ?? null,
          arenaNome: p.arenaNome ?? null,
          quadra: p.quadra ?? null,
          equipeANome: p.equipeANome ?? null,
          equipeAAtletas: p.equipeAAtletas ?? [],
          equipeBNome: p.equipeBNome ?? null,
          equipeBAtletas: p.equipeBAtletas ?? [],
        },
      });
      const url = (result?.url || "").trim();
      if (url) {
        setPartidas((prev) => prev.map((it) => (it.id === p.id ? { ...it, fotoUrl: url } : it)));
      }
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gerar o card da partida");
    }
  }

  async function gerarCardProgramacao(p: Partida) {
    try {
      setErro(null);
      const result = await gerarCardProgramacaoAdmin({
        torneioNome,
        categoriaNome: categoria?.nome || "Categoria",
        templateUrl: torneioTemplateUrl,
        syncFotosUrl: `/api/public/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}/sincronizar-fotos`,
        salvarNoGcs: true,
        uploadFolder: `campeonatos/cards/programacao/${slug}`,
        partida: {
          id: p.id,
          fase: p.fase,
          rodadaNome: p.rodadaNome ?? null,
          rodadaNumero: p.rodadaNumero ?? null,
          dataHorario: p.dataHorario ?? null,
          arenaNome: p.arenaNome ?? null,
          quadra: p.quadra ?? null,
          equipeANome: p.equipeANome ?? null,
          equipeAAtletas: p.equipeAAtletas ?? [],
          equipeBNome: p.equipeBNome ?? null,
          equipeBAtletas: p.equipeBAtletas ?? [],
        },
      });
      const url = (result?.url || "").trim();
      if (url) window.open(url, "_blank");
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gerar o card de programação");
    }
  }

  async function abrirAgendamento(p: Partida) {
    setEditAgendamentoId(p.id);
    setAgendaArenaId(p.arenaId ?? "");
    setAgendaQuadra((p.quadra ?? "").toString());
    setAgendaDataHorario(toLocalDateTimeInput(p.dataHorario ?? null));
    setAgendaDataLimite(toLocalDateInput(p.dataLimite ?? null));

    if (arenas.length > 0) return;
    try {
      setCarregandoArenas(true);
      const res = await fetch(`/api/v1/torneios/${slug}/arenas`, { cache: "no-store" });
      if (!res.ok) return;
      const rows = (await res.json()) as any[];
      const lista = rows
        .map((a) => ({ id: a.id as string, nome: (a.nome as string) ?? "", logoUrl: (a.logoUrl as string | null | undefined) ?? null }))
        .filter((a) => a.id && a.nome)
        .sort((a, b) => a.nome.localeCompare(b.nome));
      setArenas(lista);
    } finally {
      setCarregandoArenas(false);
    }
  }

  async function salvarPlacar(p: Partida) {
    try {
      setSalvandoPartida(true);
      setErro(null);

      const partidaTemPlacarInformado =
        p.status === "FINALIZADA" ||
        p.status === "WO" ||
        Boolean(p.vencedorId) ||
        (p.placarA ?? 0) !== 0 ||
        (p.placarB ?? 0) !== 0 ||
        (Array.isArray(p.detalhesPlacar) && p.detalhesPlacar.length > 0);

      const temAlgumPlacar = Object.values(formPlacar).some((v) => v.trim() !== "");
      if (!temAlgumPlacar) {
        if (partidaTemPlacarInformado) {
          const resCancelar = await fetch(
            `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}/cancelar-placar`,
            { method: "POST" }
          );
          const payloadCancelar = (await resCancelar.json().catch(() => null)) as any;
          if (!resCancelar.ok) throw new Error(payloadCancelar?.error || "Falha ao limpar placar");

          if (fase === "GRUPOS") {
            await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
            const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
            if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
          }

          await carregarPartidas();
          await carregarResultadoFinal();
          setEditPartidaId(null);
          return;
        }

        setEditPartidaId(null);
        return;
      }

      const regras = obterRegrasPartidaEfetivas({
        regrasBase: config?.regrasPartida ?? null,
        regrasPorFase: config?.regrasPartidaPorFase ?? null,
        fase: editPartidaFase ?? null,
        superCampeonato: true,
        superCampeonatoFormato: torneioSuperCampeonatoFormato ?? null,
      });
      const regrasBT = isRegrasBeachTennisSets(regras) ? regras : null;
      const melhorDe = 3;
      const superTie = true;
      const tbHabilitado = regrasBT?.tiebreak?.habilitado ?? true;
      const tbEm = regrasBT?.tiebreak?.em ?? (regrasBT?.gamesPorSet ?? 6);

      const detalhes: any[] = [];
      const s1a = formPlacar.s1a.trim();
      const s1b = formPlacar.s1b.trim();
      if (!s1a || !s1b) throw new Error("Informe o placar do set 1");
      const s1aN = Number(s1a);
      const s1bN = Number(s1b);
      const isTbSet1 =
        tbHabilitado && ((s1aN === tbEm && s1bN === tbEm) || (Math.max(s1aN, s1bN) === tbEm + 1 && Math.min(s1aN, s1bN) === tbEm));
      if (isTbSet1) {
        const tb1a = formPlacar.tb1a.trim();
        const tb1b = formPlacar.tb1b.trim();
        if (!tb1a || !tb1b) throw new Error("Informe o tie-break do set 1");
        detalhes.push({ set: 1, a: s1aN, b: s1bN, tiebreak: true, tbA: Number(tb1a), tbB: Number(tb1b) });
      } else {
        detalhes.push({ set: 1, a: s1aN, b: s1bN });
      }

      if (melhorDe === 3) {
        const s2a = formPlacar.s2a.trim();
        const s2b = formPlacar.s2b.trim();
        if (!s2a || !s2b) throw new Error("Informe o placar do set 2");
        const s2aN = Number(s2a);
        const s2bN = Number(s2b);
        const isTbSet2 =
          tbHabilitado && ((s2aN === tbEm && s2bN === tbEm) || (Math.max(s2aN, s2bN) === tbEm + 1 && Math.min(s2aN, s2bN) === tbEm));
        if (isTbSet2) {
          const tb2a = formPlacar.tb2a.trim();
          const tb2b = formPlacar.tb2b.trim();
          if (!tb2a || !tb2b) throw new Error("Informe o tie-break do set 2");
          detalhes.push({ set: 2, a: s2aN, b: s2bN, tiebreak: true, tbA: Number(tb2a), tbB: Number(tb2b) });
        } else {
          detalhes.push({ set: 2, a: s2aN, b: s2bN });
        }

        const setsFrom = (set: any) => {
          if (!set) return { a: 0, b: 0 };
          const isTb =
            Boolean(set.tiebreak) &&
            ((Number(set.a) === tbEm && Number(set.b) === tbEm) || (Math.max(Number(set.a), Number(set.b)) === tbEm + 1 && Math.min(Number(set.a), Number(set.b)) === tbEm));
          if (isTb && typeof set.tbA === "number" && typeof set.tbB === "number") {
            return { a: set.tbA > set.tbB ? 1 : 0, b: set.tbB > set.tbA ? 1 : 0 };
          }
          return { a: Number(set.a) > Number(set.b) ? 1 : 0, b: Number(set.b) > Number(set.a) ? 1 : 0 };
        };
        const s1w = setsFrom(detalhes[0]);
        const s2w = setsFrom(detalhes[1]);
        const aSets = s1w.a + s2w.a;
        const bSets = s1w.b + s2w.b;
        const precisaTerceiro = aSets === bSets;

        if (precisaTerceiro) {
          const s3a = formPlacar.s3a.trim();
          const s3b = formPlacar.s3b.trim();
          if (!s3a || !s3b) throw new Error(superTie ? "Informe o super tie" : "Informe o set 3");
          detalhes.push({ set: 3, a: Number(s3a), b: Number(s3b), tiebreak: superTie });
        }
      }

      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ detalhesPlacar: detalhes }),
      });

      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao salvar placar");

      if (fase === "GRUPOS") {
        await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
        const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
        if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
      }

      const proximaFaseCriada = payload?.proximaFaseCriada as string | null;
      const proximaFaseAtualizada = payload?.proximaFaseAtualizada as string | null;
      const proximaFaseDestino = proximaFaseCriada || proximaFaseAtualizada;
      if (proximaFaseDestino) {
        setFase(proximaFaseDestino as any);
        await carregarPartidas(proximaFaseDestino as any);
      } else {
        await carregarPartidas();
      }
      await carregarResultadoFinal();
      setEditPartidaId(null);
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvandoPartida(false);
    }
  }

  async function resetarJogos() {
    if (!confirm("TEM CERTEZA? Isso excluirá TODOS os jogos, grupos e rodadas desta categoria. As inscrições serão mantidas.")) return;
    if (!confirm("Confirmação final: Esta ação NÃO pode ser desfeita.")) return;

    try {
      setResetando(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/resetar-jogos`, { method: "POST" });
      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao resetar jogos");
      }
      setClassificacao([]);
      setPartidas([]);
      setResultadoFinal(null);
      setFase("GRUPOS");
      alert("Jogos resetados com sucesso!");
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setResetando(false);
    }
  }

  const atletasFiltroOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of partidas) {
      for (const a of p.equipeAAtletas ?? []) {
        if (a?.id && a?.nome) map.set(a.id, a.nome);
      }
      for (const a of p.equipeBAtletas ?? []) {
        if (a?.id && a?.nome) map.set(a.id, a.nome);
      }
    }
    return Array.from(map.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [partidas]);

  useEffect(() => {
    if (!filtroAtletaId) return;
    if (atletasFiltroOptions.some((a) => a.id === filtroAtletaId)) return;
    setFiltroAtletaId("");
  }, [filtroAtletaId, atletasFiltroOptions]);

  const partidasFiltradas = useMemo(() => {
    if (!filtroAtletaId) return partidas;
    return partidas.filter((p) => {
      const a = (p.equipeAAtletas ?? []).some((x) => x.id === filtroAtletaId);
      const b = (p.equipeBAtletas ?? []).some((x) => x.id === filtroAtletaId);
      return a || b;
    });
  }, [partidas, filtroAtletaId]);

  const partidasAgrupadasDecisivas = useMemo(() => {
    if (fase !== "FINAL") return [] as { titulo: string; partidas: Partida[] }[];

    return ["FINAL", "TERCEIRO_LUGAR"]
      .map((faseAtual) => ({
        titulo: labelFasePartida(faseAtual),
        partidas: partidasFiltradas.filter((partida) => partida.fase === faseAtual),
      }))
      .filter((grupo) => grupo.partidas.length > 0);
  }, [fase, partidasFiltradas]);

  const rodadasView = useMemo(() => {
    if (fase !== "GRUPOS") return [];
    const map = new Map<number, Partida[]>();
    for (const p of partidasFiltradas) {
      const n = p.rodadaNumero ?? 0;
      const list = map.get(n) ?? [];
      list.push(p);
      map.set(n, list);
    }
    return Array.from(map.entries())
      .filter(([n, jogos]) => n > 0 && jogos.length > 0)
      .sort((a, b) => a[0] - b[0])
      .map(([numero, jogos]) => ({
        numero,
        jogos,
        rodadaId: jogos[0]?.rodadaId,
        dataLimite: jogos[0]?.dataLimite,
      }));
  }, [partidasFiltradas, fase]);

  const ultimaRodadaExistente = rodadasView.length > 0 ? Math.max(...rodadasView.map((r) => r.numero)) : 0;
  const minAPartirDaRodada = 1;
  const maxAPartirDaRodada = Math.max(minAPartirDaRodada, ultimaRodadaExistente + 10);
  useEffect(() => {
    setAPartirDaRodada((prev) => {
      if (prev === 2 && ultimaRodadaExistente === 0) return 1;
      if (prev - 1 > ultimaRodadaExistente) {
        return Math.max(1, ultimaRodadaExistente + 1);
      }
      if (prev < 1) return 1;
      return prev;
    });
  }, [ultimaRodadaExistente]);

  const resumoJogosPorGrupo = useMemo(() => {
    const map = new Map<string, {
      totalEquipes: number;
      jogosEsperadosPorEquipe: number;
      totalPartidasEsperadas: number;
      totalPartidasExistentes: number;
      equipesPorContagem: Map<string, number>;
      equipesComMenos: string[];
      equipesComMais: string[];
      todasBatizadas: boolean;
    }>();
    for (const g of classificacao) {
      const totalEquipes = g.equipes.length;
      const jogosEsperadosPorEquipe = totalEquipes - 1;
      const totalPartidasEsperadas = (totalEquipes * (totalEquipes - 1)) / 2;

      const contagem = new Map<string, number>();
      for (const e of g.equipes) contagem.set(e.equipeId, 0);

      const partidasPorRodada = rodadasView.flatMap((r) => r.jogos);
      let totalPartidasExistentes = 0;
      for (const p of partidasPorRodada) {
        if (p.grupoId !== g.grupoId) continue;
        if (!p.equipeAId || !p.equipeBId) continue;
        if (p.equipeAId === p.equipeBId) continue;
        totalPartidasExistentes += 1;
        contagem.set(p.equipeAId, (contagem.get(p.equipeAId) ?? 0) + 1);
        contagem.set(p.equipeBId, (contagem.get(p.equipeBId) ?? 0) + 1);
      }

      const equipesComMenos: string[] = [];
      const equipesComMais: string[] = [];
      for (const [eqId, qtd] of contagem.entries()) {
        if (qtd < jogosEsperadosPorEquipe) equipesComMenos.push(eqId);
        else if (qtd > jogosEsperadosPorEquipe) equipesComMais.push(eqId);
      }

      const todasBatizadas = equipesComMenos.length === 0 && equipesComMais.length === 0 && totalPartidasExistentes === totalPartidasEsperadas;
      map.set(g.grupoId, {
        totalEquipes,
        jogosEsperadosPorEquipe,
        totalPartidasEsperadas,
        totalPartidasExistentes,
        equipesPorContagem: contagem,
        equipesComMenos,
        equipesComMais,
        todasBatizadas,
      });
    }
    return map;
  }, [classificacao, rodadasView]);

  const temResultadoNaCategoria = useMemo(() => {
    if (temResultadoGrupos) return true;
    for (const g of classificacao) {
      for (const e of g.equipes) {
        if ((e.jogosJogados ?? 0) > 0) return true;
        if ((e.jogosVencidos ?? 0) > 0) return true;
        if ((e.jogosPerdidos ?? 0) > 0) return true;
        if ((e.pontos ?? 0) > 0) return true;
        if ((e.saldoGames ?? 0) !== 0) return true;
        if ((e.setsPro ?? 0) > 0) return true;
      }
    }
    return false;
  }, [classificacao, temResultadoGrupos]);

  const regrasModal = obterRegrasPartidaEfetivas({
    regrasBase: config?.regrasPartida ?? null,
    regrasPorFase: config?.regrasPartidaPorFase ?? null,
    fase: editPartidaId ? (editPartidaFase ?? null) : (fase ?? null),
    superCampeonato: true,
    superCampeonatoFormato: torneioSuperCampeonatoFormato ?? null,
  });
  const melhorDe = 3;
  const superTie = true;
  const regrasBT = isRegrasBeachTennisSets(regrasModal) ? regrasModal : null;
  const tbHabilitado = regrasBT?.tiebreak?.habilitado ?? true;
  const tbEm = regrasBT?.tiebreak?.em ?? (regrasBT?.gamesPorSet ?? 6);
  const isTbScore = (a: number, b: number) =>
    Number.isFinite(a) && Number.isFinite(b) && ((a === tbEm && b === tbEm) || (Math.max(a, b) === tbEm + 1 && Math.min(a, b) === tbEm));

  const s1aN = Number(formPlacar.s1a);
  const s1bN = Number(formPlacar.s1b);
  const s2aN = Number(formPlacar.s2a);
  const s2bN = Number(formPlacar.s2b);
  const showTb1 = tbHabilitado && (Boolean(formPlacar.tb1a.trim() || formPlacar.tb1b.trim()) || isTbScore(s1aN, s1bN));
  const showTb2 = tbHabilitado && (Boolean(formPlacar.tb2a.trim() || formPlacar.tb2b.trim()) || isTbScore(s2aN, s2bN));

  if (carregando) return <div className="text-sm text-slate-600">Carregando…</div>;

  return (
    <div className="space-y-6">
      <CategoriaHeader
        slug={slug}
        categoriaId={categoriaId}
        categoria={categoria}
        ativa="jogos"
        resumo="Critério: Pontos → Vitórias → Sets pró → Saldo de games (super tie não conta)"
        acoes={
          <>
              <select
                value={filtroAtletaId}
                onChange={(e) => setFiltroAtletaId(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                title="Filtrar partidas por atleta"
              >
                <option value="">Todos atletas</option>
                {atletasFiltroOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
              <select
                value={fase}
                onChange={(e) => setFase(e.target.value as any)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              >
                <option value="GRUPOS">GRUPOS</option>
                <option value="OITAVAS">OITAVAS</option>
                <option value="QUARTAS">QUARTAS</option>
                <option value="SEMI">SEMI</option>
                <option value="FINAL">FINAL</option>
              </select>
              <button
                type="button"
                onClick={() => carregarPartidas()}
                disabled={carregandoPartidas}
                className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {carregandoPartidas ? "Atualizando…" : "Atualizar"}
              </button>
          </>
        }
      />

      {erro && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}

      {resultadoFinal && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 uppercase tracking-wider">Concluído</div>
              <div className="text-lg font-bold text-slate-900">Resultado final</div>
            </div>
            <Trophy className="h-6 w-6 text-orange-500" />
          </div>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs text-slate-500 uppercase tracking-wider">Campeão</div>
              <div className="mt-1 flex items-center gap-2 font-semibold text-slate-900">
                <Crown className="h-4 w-4 text-orange-500" />
                {resultadoFinal.campeao}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs text-slate-500 uppercase tracking-wider">Vice</div>
              <div className="mt-1 flex items-center gap-2 font-semibold text-slate-900">
                <Swords className="h-4 w-4 text-slate-700" />
                {resultadoFinal.vice}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Jogos — Super Campeonato</h2>
            <p className="text-sm text-slate-600">
              {abaAtiva === "jogos"
                ? "Tabela de jogos, classificação e lançamento de placares."
                : "Ajustes avançados: estrutura do mata-mata, geração de rodadas e configurações perigosas. Use com cuidado."}
            </p>
          </div>
        </div>

        <div role="tablist" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 w-full sm:w-auto">
          <button
            role="tab"
            aria-selected={abaAtiva === "jogos"}
            onClick={() => setAbaAtiva("jogos")}
            className={`inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-md font-medium transition ${
              abaAtiva === "jogos"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Trophy className="h-4 w-4" />
            Jogos / Classificação
          </button>
          <button
            role="tab"
            aria-selected={abaAtiva === "dinamica"}
            onClick={() => {
              if (abaAtiva !== "dinamica") {
                const ok = confirm(
                  "⚠️ ÁREA AVANÇADA (Dinâmica)\n\nAqui você altera estrutura do mata-mata, apaga e recria rodadas, zera jogos etc.\n\nGestores: NÃO entre aqui se você só quer lançar placares.\n\nDeseja continuar?"
                );
                if (ok) setAbaAtiva("dinamica");
              } else {
                setAbaAtiva("dinamica");
              }
            }}
            className={`inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-md font-medium transition ${
              abaAtiva === "dinamica"
                ? "bg-white text-slate-900 shadow-sm border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Settings className="h-4 w-4" />
            Dinâmica / Configuração
          </button>
        </div>

        {abaAtiva === "jogos" ? (
          <>
            <div className="rounded-md border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-800 flex flex-wrap items-center gap-3">
              <Info className="h-4 w-4" />
              <div className="flex-1">
                <strong>Dica:</strong> esta tela é para o dia-a-dia. Se você precisa <strong>gerar rodadas, zerar jogos, mudar mata-mata</strong> ou alterar estrutura, clique na aba <strong>“Dinâmica / Configuração”</strong>.
              </div>
              <button
                type="button"
                onClick={() => {
                  const ok = confirm(
                    "⚠️ ÁREA AVANÇADA (Dinâmica)\n\nAqui você altera estrutura do mata-mata, apaga e recria rodadas, zera jogos etc.\n\nGestores: NÃO entre aqui se você só quer lançar placares.\n\nDeseja continuar?"
                  );
                  if (ok) setAbaAtiva("dinamica");
                }}
                className="inline-flex items-center gap-2 rounded-md border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-50"
              >
                <Settings className="h-3.5 w-3.5" />
                Abrir configurações avançadas
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <strong>⚠️ Área avançada</strong>. Os botões abaixo <strong>apagam e recriam rodadas, mudam a estrutura do mata-mata</strong> ou alteram a dinâmica inteira da categoria.
              <strong> Não use</strong> se o torneio já está em andamento (tem jogos com placar lançado) sem consultar o responsável técnico.
            </div>
          </>
        )}

        {abaAtiva === "jogos" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={gerandoRelatorioClassificacao || classificacao.length === 0}
              onClick={gerarRelatorioClassificacao}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Relatório da classificação (com banner e PNG)"
            >
              <FileText className="h-4 w-4" />
              {gerandoRelatorioClassificacao ? "Gerando…" : "Relatório classificação"}
            </button>

            <button
              type="button"
              disabled={gerandoRelatorioJogos}
              onClick={gerarRelatorioJogos}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Gerar PDF da tabela de jogos agrupada por chave"
            >
              <FileText className="h-4 w-4" />
              {gerandoRelatorioJogos ? "Gerando…" : "PDF tabela jogos"}
            </button>

            <Link
              href={`/admin/torneios/${slug}/categorias/${categoriaId}/jogos/lancar-placar`}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              title="Abrir tela rápida mobile de lançamento de placar e agendamentos"
            >
              <Smartphone className="h-4 w-4" />
              Tela celular
            </Link>

            <button
              type="button"
              disabled={gerandoPlanilhaContingencia}
              onClick={gerarPlanilhaContingencia}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Gerar Excel offline para contingência com lancamento e classificacao por chave"
            >
              <FileText className="h-4 w-4" />
              {gerandoPlanilhaContingencia ? "Gerando…" : "Excel contingência"}
            </button>
          </div>
        )}

        {abaAtiva === "dinamica" && config && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-semibold text-slate-800">Regra do jogo (quantidade de sets e tipo)</label>
              <select
                value={regraJogoSelecionada}
                onChange={(e) => {
                  const regrasPartida = buildRegrasPartidaPreset(e.target.value);
                  setConfig((p) => (p ? { ...p, regrasPartida } : p));
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-400 shadow-sm"
              >
                {ehVoleiPraia ? (
                  <>
                    <option value={REGRA_JOGO_VOLEI_PRAIA}>Vôlei de praia: 2 sets até 21 + 3º set até 15</option>
                    <option value="VOLEI_1_21">Vôlei de praia: 1 set até 21</option>
                  </>
                ) : (
                  <>
                    <option value="1SET_6_TB">1 set até 6 (tie no 6x6)</option>
                    <option value="1SET_6_SEM_TB">1 set até 6 sem tie-break</option>
                    <option value="1SET_5_SEM_TB">1 set até 5 sem tie-break</option>
                    <option value="2SETS_SUPER10">2 sets até 6 + super tie (até 10)</option>
                    <option value="2SETS_4_TB3x3_SUPER10">2 sets até 4 (tie no 3x3) + super tie até 10</option>
                    <option value="VOLEI_1_21">Vôlei 1 set até 21</option>
                    <option value="VOLEI_3_21">Vôlei melhor de 3 até 21</option>
                    <option value="VOLEI_3_25">Vôlei melhor de 3 até 25</option>
                    <option value="VOLEI_5_25">Vôlei melhor de 5 até 25</option>
                  </>
                )}
              </select>
              <div className="text-xs text-slate-500">
                Define quantidade de sets por partida, quando acontece tie-break e como é o set decisivo (super tie 10 ou não).
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Estrutura do mata-mata</label>
              <select
                value={config.mataMata?.estrutura ?? "SUPER_CAMPEONATO_6"}
                onChange={(e) => {
                  setConfig((prev) => prev ? {
                    ...prev,
                    mataMata: {
                      ...prev.mataMata,
                      estrutura: e.target.value as "PADRAO" | "SUPER_CAMPEONATO_6"
                    }
                  } : prev);
                }}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="SUPER_CAMPEONATO_6">Super Campeonato 6 (1º e 2º passam direto)</option>
                <option value="PADRAO">Padrão com byes (qualquer tamanho)</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Quantidade de classificados para o mata-mata</label>
              <input
                type="number"
                min="2"
                value={config.mataMata?.quantidadeClassificados ?? 6}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  setConfig((prev) => prev ? {
                    ...prev,
                    mataMata: {
                      ...prev.mataMata,
                      estrutura: prev.mataMata?.estrutura ?? "SUPER_CAMPEONATO_6",
                      quantidadeClassificados: isNaN(val) ? undefined : val
                    }
                  } : prev);
                }}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Re-seed entre fases do mata-mata</label>
              <select
                value={
                  config.mataMata?.habilitarReseed === true
                    ? "true"
                    : config.mataMata?.habilitarReseed === false
                      ? "false"
                      : "auto"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig((prev) => prev ? {
                    ...prev,
                    mataMata: {
                      ...prev.mataMata,
                      estrutura: prev.mataMata?.estrutura ?? "SUPER_CAMPEONATO_6",
                      habilitarReseed:
                        val === "true" ? true :
                        val === "false" ? false :
                        undefined
                    }
                  } : prev);
                }}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="auto">Automático (re-seed só se houver byes)</option>
                <option value="true">Sempre usar re-seed por rank</option>
                <option value="false">Nunca usar re-seed (bracket tradicional)</option>
              </select>
              <p className="text-xs text-slate-500">
                Automático: com 8 classificados (chave cheia) não faz re-seed. Com 6 classificados faz re-seed por causa dos byes.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Tipo de participação</label>
              <select
                value={config.tipoParticipacao ?? "DUPLAS"}
                onChange={(e) =>
                  setConfig((prev) =>
                    prev
                      ? {
                          ...prev,
                          tipoParticipacao: e.target.value === "SIMPLES" ? "SIMPLES" : "DUPLAS",
                        }
                      : prev
                  )
                }
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
              >
                <option value="DUPLAS">Duplas</option>
                <option value="SIMPLES">Simples</option>
              </select>
              <div className="text-xs text-slate-500">Define se a categoria aceita 2 atletas por equipe ou apenas 1.</div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Finais</label>
              <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <span>Disputa de 3º lugar</span>
                <input
                  type="checkbox"
                  checked={config.fase2?.disputaTerceiroLugar === true}
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            fase2: {
                              ...(prev.fase2 ?? { habilitada: true, temFinal: true, disputaTerceiroLugar: false }),
                              disputaTerceiroLugar: e.target.checked,
                            },
                          }
                        : prev
                    )
                  }
                  className="h-4 w-4 rounded border-slate-300"
                />
              </label>
              <div className="text-xs text-slate-500">Quando ativada, a semifinal gera final e 3º lugar automaticamente.</div>
            </div>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3" style={{ display: abaAtiva === "dinamica" ? undefined : "none" }}>
          <div className="text-xs text-slate-500">Pontuação: 2-0 = 3 • 2-1 = 2/1 • 1 set: 3 (sem TB) • 2/1 (com TB)</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!config || salvandoConfig}
              onClick={async () => {
                if (!config) return;
                try {
                  setSalvandoConfig(true);
                  const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(config),
                  });
                  if (!res.ok) {
                    const msg = await res.json().catch(() => null);
                    throw new Error(msg?.error || "Falha ao salvar configuração");
                  }
                } catch (e: any) {
                  setErro(e?.message || "Erro inesperado");
                } finally {
                  setSalvandoConfig(false);
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {salvandoConfig ? "Salvando…" : "Salvar config"}
            </button>

            <div className="flex flex-col gap-2 w-full md:w-auto md:max-w-sm">
              <button
                type="button"
                disabled={gerandoGrupos || temResultadoNaCategoria || !config}
                onClick={async () => {
                  if (!config) return;
                  const ok = confirm(
                    "ATENÇÃO: isso apaga TODAS as rodadas/partidas da fase GRUPOS atuais e recria TUDO do zero.\n\nSe você quer manter as rodadas 1..N que ajustou manualmente, cancele e use o outro botão 'Gerar rodadas restantes'.\n\nDeseja continuar?"
                  );
                  if (!ok) return;
                  try {
                    setGerandoGrupos(true);
                    const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-grupos`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(config),
                    });
                    if (!res.ok) {
                      const msg = await res.json().catch(() => null);
                      throw new Error(msg?.error || "Falha ao gerar rodadas/jogos");
                    }
                    const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                    if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                    setFase("GRUPOS");
                    await carregarPartidas("GRUPOS");
                  } catch (e: any) {
                    setErro(e?.message || "Erro inesperado");
                  } finally {
                    setGerandoGrupos(false);
                  }
                }}
                title={temResultadoNaCategoria ? "Não é possível gerar jogos: já existe partida com resultado ou em andamento." : "Apaga todas as rodadas/partidas atuais da fase GRUPOS e recria do zero (Round Robin padrão)."}
                className="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {gerandoGrupos ? "Gerando…" : "🔄 Gerar tudo (zerar rodadas)"}
              </button>
              <div className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-700">
                Usar apenas na primeira configuração. Se você já editou confrontos manualmente, NÃO use este — use o botão "Gerar rodadas restantes" abaixo.
              </div>
            </div>

            <div className="flex flex-wrap items-start gap-3 w-full md:w-auto">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600">A partir da rodada</label>
                <input
                  type="number"
                  min={minAPartirDaRodada}
                  max={Math.max(minAPartirDaRodada, maxAPartirDaRodada + 10)}
                  value={aPartirDaRodada}
                  onChange={(e) => {
                    const v = parseInt(e.target.value);
                    if (Number.isFinite(v)) setAPartirDaRodada(v);
                  }}
                  className="w-32 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                <div className="text-xs text-slate-500 max-w-[260px]">
                  {aPartirDaRodada === 1
                    ? "Quando = 1: cria TODAS as rodadas do grupo (Round Robin aleatório padrão)."
                    : `Como usar: (1) crie ou edite as rodadas 1 a ${aPartirDaRodada - 1}, (2) clique em "Gerar rodadas restantes" — 1 a ${aPartirDaRodada - 1} permanecem <strong className="text-emerald-700">inalteradas</strong>, só ${aPartirDaRodada}+ são recriadas.`}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={gerandoRodadasRestantes || aPartirDaRodada < 1 || ultimaRodadaExistente < aPartirDaRodada - 1}
                  onClick={async () => {
                    try {
                      setGerandoRodadasRestantes(true);
                      setErro(null);
                      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-rodadas-restantes`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ aPartirDaRodada: aPartirDaRodada }),
                      });
                      const payload = (await res.json().catch(() => null)) as any;
                      if (!res.ok) throw new Error(payload?.error || "Falha ao gerar rodadas restantes");
                      const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                      if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                      setFase("GRUPOS");
                      await carregarPartidas("GRUPOS");
                      alert(
                        aPartirDaRodada === 1
                          ? `Todas as rodadas geradas.\n\nRodadas totais: ${payload?.maxRodadas ?? "-"}\nPartidas criadas: ${payload?.partidasCriadas ?? 0}`
                          : `Rodadas restantes geradas.\n\nMantidas as rodadas 1 a ${aPartirDaRodada - 1} intactas.\nRodadas totais: ${payload?.maxRodadas ?? "-"}\nPartidas (re)criadas da ${aPartirDaRodada}ª em diante: ${payload?.partidasCriadas ?? 0}`
                      );
                    } catch (e: any) {
                      setErro(e?.message || "Erro inesperado");
                    } finally {
                      setGerandoRodadasRestantes(false);
                    }
                  }}
                  title={`MANTÉM as rodadas 1 a ${aPartirDaRodada - 1} do jeito que estão. Apaga e recria SOMENTE as rodadas da ${aPartirDaRodada}ª em diante com Round Robin compatível.`}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 mt-[22px]"
                >
                  {gerandoRodadasRestantes ? "Gerando…" : `➕ Gerar rodadas restantes (${aPartirDaRodada}+)`}
                </button>
                <div className={`rounded-md border px-3 py-2 text-xs ${
                  aPartirDaRodada < 1
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : ultimaRodadaExistente >= aPartirDaRodada - 1
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                }`}>
                  {aPartirDaRodada < 1
                    ? "Use 1 ou maior."
                    : aPartirDaRodada === 1
                      ? ultimaRodadaExistente >= 0
                        ? "✅ Nenhuma rodada exigida ainda. Clique para gerar TODAS as rodadas do grupo (Round Robin padrão)."
                        : ""
                      : ultimaRodadaExistente >= aPartirDaRodada - 1
                        ? `✅ Rodadas 1 a ${aPartirDaRodada - 1} existem (até a rodada ${ultimaRodadaExistente}). Clique em "Gerar rodadas restantes" para manter 1..${aPartirDaRodada - 1} intactas e (re)criar de ${aPartirDaRodada} em diante.`
                        : `⚠️ Para gerar a partir da rodada ${aPartirDaRodada}, primeiro crie as rodadas 1 a ${aPartirDaRodada - 1}. Até agora temos até a rodada ${ultimaRodadaExistente}. Dica: reduza o número para ${Math.max(1, ultimaRodadaExistente + 1)} ou clique em "Gerar tudo".`}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={recalculando}
              onClick={async () => {
                try {
                  setRecalculando(true);
                  const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" });
                  if (!res.ok) {
                    const msg = await res.json().catch(() => null);
                    throw new Error(msg?.error || "Falha ao recalcular classificação");
                  }
                  const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                  if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                } catch (e: any) {
                  setErro(e?.message || "Erro inesperado");
                } finally {
                  setRecalculando(false);
                }
              }}
              className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {recalculando ? "Recalculando…" : "Recalcular"}
            </button>

            <button
              type="button"
              disabled={gerandoMataMata}
              onClick={async () => {
                try {
                  setGerandoMataMata(true);
                  const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-mata-mata`, { method: "POST" });
                  const payload = (await res.json().catch(() => null)) as any;
                  if (!res.ok) throw new Error(payload?.error || "Falha ao gerar mata-mata");
                  if (payload?.fase) {
                    setFase(payload.fase);
                    await carregarPartidas(payload.fase);
                  } else {
                    await carregarPartidas();
                  }
                } catch (e: any) {
                  setErro(e?.message || "Erro inesperado");
                } finally {
                  setGerandoMataMata(false);
                }
              }}
              className="inline-flex items-center justify-center rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
            >
              {gerandoMataMata ? "Gerando…" : "Gerar mata-mata"}
            </button>

            <button
              type="button"
              disabled={gerandoProximaFase || fase === "GRUPOS" || fase === "FINAL"}
              onClick={async () => {
                try {
                  setGerandoProximaFase(true);
                  const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-proxima-fase`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ faseAtual: fase }),
                  });
                  const payload = (await res.json().catch(() => null)) as any;
                  if (!res.ok) throw new Error(payload?.error || "Falha ao gerar próxima fase");
                  const proximaFaseDestino = (payload?.faseCriada || payload?.faseAtualizada) as string | null;
                  if (!proximaFaseDestino) {
                    throw new Error("A próxima fase ainda não está pronta. Verifique se todos os jogos da fase atual estão finalizados.");
                  }
                  setFase(proximaFaseDestino as any);
                  await carregarPartidas(proximaFaseDestino as any);
                  await carregarResultadoFinal();
                } catch (e: any) {
                  setErro(e?.message || "Erro inesperado");
                } finally {
                  setGerandoProximaFase(false);
                }
              }}
              className="inline-flex items-center justify-center rounded-md border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              title="Força a geração ou sincronização da fase seguinte"
            >
              {gerandoProximaFase ? "Gerando…" : "Gerar próxima fase"}
            </button>

            <button
              type="button"
              disabled={resetando}
              onClick={resetarJogos}
              className="inline-flex items-center justify-center rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 ml-2"
              title="Excluir todos os jogos e grupos"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3" style={{ display: abaAtiva === "jogos" ? undefined : "none" }}>
          <div className="w-full md:max-w-sm space-y-2">
            <label className="block text-sm font-medium text-slate-700">Data/Hora da categoria</label>
            <input
              value={categoriaDataHorario}
              onChange={(e) => setCategoriaDataHorario(e.target.value)}
              type="datetime-local"
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
            />
          </div>
          <button
            type="button"
            disabled={salvandoCategoriaDataHorario}
            onClick={() => void salvarCategoriaDataHorario()}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {salvandoCategoriaDataHorario ? "Salvando…" : "Salvar data/hora"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" style={{ display: abaAtiva === "jogos" ? undefined : "none" }}>
          {classificacao.length === 0 ? (
            <div className="text-sm text-slate-600">Nenhuma classificação disponível (gere jogos e/ou recalcule). Ou gere rodadas na aba <strong className="text-amber-700">Dinâmica / Configuração</strong>.</div>
          ) : (
            classificacao.map((g) => {
              const resumo = resumoJogosPorGrupo.get(g.grupoId);
              const jogosEsperadosPorEquipe = resumo?.jogosEsperadosPorEquipe ?? (g.equipes.length - 1);
              return (
                <div key={g.grupoId} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div>
                      <div className="font-semibold text-slate-900">{g.grupoNome}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {g.equipes.length} equipes • Cada equipe joga {jogosEsperadosPorEquipe} jogos • Total de partidas esperadas: {resumo?.totalPartidasEsperadas ?? "-"}
                      </div>
                    </div>
                    <div className="text-right">
                      {resumo ? (
                        <div className={`inline-flex items-center gap-2 rounded-md px-2 py-1 text-xs font-medium ${
                          resumo.todasBatizadas
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : resumo.equipesComMais.length > 0
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}>
                          {resumo.todasBatizadas
                            ? `✅ ${resumo.totalPartidasExistentes}/${resumo.totalPartidasEsperadas} partidas · Todas as equipes com ${jogosEsperadosPorEquipe} jogos`
                            : resumo.equipesComMais.length > 0
                              ? `⚠️ ${resumo.totalPartidasExistentes}/${resumo.totalPartidasEsperadas} partidas · ${resumo.equipesComMais.length} equipe(s) jogaram MAIS de ${jogosEsperadosPorEquipe} jogos (repetição?)`
                              : `🕒 ${resumo.totalPartidasExistentes}/${resumo.totalPartidasEsperadas} partidas · Faltam ${resumo.equipesComMenos.length} equipe(s) de completar os ${jogosEsperadosPorEquipe} jogos`}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 pr-3 font-medium whitespace-nowrap text-center w-[36px]">#</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap">Equipe</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center w-[52px]" title="Pontos acumulados (vitórias/d. sets)">P</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center w-[64px]" title={`Jogos marcados / Jogos esperados no total (${jogosEsperadosPorEquipe})`}>J</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center">V</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center">SP</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center">GP</th>
                          <th className="py-2 pr-5 font-medium whitespace-nowrap text-center">SG</th>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap text-center">AP%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.equipes.map((e, idx) => {
                          const jogosJogados = (e.jogosJogados ?? 0) + (e.jogosAnulados ?? 0);
                          return (
                            <tr key={e.equipeId} className="border-b border-slate-50">
                              <td className="py-2 pr-3 font-bold text-slate-500 tabular-nums whitespace-nowrap text-center">{idx + 1}º</td>
                              <td className="py-2 pr-5 text-slate-900 whitespace-nowrap leading-tight">
                                <NomeEquipeComSobrenome atletas={equipeAtletasMap.get(e.equipeId)} nomeEquipeFallback={e.equipeNome || e.equipeId.slice(0, 8)} />
                              </td>
                              <td className="py-2 pr-5 font-bold text-slate-900 tabular-nums whitespace-nowrap text-center">{e.pontos}</td>
                              <td className="py-2 pr-5 text-slate-700 tabular-nums whitespace-nowrap text-center" title={`Jogos já jogados (com resultado lançado${e.jogosAnulados ? `, incluindo ${e.jogosAnulados} anulado(s)` : ""}): ${jogosJogados} / ${jogosEsperadosPorEquipe}`}>
                                <span>{jogosJogados}</span>
                                <span className="text-slate-400 font-normal">/{jogosEsperadosPorEquipe}</span>
                              </td>
                              <td className="py-2 pr-5 text-slate-700 tabular-nums whitespace-nowrap text-center">{e.jogosVencidos}</td>
                              <td className="py-2 pr-5 text-slate-700 tabular-nums whitespace-nowrap text-center">{e.setsPro ?? 0}</td>
                              <td className="py-2 pr-5 text-slate-700 tabular-nums whitespace-nowrap text-center">{e.gamesPro ?? 0}</td>
                              <td className="py-2 pr-5 text-slate-700 tabular-nums whitespace-nowrap text-center">{e.saldoGames}</td>
                              <td className="py-2 pr-2 text-slate-700 tabular-nums whitespace-nowrap text-center">
                                {e.jogosJogados > 0 ? `${Math.round((e.pontos / (e.jogosJogados * 3)) * 100)}%` : "0%"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {resumo && (resumo.equipesComMenos.length > 0 || resumo.equipesComMais.length > 0) ? (
                    <details className="mt-3 text-xs">
                      <summary className="cursor-pointer font-medium text-slate-600">
                        {resumo.equipesComMais.length > 0
                          ? `${resumo.equipesComMais.length} equipe(s) jogaram MAIS que ${jogosEsperadosPorEquipe} jogos (possível duplicação)`
                          : `${resumo.equipesComMenos.length} equipe(s) ainda não completaram os ${jogosEsperadosPorEquipe} jogos`}
                      </summary>
                      <ul className="mt-2 space-y-1 pl-4 list-disc text-slate-600">
                        {resumo.equipesComMenos.length > 0 ? (
                          <li>
                            <span className="font-medium">Faltam jogos:</span>{" "}
                            {resumo.equipesComMenos.map((id) => {
                              const eq = g.equipes.find((e) => e.equipeId === id);
                              const cnt = resumo.equipesPorContagem.get(id) ?? 0;
                              return `${eq?.equipeNome || id.slice(0, 8)} (${cnt}/${jogosEsperadosPorEquipe})`;
                            }).join(" · ")}
                          </li>
                        ) : null}
                        {resumo.equipesComMais.length > 0 ? (
                          <li>
                            <span className="font-medium">Jogaram mais que o esperado:</span>{" "}
                            {resumo.equipesComMais.map((id) => {
                              const eq = g.equipes.find((e) => e.equipeId === id);
                              const cnt = resumo.equipesPorContagem.get(id) ?? 0;
                              return `${eq?.equipeNome || id.slice(0, 8)} (${cnt}/${jogosEsperadosPorEquipe})`;
                            }).join(" · ")}
                          </li>
                        ) : null}
                      </ul>
                    </details>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>

      {abaAtiva === "jogos" && fase === "GRUPOS" ? (
        <div className="space-y-4">
          {rodadasView.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 text-sm text-slate-600">Nenhuma partida encontrada.</div>
          ) : (
            rodadasView.map((r) => (
              <div key={r.numero} className="bg-white rounded-xl border border-slate-100 shadow-sm p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 uppercase tracking-wider">Rodada</div>
                    <div className="text-xl font-bold text-slate-900">{ordinalRodada(r.numero)}</div>
                    {r.dataLimite && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <Clock className="h-3 w-3" />
                        Limite: {formatData(r.dataLimite)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => abrirEditarRodada(r.rodadaId ?? null, r.dataLimite)}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Definir limite
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {r.jogos.map((p) => (
                    <div key={p.id} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-all hover:shadow-md">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide text-slate-600">
                              {p.grupoNome ?? "Grupo"}
                            </span>
                            {p.arenaNome ? (
                              <span className="flex items-center gap-1">
                                {p.arenaLogoUrl ? <img src={p.arenaLogoUrl} alt={p.arenaNome ?? "Arena"} className="h-4 w-4 rounded-full object-cover" /> : null}
                                <MapPin className="h-3 w-3 text-slate-400" />
                                {p.arenaNome}
                                {p.quadra && <span className="text-slate-400">• Q. {p.quadra}</span>}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-slate-400">
                                <MapPin className="h-3 w-3" />
                                Local a definir
                              </span>
                            )}
                          </div>
                          {getStatusBadge(p.status, p.dataHorario)}
                        </div>

                        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                          <div className="min-w-0 text-right">
                            <div className="leading-tight break-words">
                              <NomeEquipeComSobrenome atletas={p.equipeAAtletas} nomeEquipeFallback={p.equipeANome || p.equipeAId.slice(0, 8)} />
                            </div>
                          </div>

                          <div className="self-stretch flex items-center justify-center">
                            {p.status === "CANCELADA" ? (
                              <div className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Anulado</div>
                            ) : (
                              renderPlacarResumo(p.detalhesPlacar)
                            )}
                          </div>

                          <div className="min-w-0 text-left">
                            <div className="leading-tight break-words">
                              <NomeEquipeComSobrenome atletas={p.equipeBAtletas} nomeEquipeFallback={p.equipeBNome || p.equipeBId.slice(0, 8)} />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-auto">
                        <div className="text-xs">
                          {p.status === "CANCELADA" ? (
                            <div className="flex items-center gap-1.5 text-slate-400 font-medium">Jogo anulado · não conta pontos</div>
                          ) : p.dataHorario ? (
                            <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              {formatDataHora(p.dataHorario)}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-amber-600 font-medium">
                              <Calendar className="h-3.5 w-3.5" />
                              {p.dataLimite ? `Limite: ${formatData(p.dataLimite)}` : "Sem agendamento"}
                            </div>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <PartidaHeadToHeadButton slug={slug} categoriaId={categoriaId} partidaId={p.id} compact />
                          <button
                            type="button"
                            onClick={() => gerarCardPartida(p)}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                            title="Gerar card da partida"
                          >
                            <ImageIcon className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => gerarCardProgramacao(p)}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                            title="Gerar card de programação"
                          >
                            <FileText className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirAgendamento(p)}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                            title="Agendar"
                          >
                            <Calendar className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditPartida(p)}
                            className={p.status === "CANCELADA" ? "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors" : "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition-colors"}
                          >
                            {p.status === "CANCELADA" ? "Jogo anulado" : "Lançar placar"}
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirAlterarConfronto(p)}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                            title="Alterar confronto"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : abaAtiva === "jogos" ? (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Partidas</h2>
              <p className="text-sm text-slate-600">Fase {fase === "FINAL" ? "Final" : fase}.</p>
            </div>
          </div>
          {(fase === "QUARTAS" || fase === "SEMI") && semifinalistasBye ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-gradient-to-br from-emerald-50 via-white to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <div className="inline-flex items-center justify-center rounded-md bg-emerald-500 text-white p-1.5 shadow-sm">
                  <Trophy className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Semifinalistas classificados (bye)
                  </div>
                  <div className="text-xs text-emerald-700/80">
                    1º e 2º colocados da fase de grupos passam direto para as semifinais.
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="relative rounded-lg border border-emerald-100 bg-white p-4 shadow-sm hover:shadow-md transition-all">
                  <div className="absolute -top-2 -left-2 inline-flex items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 shadow-sm">
                    #1
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    1º colocado
                  </div>
                  <div className="font-semibold text-slate-900 leading-tight">
                    {semifinalistasBye.s1.equipeNome}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 border border-emerald-100 px-2 py-1 text-[11px] font-medium text-emerald-800">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Classificado direto (bye)
                  </div>
                  <div className="mt-2 text-xs text-slate-500">
                    Aguardando o pior classificado entre os vencedores das quartas
                  </div>
                </div>
                <div className="relative rounded-lg border border-emerald-100 bg-white p-4 shadow-sm hover:shadow-md transition-all">
                  <div className="absolute -top-2 -left-2 inline-flex items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 shadow-sm">
                    #2
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    2º colocado
                  </div>
                  <div className="font-semibold text-slate-900 leading-tight">
                    {semifinalistasBye.s2.equipeNome}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 border border-emerald-100 px-2 py-1 text-[11px] font-medium text-emerald-800">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Classificado direto (bye)
                  </div>
                  <div className="mt-2 text-xs text-slate-500">
                    Aguardando o outro vencedor das quartas
                  </div>
                </div>
              </div>
            </div>
          ) : null}
          {fase === "SEMI" && partidasFiltradas.length === 0 && semifinalistasBye ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                    Preview — Semifinais
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Os confrontos serão gerados automaticamente após o encerramento das quartas de final.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-50 text-amber-700 border-amber-100">
                  A definir
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { equipe: semifinalistasBye.s1, seed: "1º colocado geral" },
                  { equipe: semifinalistasBye.s2, seed: "2º colocado geral" },
                ].map((item, idx) => (
                  <div key={`preview-semi-super-${item.equipe.equipeId}`} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide text-slate-600">
                            Semifinal
                          </span>
                          <span className="text-slate-400">• Jogo {idx + 1}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-50 text-amber-700 border-amber-100">
                          A definir
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4 mb-4">
                        <div className="flex-1 text-right">
                          <div className="leading-tight">
                            <div className="font-semibold text-slate-900">{item.equipe.equipeNome}</div>
                            <div className="mt-1 text-[11px] text-emerald-700 inline-flex items-center gap-1">
                              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                              {item.seed}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-center justify-center min-w-[3rem]">
                          <span className="text-lg font-bold text-slate-400 font-mono tracking-tight bg-slate-50 px-2 py-1 rounded-md border border-slate-100">
                            vs
                          </span>
                        </div>

                        <div className="flex-1 text-left">
                          <div className="leading-tight">
                            <div className="font-medium text-slate-400 italic">
                              Aguardando vencedor...
                            </div>
                            <div className="mt-1 text-[11px] text-slate-400">
                              Quartas de final
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-auto">
                      <div className="text-xs flex items-center gap-1.5 text-amber-600 font-medium">
                        <Calendar className="h-3.5 w-3.5" />
                        Local e horário a definir
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {partidasFiltradas.length === 0 ? (
            <div className="mt-4 py-10 text-center text-slate-500">
              {fase === "SEMI" && semifinalistasBye
                ? "Confrontos das semifinais serão gerados após o término das quartas de final."
                : "Nenhuma partida encontrada."}
            </div>
          ) : fase === "FINAL" ? (
            <div className="mt-4 space-y-6">
              {partidasAgrupadasDecisivas.map((grupo) => (
                <section key={grupo.titulo} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">{grupo.titulo}</h3>
                    <span className="text-xs font-medium text-slate-500">{grupo.partidas.length} jogo(s)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {grupo.partidas.map((p) => (
                      <div key={p.id} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-all hover:shadow-md">
                        <div>
                          <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide text-slate-600">
                                {labelFasePartida(p.fase)}
                              </span>
                              {p.arenaNome ? (
                                <span className="flex items-center gap-1">
                                  {p.arenaLogoUrl ? <img src={p.arenaLogoUrl} alt={p.arenaNome ?? "Arena"} className="h-4 w-4 rounded-full object-cover" /> : null}
                                  <MapPin className="h-3 w-3 text-slate-400" />
                                  {p.arenaNome}
                                  {p.quadra && <span className="text-slate-400">• Q. {p.quadra}</span>}
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-slate-400">
                                  <MapPin className="h-3 w-3" />
                                  Local a definir
                                </span>
                              )}
                            </div>
                            {getStatusBadge(p.status, p.dataHorario)}
                          </div>

                          <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                            <div className="min-w-0 text-right">
                              <div className="leading-tight break-words">
                                <NomeEquipeComSobrenome atletas={p.equipeAAtletas} nomeEquipeFallback={p.equipeANome || p.equipeAId.slice(0, 8)} />
                              </div>
                            </div>

                            <div className="self-stretch flex items-center justify-center">
                              {p.status === "CANCELADA" ? (
                              <div className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Anulado</div>
                            ) : (
                              renderPlacarResumo(p.detalhesPlacar)
                            )}
                            </div>

                            <div className="min-w-0 text-left">
                              <div className="leading-tight break-words">
                                <NomeEquipeComSobrenome atletas={p.equipeBAtletas} nomeEquipeFallback={p.equipeBNome || p.equipeBId.slice(0, 8)} />
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-auto">
                          <div className="text-xs">
                            {p.status === "CANCELADA" ? (
                              <div className="flex items-center gap-1.5 text-slate-400 font-medium">Jogo anulado · não conta pontos</div>
                            ) : p.dataHorario ? (
                              <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                {formatDataHora(p.dataHorario)}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-amber-600 font-medium">
                                <Calendar className="h-3.5 w-3.5" />
                                {p.dataLimite ? `Limite: ${formatData(p.dataLimite)}` : "Sem agendamento"}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <PartidaHeadToHeadButton slug={slug} categoriaId={categoriaId} partidaId={p.id} compact />
                            <button
                              type="button"
                              onClick={() => gerarCardPartida(p)}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                              title="Gerar card da partida"
                            >
                              <ImageIcon className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirAgendamento(p)}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                              title="Agendar"
                            >
                              <Calendar className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => startEditPartida(p)}
                              className={p.status === "CANCELADA" ? "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors" : "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition-colors"}
                            >
                              {p.status === "CANCELADA" ? "Jogo anulado" : "Lançar placar"}
                            </button>

                            <button
                              type="button"
                              onClick={() => abrirAlterarConfronto(p)}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                              title="Alterar confronto"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {partidasFiltradas.map((p) => (
                <div key={p.id} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-all hover:shadow-md">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                        {p.arenaNome ? (
                              <span className="flex items-center gap-1">
                                {p.arenaLogoUrl ? <img src={p.arenaLogoUrl} alt={p.arenaNome ?? "Arena"} className="h-4 w-4 rounded-full object-cover" /> : null}
                                <MapPin className="h-3 w-3 text-slate-400" />
                                {p.arenaNome}
                                {p.quadra && <span className="text-slate-400">• Q. {p.quadra}</span>}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-slate-400">
                                <MapPin className="h-3 w-3" />
                                Local a definir
                              </span>
                            )}
                          </div>
                          {getStatusBadge(p.status, p.dataHorario)}
                        </div>

                    <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                      <div className="min-w-0 text-right">
                        <div className="leading-tight break-words">
                          <NomeEquipeComSobrenome atletas={p.equipeAAtletas} nomeEquipeFallback={p.equipeANome || p.equipeAId.slice(0, 8)} />
                        </div>
                      </div>

                      <div className="self-stretch flex items-center justify-center">
                        {p.status === "CANCELADA" ? (
                              <div className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Anulado</div>
                            ) : (
                              renderPlacarResumo(p.detalhesPlacar)
                            )}
                      </div>

                      <div className="min-w-0 text-left">
                        <div className="leading-tight break-words">
                          <NomeEquipeComSobrenome atletas={p.equipeBAtletas} nomeEquipeFallback={p.equipeBNome || p.equipeBId.slice(0, 8)} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-auto">
                    <div className="text-xs">
                      {p.status === "CANCELADA" ? (
                            <div className="flex items-center gap-1.5 text-slate-400 font-medium">Jogo anulado · não conta pontos</div>
                          ) : p.dataHorario ? (
                            <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                              <Calendar className="h-3.5 w-3.5 text-slate-400" />
                              {formatDataHora(p.dataHorario)}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-amber-600 font-medium">
                              <Calendar className="h-3.5 w-3.5" />
                              {p.dataLimite ? `Limite: ${formatData(p.dataLimite)}` : "Sem agendamento"}
                            </div>
                          )}
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <PartidaHeadToHeadButton slug={slug} categoriaId={categoriaId} partidaId={p.id} compact />
                      <button
                        type="button"
                        onClick={() => gerarCardPartida(p)}
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                        title="Gerar card da partida"
                      >
                        <ImageIcon className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirAgendamento(p)}
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                        title="Agendar"
                      >
                        <Calendar className="h-4 w-4" />
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => startEditPartida(p)}
                        className={p.status === "CANCELADA" ? "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors" : "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition-colors"}
                      >
                        {p.status === "CANCELADA" ? "Jogo anulado" : "Lançar placar"}
                      </button>
                      
                      <button
                        type="button"
                        onClick={() => abrirAlterarConfronto(p)}
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                        title="Alterar confronto"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {editRodadaId &&
        (() => {
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setEditRodadaId(null)}>
              <div
                className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-lg max-h-[90dvh] overflow-y-auto overscroll-contain"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 uppercase tracking-wider">Editar rodada</div>
                      <div className="text-lg font-bold text-slate-900">Definir data limite</div>
                      <div className="text-sm text-slate-600 mt-1">
                        Isso atualizará a data limite de todos os jogos desta rodada.
                      </div>
                    </div>
                    <button type="button" onClick={() => setEditRodadaId(null)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                      <X className="h-4 w-4" />
                      Fechar
                    </button>
                  </div>

                  <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Data limite</label>
                      <input
                        value={rodadaDataLimite}
                        onChange={(e) => setRodadaDataLimite(e.target.value)}
                        type="date"
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                      />
                    </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditRodadaId(null)}
                      className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          setSalvandoRodada(true);
                          setErro(null);
                          const toIso = (v: string) => (v.trim() ? new Date(v).toISOString() : null);
                          const res = await fetch(
                            `/api/v1/torneios/${slug}/categorias/${categoriaId}/rodadas/${editRodadaId}`,
                            {
                              method: "PUT",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                dataLimite: toIso(rodadaDataLimite),
                              }),
                            }
                          );
                          const payload = (await res.json().catch(() => null)) as any;
                          if (!res.ok) throw new Error(payload?.error || "Falha ao salvar rodada");
                          await carregarPartidas();
                          setEditRodadaId(null);
                        } catch (e: any) {
                          setErro(e?.message || "Erro inesperado");
                        } finally {
                          setSalvandoRodada(false);
                        }
                      }}
                      disabled={salvandoRodada}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {salvandoRodada ? "Salvando…" : "Salvar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {editConfrontoId &&
        (() => {
          const partida = partidas.find((p) => p.id === editConfrontoId);
          if (!partida) return null;
          const started =
            partida.status !== "AGENDADA" ||
            Boolean(partida.vencedorId) ||
            (partida.placarA ?? 0) !== 0 ||
            (partida.placarB ?? 0) !== 0 ||
            (Array.isArray(partida.detalhesPlacar) && partida.detalhesPlacar.length > 0);
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setEditConfrontoId(null)}>
              <div
                className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[85dvh] overflow-y-auto"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 uppercase tracking-wider">Alterar confronto</div>
                      <div className="text-lg font-bold text-slate-900 leading-tight">
                        <NomeEquipeComSobrenome atletas={partida.equipeAAtletas} nomeEquipeFallback={partida.equipeANome || partida.equipeAId.slice(0, 8)} tamanho="lg" /> <span className="text-slate-400 mx-2">vs</span>{" "}
                        <NomeEquipeComSobrenome atletas={partida.equipeBAtletas} nomeEquipeFallback={partida.equipeBNome || partida.equipeBId.slice(0, 8)} tamanho="lg" />
                      </div>
                      <div className="text-sm text-slate-600 mt-1">
                        {partida.fase === "GRUPOS"
                          ? started
                            ? "Este jogo já possui placar/andamento. A alteração mantém o placar e troca as duplas."
                            : "A alteração troca as duplas deste jogo."
                          : "Disponível apenas para jogos sem placar no mata-mata."}
                      </div>
                    </div>
                    <button type="button" onClick={() => setEditConfrontoId(null)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                      <X className="h-4 w-4" />
                      Fechar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Dupla A</label>
                      <select
                        value={confrontoEquipeAId}
                        onChange={(e) => setConfrontoEquipeAId(e.target.value)}
                        disabled={carregandoEquipes}
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white disabled:opacity-50"
                      >
                        {equipes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Dupla B</label>
                      <select
                        value={confrontoEquipeBId}
                        onChange={(e) => setConfrontoEquipeBId(e.target.value)}
                        disabled={carregandoEquipes}
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white disabled:opacity-50"
                      >
                        {equipes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                    <div className="text-sm text-slate-700">
                      {partida.fase === "GRUPOS"
                        ? "Modo manutenção: permite trocar duplas mesmo que fiquem repetidas temporariamente (corrija antes de gerar rodadas restantes)."
                        : "Modo manutenção: permite reorganizar confrontos da fase antes do início dos jogos, mesmo com repetição temporária de duplas."}
                    </div>
                    <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={modoManutencaoConfronto}
                        onChange={(e) => setModoManutencaoConfronto(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Ativar
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button type="button" onClick={() => setEditConfrontoId(null)} className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          setSalvandoConfronto(true);
                          setErro(null);
                          if (partida.fase !== "GRUPOS" && started) {
                            throw new Error("Não é possível alterar confronto no mata-mata após iniciar/lançar placar");
                          }
                          if (partida.fase === "GRUPOS" && started) {
                            const ok = confirm("Este jogo já tem placar/andamento. Alterar o confronto manterá o placar atual e trocará as duplas. Continuar?");
                            if (!ok) return;
                          }
                          const res = await fetch(
                            `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${partida.id}/alterar-confronto`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                equipeAId: confrontoEquipeAId,
                                equipeBId: confrontoEquipeBId,
                                force:
                                  partida.fase === "GRUPOS"
                                    ? started || modoManutencaoConfronto
                                    : modoManutencaoConfronto,
                                preservarPlacar: partida.fase === "GRUPOS" && started,
                              }),
                            }
                          );
                          const payload = (await res.json().catch(() => null)) as any;
                          if (!res.ok) throw new Error(payload?.error || "Falha ao alterar confronto");
                          await carregarPartidas();
                          await carregarResultadoFinal();
                          setEditConfrontoId(null);
                        } catch (e: any) {
                          setErro(e?.message || "Erro inesperado");
                        } finally {
                          setSalvandoConfronto(false);
                        }
                      }}
                      disabled={salvandoConfronto || carregandoEquipes || !confrontoEquipeAId || !confrontoEquipeBId || confrontoEquipeAId === confrontoEquipeBId}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {salvandoConfronto ? "Salvando…" : "Salvar confronto"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {editAgendamentoId &&
        (() => {
          const partida = partidas.find((p) => p.id === editAgendamentoId);
          if (!partida) return null;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setEditAgendamentoId(null)}>
              <div
                className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[85dvh] overflow-y-auto"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 uppercase tracking-wider">Agendamento</div>
                      <div className="text-lg font-bold text-slate-900 leading-tight">
                        <NomeEquipeComSobrenome atletas={partida.equipeAAtletas} nomeEquipeFallback={partida.equipeANome || partida.equipeAId.slice(0, 8)} tamanho="lg" /> <span className="text-slate-400 mx-2">vs</span>{" "}
                        <NomeEquipeComSobrenome atletas={partida.equipeBAtletas} nomeEquipeFallback={partida.equipeBNome || partida.equipeBId.slice(0, 8)} tamanho="lg" />
                      </div>
                    </div>
                    <button type="button" onClick={() => setEditAgendamentoId(null)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                      <X className="h-4 w-4" />
                      Fechar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Arena</label>
                      <select
                        value={agendaArenaId}
                        onChange={(e) => setAgendaArenaId(e.target.value)}
                        disabled={carregandoArenas}
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white disabled:opacity-50"
                      >
                        <option value="">{arenas.length === 0 ? "Nenhuma arena disponível" : "Selecione uma arena"}</option>
                        {arenas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nome}
                          </option>
                        ))}
                      </select>
                      {agendaArenaId && arenas.find((a) => a.id === agendaArenaId)?.logoUrl ? (
                        <div className="flex items-center gap-2 text-xs text-slate-600">
                          <img
                            src={arenas.find((a) => a.id === agendaArenaId)?.logoUrl || ""}
                            alt={arenas.find((a) => a.id === agendaArenaId)?.nome || "Arena"}
                            className="h-5 w-5 rounded-full object-cover"
                          />
                          {arenas.find((a) => a.id === agendaArenaId)?.nome}
                        </div>
                      ) : null}
                      <div className="text-xs text-slate-500">
                        Cadastre arenas em <Link href={`/admin/torneios/${slug}/arenas`} className="underline">Arenas</Link>.
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Quadra (opcional)</label>
                      <input
                        value={agendaQuadra}
                        onChange={(e) => setAgendaQuadra(e.target.value)}
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                        placeholder="Ex: Quadra 1"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Data e horário agendados</label>
                      <input
                        value={agendaDataHorario}
                        onChange={(e) => setAgendaDataHorario(e.target.value)}
                        type="datetime-local"
                        step={60}
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Data limite</label>
                      <input
                        value={agendaDataLimite}
                        onChange={(e) => setAgendaDataLimite(e.target.value)}
                        type="date"
                        className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditAgendamentoId(null)}
                      className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          setSalvandoAgendamento(true);
                          setErro(null);
                          if (agendaDataHorario.trim() && !agendaArenaId) throw new Error("Selecione uma arena para agendar a partida");
                          const toIsoDateTime = (v: string) => (v.trim() ? new Date(v).toISOString() : null);
                          const toIsoDate = (v: string) => (v.trim() ? new Date(`${v}T00:00:00`).toISOString() : null);
                          const res = await fetch(
                            `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${partida.id}/agendamento`,
                            {
                              method: "PUT",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                arenaId: agendaArenaId || null,
                                quadra: agendaQuadra.trim() || null,
                                dataHorario: toIsoDateTime(agendaDataHorario),
                                dataLimite: toIsoDate(agendaDataLimite),
                              }),
                            }
                          );
                          const payload = (await res.json().catch(() => null)) as any;
                          if (!res.ok) throw new Error(payload?.error || "Falha ao salvar agendamento");
                          await carregarPartidas();
                          setEditAgendamentoId(null);
                        } catch (e: any) {
                          setErro(e?.message || "Erro inesperado");
                        } finally {
                          setSalvandoAgendamento(false);
                        }
                      }}
                      disabled={salvandoAgendamento}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {salvandoAgendamento ? "Salvando…" : "Salvar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {editPartidaId &&
        (() => {
          const partida = partidas.find((p) => p.id === editPartidaId);
          if (!partida) return null;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setEditPartidaId(null)}>
              <div
                className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[85dvh] overflow-y-auto"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 uppercase tracking-wider">Lançar placar</div>
                      <div className="text-lg font-bold text-slate-900 leading-tight">
                        <NomeEquipeComSobrenome atletas={partida.equipeAAtletas} nomeEquipeFallback={partida.equipeANome || partida.equipeAId.slice(0, 8)} tamanho="lg" /> <span className="text-slate-400 mx-2">vs</span>{" "}
                        <NomeEquipeComSobrenome atletas={partida.equipeBAtletas} nomeEquipeFallback={partida.equipeBNome || partida.equipeBId.slice(0, 8)} tamanho="lg" />
                      </div>
                    </div>
                    <button type="button" onClick={() => setEditPartidaId(null)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                      <X className="h-4 w-4" />
                      Fechar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700">Set 1</label>
                      <div className="flex items-center gap-2">
                        <input value={formPlacar.s1a} onChange={(e) => setFormPlacar((p) => ({ ...p, s1a: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                        <span className="text-slate-400">x</span>
                        <input value={formPlacar.s1b} onChange={(e) => setFormPlacar((p) => ({ ...p, s1b: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                      </div>
                      {showTb1 && (
                        <div className="pt-2">
                          <div className="text-xs text-slate-500 mb-1">Tie-break</div>
                          <div className="flex items-center gap-2">
                            <input value={formPlacar.tb1a} onChange={(e) => setFormPlacar((p) => ({ ...p, tb1a: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                            <span className="text-slate-400">x</span>
                            <input value={formPlacar.tb1b} onChange={(e) => setFormPlacar((p) => ({ ...p, tb1b: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                          </div>
                        </div>
                      )}
                    </div>

                    {melhorDe === 3 && (
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-slate-700">Set 2</label>
                        <div className="flex items-center gap-2">
                          <input value={formPlacar.s2a} onChange={(e) => setFormPlacar((p) => ({ ...p, s2a: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                          <span className="text-slate-400">x</span>
                          <input value={formPlacar.s2b} onChange={(e) => setFormPlacar((p) => ({ ...p, s2b: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                        </div>
                        {showTb2 && (
                          <div className="pt-2">
                            <div className="text-xs text-slate-500 mb-1">Tie-break</div>
                            <div className="flex items-center gap-2">
                              <input value={formPlacar.tb2a} onChange={(e) => setFormPlacar((p) => ({ ...p, tb2a: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                              <span className="text-slate-400">x</span>
                              <input value={formPlacar.tb2b} onChange={(e) => setFormPlacar((p) => ({ ...p, tb2b: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {melhorDe === 3 && (
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-slate-700">{superTie ? "Super tie" : "Set 3"}</label>
                        <div className="flex items-center gap-2">
                          <input value={formPlacar.s3a} onChange={(e) => setFormPlacar((p) => ({ ...p, s3a: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                          <span className="text-slate-400">x</span>
                          <input value={formPlacar.s3b} onChange={(e) => setFormPlacar((p) => ({ ...p, s3b: e.target.value }))} type="number" className="w-24 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {fase === "GRUPOS" && (
                      <button
                        type="button"
                        onClick={async () => {
                        const anular = partida.status !== "CANCELADA";
                        const msg = anular
                          ? "Anular este jogo? Ninguém pontua, não há vencedor e ele não conta nas estatísticas nem no histórico de confrontos. Dá para reativar depois."
                          : "Reativar este jogo? Ele volta a ficar agendado, sem placar.";
                        if (!window.confirm(msg)) return;
                        try {
                          setSalvandoPartida(true);
                          setErro(null);
                          const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${partida.id}/anular`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ anular }),
                          });
                          const payload = (await res.json().catch(() => null)) as any;
                          if (!res.ok) throw new Error(payload?.error || "Falha ao anular o jogo");
                          await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
                          const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                          if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                          await carregarPartidas();
                          setEditPartidaId(null);
                        } catch (e: any) {
                          setErro(e?.message || "Erro inesperado");
                        } finally {
                          setSalvandoPartida(false);
                        }
                      }}
                        disabled={salvandoPartida}
                        className="mr-auto inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {partida.status === "CANCELADA" ? "Reativar jogo" : "Anular jogo"}
                      </button>
                    )}
                    <button type="button" onClick={() => setEditPartidaId(null)} className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                      Cancelar
                    </button>
                    {fase !== "GRUPOS" && (partida.status === "FINALIZADA" || partida.status === "WO") && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            setSalvandoPartida(true);
                            setErro(null);
                            const res = await fetch(
                              `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${partida.id}/cancelar-placar`,
                              { method: "POST" }
                            );
                            const payload = (await res.json().catch(() => null)) as any;
                            if (!res.ok) throw new Error(payload?.error || "Falha ao cancelar placar");
                            await carregarPartidas();
                            await carregarResultadoFinal();
                            setEditPartidaId(null);
                          } catch (e: any) {
                            setErro(e?.message || "Erro inesperado");
                          } finally {
                            setSalvandoPartida(false);
                          }
                        }}
                        disabled={salvandoPartida}
                        className="inline-flex items-center justify-center rounded-md border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Cancelar placar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => salvarPlacar(partida)}
                      disabled={salvandoPartida}
                      className="inline-flex items-center justify-center gap-2 rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {salvandoPartida ? "Salvando…" : "Salvar placar"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
