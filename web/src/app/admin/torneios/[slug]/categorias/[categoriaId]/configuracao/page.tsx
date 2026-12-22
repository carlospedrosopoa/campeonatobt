"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowLeft, Repeat, ArrowUp, Banknote, Calendar, Crown, FileText, Gamepad2, ImageIcon, MapPin, Network, Pencil, Save, Settings, Shuffle, Smartphone, Swords, TrendingUp, Trophy, Trash2, X, ChevronDown, ChevronRight } from "lucide-react";
import { CategoriaHeader } from "@/components/admin/categoria-header";
import { Alert, Button, Card } from "@/components/admin/ui";
import { gerarCardPartidaAdmin } from "@/lib/match-card-client";
import { abrirTabelaJogosPdfPorChaves } from "@/lib/jogos-tabela-pdf-client";
import { exportarPlanilhaContingenciaCategoria } from "@/lib/jogos-contingencia-excel-client";
import { isRegrasBeachTennisSets, isRegrasVoleiSets, obterRegrasPartidaEfetivas, type FasePartida, type RegrasPartidaConfig, type RegrasPartidaPorFase } from "@/lib/regras-partida";
import { PartidaHeadToHeadButton } from "@/components/admin/PartidaHeadToHeadButton";
import { NomeEquipeComSobrenome } from "@/lib/nome-atleta";
import { TAMANHOS_RODIZIO_COMPLETO } from "@/lib/americano";

type Categoria = {
  id: string;
  torneioId: string;
  nome: string;
  genero: "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
  valorInscricao: string | null;
  vagasMaximas: number | null;
};

type CategoriaConfig = {
  versao: 1;
  formato: "GRUPOS" | "MATA_MATA" | "LIGA" | "AMERICANO";
  tipoParticipacao?: "DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES";
  americano?: { jogosPorAtleta: number; final: boolean; rodizioCompleto?: boolean; semifinal?: boolean };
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
  desempate?: string[];
};

type GrupoClassificacao = {
  grupoId: string;
  grupoNome: string;
  equipes: {
    equipeId: string;
    equipeNome?: string;
    pontos: number;
    jogosJogados: number;
    jogosVencidos: number;
    jogosPerdidos: number;
    saldoGames: number;
    gamesPro?: number;
    setsPro?: number;
    cabecaChave?: boolean;
  }[];
};

type Partida = {
  id: string;
  fase: string;
  status: string;
  rodadaId?: string | null;
  rodadaNome?: string | null;
  rodadaNumero?: number | null;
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

type Inscricao = {
  status: string;
  equipe: {
    id: string;
    nome: string | null;
    atletas?: { id: string; nome: string }[];
  };
};

type Arena = { id: string; nome: string; logoUrl?: string | null };

type ResultadoFinal = { campeao: string; vice: string } | null;

type ManualTieBreakGroupItem = {
  equipeId: string;
  equipeNome: string;
  grupoId: string;
  grupoNome: string;
  rankGrupo: number;
  pontos: number;
  saldoGames: number;
  gamesPro: number;
  setsPro: number;
  vitorias: number;
  jogosJogados?: number;
  apPercent?: number;
  vitoriasPercent?: number;
  saldoGamesPorJogo?: number;
  gamesProPorJogo?: number;
};

type ManualTieBreakGroup = {
  key: string;
  label: string;
  rankGrupo: number;
  items: ManualTieBreakGroupItem[];
};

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
      {status}
    </span>
  );
};

function nomeGrupoPorIndice(index: number) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (index < letters.length) return `Grupo ${letters[index]}`;
  const first = Math.floor(index / letters.length) - 1;
  const second = index % letters.length;
  return `Grupo ${letters[first] ?? "A"}${letters[second]}`;
}

function calcularQuantidadeGruposEsperada(totalEquipes: number, config: CategoriaConfig | null) {
  const tamanhoAlvo = config?.grupos?.tamanhoAlvo ?? 4;
  const qtdManual = config?.grupos?.modo === "MANUAL" ? config.grupos?.quantidade : undefined;
  return qtdManual && qtdManual > 0 ? qtdManual : Math.max(1, Math.ceil(totalEquipes / tamanhoAlvo));
}

function calcularTamanhosEsperados(totalEquipes: number, qtdGrupos: number) {
  const base = Math.floor(totalEquipes / qtdGrupos);
  const extras = totalEquipes % qtdGrupos;
  return Array.from({ length: qtdGrupos }, (_, index) => base + (index < extras ? 1 : 0));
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

export default function AdminCategoriaJogosPage() {
  const params = useParams<{ slug: string; categoriaId: string }>();
  const slug = params.slug;
  const categoriaId = params.categoriaId;
  const router = useRouter();
  const searchParams = useSearchParams();

  const [categoria, setCategoria] = useState<Categoria | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const [config, setConfig] = useState<CategoriaConfig | null>(null);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [gerandoGrupos, setGerandoGrupos] = useState(false);
  const [recalculando, setRecalculando] = useState(false);
  const [gerandoMataMata, setGerandoMataMata] = useState(false);
  const [quadrasAmericano, setQuadrasAmericano] = useState(2);
  const [gerandoAmericano, setGerandoAmericano] = useState<"gerar" | "final" | null>(null);
  const [avisoAmericano, setAvisoAmericano] = useState<string | null>(null);
  const [gerandoProximaFase, setGerandoProximaFase] = useState(false);
  const [resetando, setResetando] = useState(false);

  const [manualTieBreakOpen, setManualTieBreakOpen] = useState(false);
  const [manualTieBreakGroups, setManualTieBreakGroups] = useState<ManualTieBreakGroup[]>([]);
  const [manualTieBreakOrder, setManualTieBreakOrder] = useState<Record<string, string[]>>({});
  const [confirmandoManualTieBreak, setConfirmandoManualTieBreak] = useState(false);

  const [classificacao, setClassificacao] = useState<GrupoClassificacao[]>([]);

  const [fasePartidas, setFasePartidas] = useState<"GRUPOS" | "OITAVAS" | "QUARTAS" | "SEMI" | "FINAL">("GRUPOS");
  const [partidas, setPartidas] = useState<Partida[]>([]);
  const [carregandoPartidas, setCarregandoPartidas] = useState(false);
  const [filtroAtletaId, setFiltroAtletaId] = useState("");

  const [resultadoFinal, setResultadoFinal] = useState<ResultadoFinal>(null);

  const [editPartidaId, setEditPartidaId] = useState<string | null>(null);
  const [editPartidaFase, setEditPartidaFase] = useState<string | null>(null);
  const [pendingOpenPartidaId, setPendingOpenPartidaId] = useState<string | null>(null);
  const [salvandoPartida, setSalvandoPartida] = useState(false);
  const [editConfrontoId, setEditConfrontoId] = useState<string | null>(null);
  const [salvandoConfronto, setSalvandoConfronto] = useState(false);
  const [editAgendamentoId, setEditAgendamentoId] = useState<string | null>(null);
  const [salvandoAgendamento, setSalvandoAgendamento] = useState(false);
  const [equipes, setEquipes] = useState<{ id: string; nome: string }[]>([]);
  const [carregandoEquipes, setCarregandoEquipes] = useState(false);
  const [arenas, setArenas] = useState<Arena[]>([]);
  const [carregandoArenas, setCarregandoArenas] = useState(false);
  const [agendaArenaId, setAgendaArenaId] = useState("");
  const [agendaQuadra, setAgendaQuadra] = useState("");
  const [agendaDataHorario, setAgendaDataHorario] = useState("");
  const [agendaDataLimite, setAgendaDataLimite] = useState("");
  const [confrontoEquipeAId, setConfrontoEquipeAId] = useState("");
  const [confrontoEquipeBId, setConfrontoEquipeBId] = useState("");
  const [modoManutencaoConfronto, setModoManutencaoConfronto] = useState(false);
  const [trocaGruposOpen, setTrocaGruposOpen] = useState(false);
  const [trocaGrupoEquipeAId, setTrocaGrupoEquipeAId] = useState("");
  const [trocaGrupoEquipeBId, setTrocaGrupoEquipeBId] = useState("");
  const [salvandoTrocaGrupos, setSalvandoTrocaGrupos] = useState(false);
  const [montagemGruposOpen, setMontagemGruposOpen] = useState(false);
  const [montagemGruposLinhas, setMontagemGruposLinhas] = useState<
    { equipeId: string; equipeNome: string; atletas: string[]; grupoNome: string; cabecaChave?: boolean }[]
  >([]);
  const [carregandoMontagemGrupos, setCarregandoMontagemGrupos] = useState(false);
  const [salvandoMontagemGrupos, setSalvandoMontagemGrupos] = useState(false);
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
    s4a: "",
    s4b: "",
    s5a: "",
    s5b: "",
  });
  const [fotoUrl, setFotoUrl] = useState("");
  const [transmissaoUrl, setTransmissaoUrl] = useState("");
  const [torneioNome, setTorneioNome] = useState("Torneio");
  const [torneioEsporteNome, setTorneioEsporteNome] = useState<string | null>(null);
  const [torneioTemplateUrl, setTorneioTemplateUrl] = useState<string | null>(null);
  const [torneioBannerUrl, setTorneioBannerUrl] = useState<string | null>(null);
  const [torneioCardApenasComFotos, setTorneioCardApenasComFotos] = useState(false);
  const [torneioLayoutCards, setTorneioLayoutCards] = useState<string | null>(null);
  const [gerandoRelatorioJogos, setGerandoRelatorioJogos] = useState(false);
  const [gerandoPlanilhaContingencia, setGerandoPlanilhaContingencia] = useState(false);
  const [gerandoRelatorioClassificacao, setGerandoRelatorioClassificacao] = useState(false);
  const [configSalvaJson, setConfigSalvaJson] = useState<string | null>(null);
  const [equipesAprovadasQtd, setEquipesAprovadasQtd] = useState<number | null>(null);

  // quantidade de inscricoes aprovadas, para o resumo da divisao em grupos
  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`, { cache: "no-store" });
        if (!res.ok) return;
        const rows = ((await res.json().catch(() => null)) ?? []) as Inscricao[];
        if (ativo) setEquipesAprovadasQtd(rows.filter((item) => item.status === "APROVADA").length);
      } catch {
        // resumo e opcional
      }
    })();
    return () => {
      ativo = false;
    };
  }, [slug, categoriaId]);

  function moverEquipeManualTieBreak(params: { groupKey: string; equipeId: string; delta: number }) {
    setManualTieBreakOrder((prev) => {
      const atual = prev[params.groupKey] ? [...prev[params.groupKey]] : [];
      const idx = atual.indexOf(params.equipeId);
      if (idx < 0) return prev;
      const next = idx + params.delta;
      if (next < 0 || next >= atual.length) return prev;
      const copy = [...atual];
      const temp = copy[next];
      copy[next] = copy[idx];
      copy[idx] = temp;
      return { ...prev, [params.groupKey]: copy };
    });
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
    if (regras?.melhorDe === 1 && (regras as any)?.somaGames === 5) return "1SET_SOMA_5";
    if (regras?.melhorDe === 1 && regras?.gamesPorSet === 6 && regras?.tiebreak?.habilitado === false) return "1SET_6_SEM_TB";
    if (regras?.melhorDe === 1 && regras?.gamesPorSet === 5 && regras?.tiebreak?.habilitado === false) return "1SET_5_SEM_TB";
    if (regras?.melhorDe === 1 && regras?.gamesPorSet === 4 && regras?.tiebreak?.habilitado === false) return "1SET_4_SEM_TB";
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
    if (valor === "1SET_SOMA_5") {
      return {
        tipo: "BT_SETS",
        melhorDe: 1,
        gamesPorSet: 5,
        tiebreak: { habilitado: false, em: 5, ate: 0, diffMin: 2 },
        superTiebreakDecisivo: { habilitado: false, ate: 10, diffMin: 2 },
        incluirSuperTieEmGames: false,
        somaGames: 5,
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
    if (valor === "1SET_4_SEM_TB") {
      return {
        tipo: "BT_SETS",
        melhorDe: 1,
        gamesPorSet: 4,
        tiebreak: { habilitado: false, em: 4, ate: 0, diffMin: 2 },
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

  const ehVoleiPraia = useMemo(() => isEsporteVoleiPraia(torneioEsporteNome), [torneioEsporteNome]);
  const regraJogoSelecionada = useMemo(
    () => (ehVoleiPraia && !REGRAS_VOLEI_PRAIA.includes(getRegraJogoValue(config?.regrasPartida)) ? REGRA_JOGO_VOLEI_PRAIA : getRegraJogoValue(config?.regrasPartida)),
    [ehVoleiPraia, config]
  );

  async function carregarCategoria() {
    const resCat = await fetch(`/api/v1/torneios/${slug}/categorias`, { cache: "no-store" });
    if (!resCat.ok) {
      const msg = await resCat.json().catch(() => null);
      throw new Error(msg?.error || "Falha ao carregar categoria");
    }
    const cats = (await resCat.json()) as Categoria[];
    return cats.find((c) => c.id === categoriaId) ?? null;
  }

  async function carregarConfigEClassificacao() {
    const [resConfig, resClass] = await Promise.all([
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, { cache: "no-store" }),
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" }),
    ]);

    if (resConfig.ok) {
      const configCarregada = (await resConfig.json()) as CategoriaConfig;
      setConfig(configCarregada);
      setConfigSalvaJson(JSON.stringify(configCarregada));
    }
    if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
  }

  async function carregarPartidas(fase?: typeof fasePartidas) {
    try {
      setCarregandoPartidas(true);
      const faseQuery = fase ?? fasePartidas;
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
        setErro(null);
        const resTorneio = await fetch(`/api/v1/torneios/${slug}`, { cache: "no-store" });
        if (resTorneio.ok) {
          const t = (await resTorneio.json()) as any;
          if (t?.nome) setTorneioNome(String(t.nome));
          setTorneioEsporteNome((t?.esporteNome as string | null | undefined) ?? null);
          setTorneioTemplateUrl((t?.templateUrl as string | null | undefined) ?? (t?.fundoLigaUrl as string | null | undefined) ?? null);
          setTorneioBannerUrl((t?.bannerUrl as string | null | undefined) ?? null);
          setTorneioCardApenasComFotos(Boolean(t?.cardApenasComFotos));
          setTorneioLayoutCards((t?.layoutCards as string | null | undefined) ?? null);
          if (t?.superCampeonato) {
            setRedirecting(true);
            const qs = typeof window !== "undefined" ? window.location.search : "";
            router.replace(`/admin/torneios/${slug}/categorias/${categoriaId}/jogos/super${qs}`);
            return;
          }
        }
        const cat = await carregarCategoria();
        if (!ativo) return;
        setCategoria(cat);
        await carregarConfigEClassificacao();
        await carregarResultadoFinal();
      } catch (e: any) {
        if (!ativo) return;
        setErro(e?.message || "Erro inesperado");
      } finally {
        if (!ativo) return;
      }
    }
    void carregar();
    return () => {
      ativo = false;
    };
  }, [slug, categoriaId, router]);

  useEffect(() => {
    void carregarPartidas();
  }, [slug, categoriaId, fasePartidas]);

  useEffect(() => {
    if (!ehVoleiPraia || !config) return;
    if (REGRAS_VOLEI_PRAIA.includes(getRegraJogoValue(config.regrasPartida))) return;
    setConfig((prev) => (prev ? { ...prev, regrasPartida: buildRegrasPartidaPreset(REGRA_JOGO_VOLEI_PRAIA) } : prev));
  }, [ehVoleiPraia, config]);

  useEffect(() => {
    const partidaId = (searchParams.get("partidaId") || "").trim();
    if (!partidaId) return;

    const fase = (searchParams.get("fase") || "").trim().toUpperCase();
    if (fase === "GRUPOS" || fase === "OITAVAS" || fase === "QUARTAS" || fase === "SEMI" || fase === "FINAL") {
      setFasePartidas(fase as any);
    } else if (fase === "TERCEIRO_LUGAR") {
      setFasePartidas("FINAL");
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
    router.replace(`/admin/torneios/${slug}/categorias/${categoriaId}/jogos${qs ? `?${qs}` : ""}`);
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
    if (!trocaGruposOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrocaGruposOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [trocaGruposOpen]);

  useEffect(() => {
    if (!montagemGruposOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMontagemGruposOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [montagemGruposOpen]);

  const titulo = useMemo(() => (categoria ? `Jogos — ${categoria.nome}` : "Jogos"), [categoria]);

  const equipesDosGrupos = useMemo(() => {
    return classificacao.flatMap((g) =>
      g.equipes.map((e) => ({
        grupoId: g.grupoId,
        grupoNome: g.grupoNome,
        equipeId: e.equipeId,
        equipeNome: e.equipeNome || e.equipeId.slice(0, 8),
      }))
    );
  }, [classificacao]);

  const gruposEsperadosMontagem = useMemo(() => {
    if (!config || montagemGruposLinhas.length === 0) return [] as { nome: string; esperado: number; atual: number }[];
    const qtdGrupos = calcularQuantidadeGruposEsperada(montagemGruposLinhas.length, config);
    const tamanhosEsperados = calcularTamanhosEsperados(montagemGruposLinhas.length, qtdGrupos);
    return Array.from({ length: qtdGrupos }, (_, index) => {
      const nome = nomeGrupoPorIndice(index);
      const atual = montagemGruposLinhas.filter((linha) => linha.grupoNome === nome).length;
      return { nome, esperado: tamanhosEsperados[index] ?? 0, atual };
    });
  }, [config, montagemGruposLinhas]);

  const classificadosByes = useMemo(() => {
    if (!config || classificacao.length === 0) return null;
    const estruturaConfig = config.mataMata?.estrutura ?? "PADRAO";
    const porGrupo = config.classificacao?.porGrupo ?? 2;
    const melhoresTerceiros = config.classificacao?.melhoresTerceiros ?? 0;
    const totalClassificadosCalc = porGrupo * classificacao.length + melhoresTerceiros;

    const calcularAp = (e: { pontos?: number; jogosJogados?: number } | null | undefined) => {
      const p = Number(e?.pontos ?? 0);
      const j = Number(e?.jogosJogados ?? 0);
      return j <= 0 ? 0 : (p / (j * 3)) * 100;
    };

    const ehGrupos6MelhoresPrimeirosBye =
      estruturaConfig === "GRUPOS_6_MELHORES_PRIMEIROS_BYE" ||
      (classificacao.length === 3 && porGrupo === 2 && melhoresTerceiros === 0 && totalClassificadosCalc === 6);

    const ehGrupos10CruzamentoPadrao =
      estruturaConfig === "GRUPOS_10_CRUZAMENTO_PADRAO" ||
      (classificacao.length === 5 && porGrupo === 2 && melhoresTerceiros === 0 && totalClassificadosCalc === 10);

    const ehSuperCampeonato6 =
      estruturaConfig === "SUPER_CAMPEONATO_6" && classificacao.length === 1;

    if (ehGrupos6MelhoresPrimeirosBye) {
      const primeirosPorGrupo: (GrupoClassificacao["equipes"][number] & { grupoNome: string; rankGrupo: number })[] = [];
      for (const g of classificacao) {
        if (g.equipes?.[0]) {
          primeirosPorGrupo.push({ ...g.equipes[0], grupoNome: g.grupoNome, rankGrupo: 1 });
        }
      }
      if (primeirosPorGrupo.length < 3) return null;
      const ordenados = [...primeirosPorGrupo].sort((a, b) => {
        if (b.jogosVencidos !== a.jogosVencidos) return b.jogosVencidos - a.jogosVencidos;
        if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        const apA = calcularAp(a);
        const apB = calcularAp(b);
        if (Math.abs(apB - apA) > 0.0001) return apB - apA;
        if ((b.gamesPro ?? 0) !== (a.gamesPro ?? 0)) return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
        return a.equipeId.localeCompare(b.equipeId);
      });
      return {
        estrutura: "GRUPOS_6_MELHORES_PRIMEIROS_BYE" as const,
        proximaFase: "SEMI" as const,
        classificadosParaProximaFase: [
          {
            seedLabel: "1º colocado geral",
            equipeId: ordenados[0].equipeId,
            equipeNome: ordenados[0].equipeNome || ordenados[0].equipeId.slice(0, 8),
            grupoNome: ordenados[0].grupoNome,
          },
          {
            seedLabel: "2º colocado geral",
            equipeId: ordenados[1].equipeId,
            equipeNome: ordenados[1].equipeNome || ordenados[1].equipeId.slice(0, 8),
            grupoNome: ordenados[1].grupoNome,
          },
        ],
      };
    }

    if (ehSuperCampeonato6) {
      const g0 = classificacao[0];
      const bye1 = g0?.equipes?.[0];
      const bye2 = g0?.equipes?.[1];
      if (!bye1 || !bye2) return null;
      return {
        estrutura: "SUPER_CAMPEONATO_6" as const,
        proximaFase: "SEMI" as const,
        classificadosParaProximaFase: [
          { seedLabel: "1º colocado", equipeId: bye1.equipeId, equipeNome: bye1.equipeNome || bye1.equipeId.slice(0, 8), grupoNome: g0?.grupoNome },
          { seedLabel: "2º colocado", equipeId: bye2.equipeId, equipeNome: bye2.equipeNome || bye2.equipeId.slice(0, 8), grupoNome: g0?.grupoNome },
        ],
      };
    }

    if (ehGrupos10CruzamentoPadrao) {
      const primeirosPorGrupo: (GrupoClassificacao["equipes"][number] & { grupoNome: string; rankGrupo: number })[] = [];
      const segundosPorGrupo: (GrupoClassificacao["equipes"][number] & { grupoNome: string; rankGrupo: number })[] = [];
      for (const g of classificacao) {
        const e1 = g.equipes?.[0];
        const e2 = g.equipes?.[1];
        if (e1) primeirosPorGrupo.push({ ...e1, grupoNome: g.grupoNome, rankGrupo: 1 });
        if (e2) segundosPorGrupo.push({ ...e2, grupoNome: g.grupoNome, rankGrupo: 2 });
      }
      primeirosPorGrupo.sort((a, b) => {
        if (b.jogosVencidos !== a.jogosVencidos) return b.jogosVencidos - a.jogosVencidos;
        if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        const apA = calcularAp(a);
        const apB = calcularAp(b);
        if (Math.abs(apB - apA) > 0.0001) return apB - apA;
        return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      });
      segundosPorGrupo.sort((a, b) => {
        if (b.jogosVencidos !== a.jogosVencidos) return b.jogosVencidos - a.jogosVencidos;
        if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        const apA = calcularAp(a);
        const apB = calcularAp(b);
        if (Math.abs(apB - apA) > 0.0001) return apB - apA;
        return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      });
      const sementesOrdenadas = [...primeirosPorGrupo, ...segundosPorGrupo];
      const tamanhoChave = 16;
      const qtdByes = tamanhoChave - sementesOrdenadas.length;
      const byes = sementesOrdenadas.slice(0, qtdByes);
      if (byes.length !== 6) return null;
      return {
        estrutura: "GRUPOS_10_CRUZAMENTO_PADRAO" as const,
        faseAtualMataMata: "OITAVAS" as const,
        proximaFase: "QUARTAS" as const,
        classificadosParaProximaFase: byes.map((e, idx) => ({
          seedLabel: `Classificado ${idx + 1} (bye p/ quartas)`,
          equipeId: e.equipeId,
          equipeNome: e.equipeNome || e.equipeId.slice(0, 8),
          grupoNome: e.grupoNome,
        })),
      };
    }

    if (estruturaConfig === "PADRAO" && !ehGrupos6MelhoresPrimeirosBye && !ehSuperCampeonato6 && !ehGrupos10CruzamentoPadrao) {
      const flat = classificacao.flatMap((g) =>
        (g.equipes ?? []).map((e, i) => ({ ...e, rankGrupo: i + 1, grupoNome: g.grupoNome }))
      );
      const total = totalClassificadosCalc;
      if (total < 2) return null;
      const pot = 1 << Math.ceil(Math.log2(Math.max(2, total)));
      const byesCount = pot - total;
      if (byesCount <= 0) return null;
      const ordenados = flat.sort((a, b) => {
        if (a.rankGrupo !== b.rankGrupo) return a.rankGrupo - b.rankGrupo;
        if (b.jogosVencidos !== a.jogosVencidos) return b.jogosVencidos - a.jogosVencidos;
        if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        const apA = calcularAp(a);
        const apB = calcularAp(b);
        if (Math.abs(apB - apA) > 0.0001) return apB - apA;
        return (b.gamesPro ?? 0) - (a.gamesPro ?? 0);
      });
      const byes = ordenados.slice(0, byesCount);
      if (byes.length === 0) return null;
      let primeiraFase: "OITAVAS" | "QUARTAS" | "SEMI" | "FINAL" = "QUARTAS";
      if (pot === 2) primeiraFase = "FINAL";
      else if (pot === 4) primeiraFase = "SEMI";
      else if (pot === 8) primeiraFase = "QUARTAS";
      else primeiraFase = "OITAVAS";
      const proximaFaseMap: Record<string, "SEMI" | "QUARTAS" | "FINAL"> = {
        OITAVAS: "QUARTAS",
        QUARTAS: "SEMI",
        SEMI: "FINAL",
      };
      return {
        estrutura: "PADRAO" as const,
        faseAtualMataMata: primeiraFase,
        proximaFase: (proximaFaseMap[primeiraFase] ?? "SEMI") as "SEMI" | "QUARTAS" | "FINAL",
        classificadosParaProximaFase: byes.map((e, idx) => ({
          seedLabel: `Classificado ${idx + 1} (bye)`,
          equipeId: e.equipeId,
          equipeNome: e.equipeNome || e.equipeId.slice(0, 8),
          grupoNome: (e as any).grupoNome,
        })),
      };
    }

    return null;
  }, [classificacao, config]);

  function formatPlacar(detalhes: Partida["detalhesPlacar"]) {
    if (!detalhes || detalhes.length === 0) return "X";
    return detalhes
      .slice()
      .sort((a, b) => a.set - b.set)
      .map((s) => {
        if (s.tiebreak && s.tbA !== undefined && s.tbB !== undefined) {
          return `${s.a}-${s.b} (${s.tbA}-${s.tbB})`;
        }
        return `${s.a}-${s.b}`;
      })
      .join(" ");
  }

  function formatDataHora(value?: string | null) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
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

  const partidasAgrupadasPorGrupo = useMemo(() => {
    if (fasePartidas !== "GRUPOS") return [] as { grupoNome: string; partidas: Partida[] }[];

    const gruposMap = new Map<string, Partida[]>();
    for (const partida of partidasFiltradas) {
      const grupoNome = (partida.grupoNome || "Sem grupo").trim();
      const atual = gruposMap.get(grupoNome) ?? [];
      atual.push(partida);
      gruposMap.set(grupoNome, atual);
    }

    return Array.from(gruposMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true, sensitivity: "base" }))
      .map(([grupoNome, partidasDoGrupo]) => ({
        grupoNome,
        partidas: partidasDoGrupo,
      }));
  }, [fasePartidas, partidasFiltradas]);

  const partidasAgrupadasDecisivas = useMemo(() => {
    if (fasePartidas !== "FINAL") return [] as { titulo: string; partidas: Partida[] }[];

    return ["FINAL", "TERCEIRO_LUGAR"]
      .map((fase) => ({
        titulo: labelFasePartida(fase),
        partidas: partidasFiltradas.filter((partida) => partida.fase === fase),
      }))
      .filter((grupo) => grupo.partidas.length > 0);
  }, [fasePartidas, partidasFiltradas]);

  const equipeAtletasMap = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; fotoUrl?: string | null }[]>();
    for (const p of partidas) {
      if (p.equipeAId && p.equipeAAtletas?.length) map.set(p.equipeAId, p.equipeAAtletas);
      if (p.equipeBId && p.equipeBAtletas?.length) map.set(p.equipeBId, p.equipeBAtletas);
    }
    return map;
  }, [partidas]);

  function renderPartidaCard(p: Partida) {
    return (
      <div key={p.id} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-all hover:shadow-md">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide text-slate-600">
                {p.grupoNome ?? labelFasePartida(p.fase)}
              </span>
              {p.arenaNome ? (
                <span className="flex items-center gap-1">
                  {p.arenaLogoUrl ? <img src={p.arenaLogoUrl} alt={p.arenaNome} className="h-4 w-4 rounded-full object-cover" /> : null}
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

          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex-1 text-right">
              <div className="leading-tight"><NomeEquipeComSobrenome atletas={p.equipeAAtletas} nomeEquipeFallback={p.equipeANome || p.equipeAId.slice(0, 8)} /></div>
            </div>

            <div className="flex flex-col items-center justify-center min-w-[3rem]">
              <span className="text-lg font-bold text-slate-900 font-mono tracking-tight bg-slate-50 px-2 py-1 rounded-md border border-slate-100">
                {formatPlacar(p.detalhesPlacar)}
              </span>
            </div>

            <div className="flex-1 text-left">
              <div className="leading-tight"><NomeEquipeComSobrenome atletas={p.equipeBAtletas} nomeEquipeFallback={p.equipeBNome || p.equipeBId.slice(0, 8)} /></div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-auto">
          <div className="text-xs">
            {p.dataHorario ? (
              <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                {formatDataHora(p.dataHorario)}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-amber-600 font-medium">
                <Calendar className="h-3.5 w-3.5" />
                {p.dataLimite ? `Limite: ${formatDataHora(p.dataLimite)}` : "Sem agendamento"}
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition-colors"
            >
              Lançar placar
            </button>

            {fasePartidas !== "GRUPOS" && p.status === "AGENDADA" && (
              <button
                type="button"
                onClick={() => abrirAlterarConfronto(p)}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                title="Alterar confronto"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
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
        superCampeonato: false,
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
        superCampeonato: false,
      });
    } catch (e: any) {
      setErro(e?.message || "Erro ao gerar Excel de contingência");
    } finally {
      setGerandoPlanilhaContingencia(false);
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
                    <div class="relative flex shrink-0 items-center justify-center h-8 w-8 rounded-lg bg-slate-900 text-white text-sm font-black">
                      ${idx + 1}
                      ${(e as any).cabecaChave ? `<span class="absolute -top-2 -right-2 inline-flex items-center justify-center h-5 w-5 rounded-full bg-amber-400 text-white shadow" title="Cabeça de chave"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="h-3 w-3"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"></path><path d="M2 20h20"></path></svg></span>` : ``}
                    </div>
                    <div class="flex items-center -space-x-2">
                      <img src="${foto1}" class="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm" onerror="this.src='${avatarPlaceholder}'" crossOrigin="anonymous" />
                      <img src="${foto2}" class="h-10 w-10 rounded-full border-2 border-white bg-slate-100 object-cover shadow-sm" onerror="this.src='${avatarPlaceholder}'" crossOrigin="anonymous" />
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 truncate">${(e as any).cabecaChave ? `<span class="text-amber-600">👑 </span>${equipeNome}` : equipeNome}</div>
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
                      <div class="text-lg font-black text-slate-900">${e.jogosJogados}</div>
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

  function startEditPartida(p: Partida) {
    const det = (p.detalhesPlacar ?? []).slice().sort((a, b) => a.set - b.set);
    setEditPartidaId(p.id);
    setFotoUrl((p as any).fotoUrl || "");
    setTransmissaoUrl((p as any).transmissaoUrl || "");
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
      s4a: det[3]?.a?.toString?.() ?? "",
      s4b: det[3]?.b?.toString?.() ?? "",
      s5a: det[4]?.a?.toString?.() ?? "",
      s5b: det[4]?.b?.toString?.() ?? "",
    });
  }

  function toLocalDateInput(value: string | null | undefined) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  function toLocalDateTimeInput(value: string | null | undefined) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

  async function gerarCardPartida(p: Partida) {
    try {
      setErro(null);
      if ((p.fotoUrl || "").trim()) {
        window.open(p.fotoUrl as string, "_blank");
        return;
      }
      const result = await gerarCardPartidaAdmin({
        superCampeonato: false,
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

  async function salvarPlacar(p: Partida) {
    try {
      setSalvandoPartida(true);
      setErro(null);

      // Salvar mídia (PATCH)
      await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fotoUrl, transmissaoUrl }),
      });

      const partidaTemPlacarInformado =
        p.status === "FINALIZADA" ||
        p.status === "WO" ||
        Boolean(p.vencedorId) ||
        (p.placarA ?? 0) !== 0 ||
        (p.placarB ?? 0) !== 0 ||
        (Array.isArray(p.detalhesPlacar) && p.detalhesPlacar.length > 0);

      // Se o formulário estiver vazio e já existir placar, cancela e volta a partida para "sem placar".
      const temAlgumPlacar = Object.values(formPlacar).some((v) => v.trim() !== "");
      if (!temAlgumPlacar) {
        if (partidaTemPlacarInformado) {
          const resCancelar = await fetch(
            `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}/cancelar-placar`,
            { method: "POST" }
          );
          const payloadCancelar = (await resCancelar.json().catch(() => null)) as any;
          if (!resCancelar.ok) throw new Error(payloadCancelar?.error || "Falha ao limpar placar");

          if (fasePartidas === "GRUPOS") {
            await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
            const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
            if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
          }

          await carregarPartidas();
          await carregarResultadoFinal();
          setEditPartidaId(null);
          return;
        }

        await carregarPartidas();
        setEditPartidaId(null);
        return;
      }

      const regras = obterRegrasPartidaEfetivas({
        regrasBase: config?.regrasPartida ?? null,
        regrasPorFase: config?.regrasPartidaPorFase ?? null,
        fase: editPartidaFase ?? null,
      });
      const detalhes: any[] = [];

      if (isRegrasVoleiSets(regras)) {
        const totalSets = regras.melhorDe;
        const sets = [
          { a: formPlacar.s1a.trim(), b: formPlacar.s1b.trim() },
          { a: formPlacar.s2a.trim(), b: formPlacar.s2b.trim() },
          { a: formPlacar.s3a.trim(), b: formPlacar.s3b.trim() },
          { a: formPlacar.s4a.trim(), b: formPlacar.s4b.trim() },
          { a: formPlacar.s5a.trim(), b: formPlacar.s5b.trim() },
        ];
        let encontrouSetVazio = false;

        for (let index = 0; index < totalSets; index += 1) {
          const atual = sets[index];
          const ambosVazios = !atual.a && !atual.b;
          if (ambosVazios) {
            encontrouSetVazio = true;
            continue;
          }
          if (!atual.a || !atual.b) {
            throw new Error(`Informe o placar completo do set ${index + 1}`);
          }
          if (encontrouSetVazio) {
            throw new Error("Preencha os sets em ordem, sem pular placares intermediarios");
          }
          detalhes.push({ set: index + 1, a: Number(atual.a), b: Number(atual.b) });
        }

        if (detalhes.length === 0) {
          throw new Error("Informe o placar do set 1");
        }
      } else {
        const melhorDe = regras?.melhorDe ?? 1;
        const superTie = regras?.superTiebreakDecisivo?.habilitado ?? false;
        const tbHabilitado = regras?.tiebreak?.habilitado ?? true;
        const tbEm = regras?.tiebreak?.em ?? (regras?.gamesPorSet ?? 6);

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
      }

      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ detalhesPlacar: detalhes }),
      });

      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao salvar placar");

      const proximaFaseCriada = payload?.proximaFaseCriada as string | null;
      const proximaFaseAtualizada = payload?.proximaFaseAtualizada as string | null;
      const proximaFaseDestino = proximaFaseCriada || proximaFaseAtualizada;
      if (fasePartidas === "GRUPOS") {
        await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
        const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
        if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
      }

      if (proximaFaseDestino) {
        setFasePartidas(proximaFaseDestino as any);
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
      setFasePartidas("GRUPOS");
      alert("Jogos resetados com sucesso!");
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setResetando(false);
    }
  }

  function abrirTrocaEntreGrupos() {
    const primeira = equipesDosGrupos[0];
    const segunda = equipesDosGrupos.find((e) => e.grupoId !== primeira?.grupoId) ?? equipesDosGrupos[1];
    setTrocaGrupoEquipeAId(primeira?.equipeId ?? "");
    setTrocaGrupoEquipeBId(segunda?.equipeId ?? "");
    setTrocaGruposOpen(true);
  }

  async function abrirMontagemManualGrupos() {
    if (!config) return;
    try {
      setErro(null);
      setCarregandoMontagemGrupos(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/inscricoes`, { cache: "no-store" });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao carregar inscrições");

      const rows = (payload ?? []) as Inscricao[];
      const aprovadas = rows
        .filter((item) => item.status === "APROVADA")
        .map((item) => ({
          equipeId: item.equipe.id,
          equipeNome: (item.equipe.nome || item.equipe.id.slice(0, 8)).trim(),
          atletas: (item.equipe.atletas ?? []).map((atleta) => atleta.nome).filter(Boolean),
        }))
        .sort((a, b) => a.equipeNome.localeCompare(b.equipeNome));

      if (aprovadas.length < 2) throw new Error("Necessário pelo menos 2 duplas aprovadas para montar grupos");

      const qtdGrupos = calcularQuantidadeGruposEsperada(aprovadas.length, config);
      const tamanhosEsperados = calcularTamanhosEsperados(aprovadas.length, qtdGrupos);
      if (tamanhosEsperados.some((tamanho) => tamanho < 2)) {
        throw new Error("A configuração atual gera grupo com menos de 2 duplas. Ajuste a dinâmica antes de montar manualmente.");
      }

      const nomesGrupos = Array.from({ length: qtdGrupos }, (_, index) => nomeGrupoPorIndice(index));
      const gruposAtuaisMap = new Map(equipesDosGrupos.map((item) => [item.equipeId, item.grupoNome]));
      const temTodosNosGruposAtuais =
        equipesDosGrupos.length === aprovadas.length && aprovadas.every((item) => gruposAtuaisMap.has(item.equipeId));

      let linhas = aprovadas.map((item) => ({ ...item, grupoNome: "", cabecaChave: false }));
      if (temTodosNosGruposAtuais) {
        linhas = aprovadas.map((item) => ({
          ...item,
          grupoNome: gruposAtuaisMap.get(item.equipeId) || nomesGrupos[0] || "",
          cabecaChave: false,
        }));
      } else {
        const embaralhadas = [...aprovadas];
        for (let i = embaralhadas.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [embaralhadas[i], embaralhadas[j]] = [embaralhadas[j], embaralhadas[i]];
        }
        const grupoPorEquipe = new Map<string, string>();
        embaralhadas.forEach((item, index) => {
          grupoPorEquipe.set(item.equipeId, nomesGrupos[index % qtdGrupos] ?? nomesGrupos[0]);
        });
        linhas = aprovadas.map((item) => ({
          ...item,
          grupoNome: grupoPorEquipe.get(item.equipeId) || nomesGrupos[0] || "",
          cabecaChave: false,
        }));
      }

      setMontagemGruposLinhas(linhas);
      setMontagemGruposOpen(true);
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setCarregandoMontagemGrupos(false);
    }
  }

  async function confirmarMontagemManualGrupos() {
    if (!config) return;
    try {
      setErro(null);
      setSalvandoMontagemGrupos(true);

      if (montagemGruposLinhas.length < 2) {
        throw new Error("Necessário pelo menos 2 duplas para montar grupos");
      }
      if (montagemGruposLinhas.some((linha) => !linha.grupoNome)) {
        throw new Error("Informe o grupo de todas as duplas antes de confirmar");
      }

      const gruposPayload = gruposEsperadosMontagem.map((grupo) => ({
        nome: grupo.nome,
        equipes: montagemGruposLinhas.filter((linha) => linha.grupoNome === grupo.nome).map((linha) => linha.equipeId),
      }));
      const cabecasChaveIds = montagemGruposLinhas.filter((l) => Boolean(l.cabecaChave)).map((l) => l.equipeId);

      const grupoComQuantidadeInvalida = gruposEsperadosMontagem.find((grupo) => grupo.atual !== grupo.esperado);
      if (grupoComQuantidadeInvalida) {
        throw new Error(`Quantidade inválida no ${grupoComQuantidadeInvalida.nome}. Esperado: ${grupoComQuantidadeInvalida.esperado}.`);
      }

      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/montar-grupos-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, grupos: gruposPayload, cabecasChaveIds }),
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Falha ao montar grupos manualmente");

      const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
      if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
      setFasePartidas("GRUPOS");
      await carregarPartidas("GRUPOS");
      setMontagemGruposOpen(false);
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvandoMontagemGrupos(false);
    }
  }

  if (redirecting) return <div className="text-sm text-slate-600">Redirecionando…</div>;

  async function salvarConfiguracao() {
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
      setConfigSalvaJson(JSON.stringify(config));
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setSalvandoConfig(false);
    }
  }

  async function gerarGruposEJogos() {
    if (!config) return;
    try {
      setGerandoGrupos(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-grupos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!res.ok) {
        const msg = await res.json().catch(() => null);
        throw new Error(msg?.error || "Falha ao gerar grupos");
      }
      const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
      if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
      setFasePartidas("GRUPOS");
      await carregarPartidas("GRUPOS");
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setGerandoGrupos(false);
    }
  }

  async function gerarMataMataConfig() {
    try {
      setGerandoMataMata(true);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-mata-mata`, { method: "POST" });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) {
        if (payload?.code === "TIE_BREAK_REQUIRED" && Array.isArray(payload?.tieGroups)) {
          const groups = payload.tieGroups as ManualTieBreakGroup[];
          setManualTieBreakGroups(groups);
          setManualTieBreakOrder(Object.fromEntries(groups.map((g) => [g.key, g.items.map((i) => i.equipeId)])));
          setManualTieBreakOpen(true);
          return;
        }
        throw new Error(payload?.error || "Falha ao gerar mata-mata");
      }
      if (payload?.fase) {
        setFasePartidas(payload.fase);
        await carregarPartidas(payload.fase);
      } else {
        await carregarPartidas();
      }
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setGerandoMataMata(false);
    }
  }

  async function acaoAmericano(acao: "gerar" | "final") {
    try {
      setGerandoAmericano(acao);
      setErro(null);
      setAvisoAmericano(null);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/americano`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, quadras: quadrasAmericano }),
      });
      const payload = (await res.json().catch(() => null)) as any;
      if (!res.ok) throw new Error(payload?.error || "Não foi possível concluir");
      if (acao === "gerar") {
        setAvisoAmericano(
          payload.rodizioCompleto
            ? `Rodízio completo: ${payload.rodadas} rodadas, ${payload.jogos} jogos. Cada um dos ${payload.atletas} atletas joga ${payload.jogosPorAtleta} vezes, uma com cada parceiro.`
            : `${payload.rodadas} rodadas, ${payload.jogos} jogos: cada um dos ${payload.atletas} atletas joga ${payload.jogosPorAtleta} vez(es), trocando de parceiro.`
        );
        setFasePartidas("GRUPOS");
        await carregarPartidas("GRUPOS");
      } else if (payload.fase === "SEMI") {
        const semis = (payload.semis ?? []) as { duplaA: string[]; duplaB: string[] }[];
        setAvisoAmericano(
          `Semifinais: ${semis.map((x) => `${x.duplaA.join(" / ")} x ${x.duplaB.join(" / ")}`).join(" · ")}. A final sai sozinha quando as duas terminarem.`
        );
        setFasePartidas("SEMI");
        await carregarPartidas("SEMI");
      } else {
        setAvisoAmericano(`Final: ${payload.duplaA.join(" / ")} x ${payload.duplaB.join(" / ")}`);
        setFasePartidas("FINAL");
        await carregarPartidas("FINAL");
      }
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setGerandoAmericano(null);
    }
  }

  const configAlterada = Boolean(config && configSalvaJson !== null && JSON.stringify(config) !== configSalvaJson);
  const formatoAtual = config?.formato ?? "GRUPOS";
  const ehAmericano = formatoAtual === "AMERICANO";
  const usaGrupos = formatoAtual !== "MATA_MATA" && !ehAmericano;
  const soMataMata = formatoAtual === "MATA_MATA";
  const usaClassificacao = formatoAtual === "GRUPOS";
  const usaMataMata = formatoAtual !== "LIGA" && !ehAmericano;
  const grupoUnico = config?.grupos?.modo === "MANUAL" && config?.grupos?.quantidade === 1;
  const temRegrasPorFase = Object.keys(config?.regrasPartidaPorFase ?? {}).length > 0;

  const resumoGrupos = (() => {
    if (!config || equipesAprovadasQtd === null || !usaGrupos) return null;
    if (equipesAprovadasQtd < 2) return `${equipesAprovadasQtd} inscrição(ões) aprovada(s) — são necessárias ao menos 2 para montar grupos.`;
    const qtd = calcularQuantidadeGruposEsperada(equipesAprovadasQtd, config);
    const tamanhos = calcularTamanhosEsperados(equipesAprovadasQtd, qtd);
    const min = Math.min(...tamanhos);
    const max = Math.max(...tamanhos);
    const tamanhoTxt = min === max ? `de ${min}` : `de ${min} a ${max}`;
    const partes = [`${equipesAprovadasQtd} aprovadas`, `${qtd} grupo${qtd > 1 ? "s" : ""} ${tamanhoTxt}`];
    if (usaClassificacao) {
      const classificados = qtd * (config.classificacao?.porGrupo ?? 2) + (config.classificacao?.melhoresTerceiros ?? 0);
      partes.push(`${classificados} classificados para o mata-mata`);
    }
    return partes.join(" → ");
  })();

  const OPCOES_FORMATO = [
    { id: "GRUPOS", titulo: "Grupos + mata-mata", desc: "Fase de grupos e depois chave eliminatória." },
    { id: "LIGA", titulo: "Liga", desc: "Todos contra todos, vence quem somar mais." },
    { id: "MATA_MATA", titulo: "Só mata-mata", desc: "Chave eliminatória direta, sem grupos." },
    { id: "AMERICANO", titulo: "Americano", desc: "Inscrição individual, parceiro novo a cada jogo e ranking individual." },
  ] as const;
  const OPCOES_PARTICIPACAO = [
    { id: "DUPLAS", titulo: "Duplas", desc: "Inscrição já com a dupla formada." },
    { id: "DUPLAS_SORTEADAS", titulo: "Duplas sorteadas", desc: "Inscrição individual; duplas sorteadas depois." },
    { id: "SIMPLES", titulo: "Simples", desc: "Um atleta por equipe." },
  ] as const;

  const secaoCls = "rounded-[14px] border border-line bg-white";
  const campoCls =
    "h-10 w-full rounded-[10px] border border-[#d9d5cc] bg-white px-3 text-sm text-ink outline-none focus:border-[#b5b2aa] focus:ring-2 focus:ring-signal/15";
  const opcaoCls = (ativo: boolean) =>
    `flex w-full flex-col items-start gap-0.5 rounded-xl border px-3.5 py-3 text-left transition-colors ${
      ativo ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-[#b5b2aa]"
    }`;
  const tituloSecao = (numero: number, titulo: string, desc?: string) => (
    <div className="flex items-start gap-3 border-b border-line px-4 py-4 sm:px-5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sand-2 text-xs font-extrabold text-ink-2">{numero}</span>
      <div className="min-w-0">
        <h2 className="text-base font-extrabold text-ink">{titulo}</h2>
        {desc && <p className="mt-0.5 text-[13px] text-muted">{desc}</p>}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <CategoriaHeader
        slug={slug}
        categoriaId={categoriaId}
        categoria={categoria}
        ativa="configuracao"
      />

      {erro && <Alert>{erro}</Alert>}

      {!config ? (
        <Card className="p-6 text-sm text-muted">Carregando configuração…</Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            {/* 1. Quem joga e como */}
            <section className={secaoCls}>
              {tituloSecao(1, "Quem joga e como", "Tipo de inscrição e formato da disputa.")}
              <div className="space-y-5 px-4 py-4 sm:px-5">
                <div className="space-y-2">
                  <div className="text-[13px] font-bold text-ink">Tipo de participação</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {OPCOES_PARTICIPACAO.map((op) => {
                      const ativo = (config.tipoParticipacao ?? "DUPLAS") === op.id;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() => setConfig((p) => (p ? { ...p, tipoParticipacao: op.id } : p))}
                          className={opcaoCls(ativo)}
                        >
                          <span className="text-sm font-extrabold">{op.titulo}</span>
                          <span className={`text-xs ${ativo ? "text-white/75" : "text-muted"}`}>{op.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[13px] font-bold text-ink">Formato</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {OPCOES_FORMATO.map((op) => {
                      const ativo = config.formato === op.id;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() =>
                            setConfig((p) => {
                              if (!p) return p;
                              if (op.id !== "AMERICANO") return { ...p, formato: op.id };
                              // Americano: individual, jogos ate 4 sem tie e final ate 6 com tie
                              return {
                                ...p,
                                formato: op.id,
                                tipoParticipacao: "SIMPLES",
                                regrasPartida: buildRegrasPartidaPreset("1SET_4_SEM_TB"),
                                regrasPartidaPorFase: { ...(p.regrasPartidaPorFase ?? {}), FINAL: buildRegrasPartidaPreset("1SET_6_TB") },
                                americano: p.americano ?? { jogosPorAtleta: 6, final: true },
                              };
                            })
                          }
                          className={opcaoCls(ativo)}
                        >
                          <span className="text-sm font-extrabold">{op.titulo}</span>
                          <span className={`text-xs ${ativo ? "text-white/75" : "text-muted"}`}>{op.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {ehAmericano && (
              <section className={secaoCls}>
                {tituloSecao(1, "Americano", "Cada atleta joga com parceiros diferentes; vale o ranking individual (games vencidos, saldo e vitórias).")}
                <div className="grid grid-cols-1 gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
                  <label className="flex items-start gap-2.5 text-[13px] font-bold text-ink sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={config.americano?.rodizioCompleto === true}
                      onChange={(e) =>
                        setConfig((p) => (p ? { ...p, americano: { ...(p.americano ?? { jogosPorAtleta: 6, final: true }), rodizioCompleto: e.target.checked } } : p))
                      }
                      className="mt-0.5 h-4 w-4"
                    />
                    <span>
                      Rodízio completo (Super 8, Super 12…)
                      <span className="block text-xs font-medium text-muted">
                        Cada atleta joga uma vez com cada um dos outros. Fecha com {TAMANHOS_RODIZIO_COMPLETO.join(", ")} atletas; cada um joga o total de atletas menos 1.
                      </span>
                    </span>
                  </label>
                  {config.americano?.rodizioCompleto !== true && (
                    <label className="block space-y-1.5">
                      <span className="text-[13px] font-bold text-ink">Jogos por atleta</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={config.americano?.jogosPorAtleta ?? 6}
                        onChange={(e) =>
                          setConfig((p) =>
                            p ? { ...p, americano: { ...(p.americano ?? { final: true }), jogosPorAtleta: Math.max(1, Math.min(30, Number(e.target.value) || 1)) } } : p
                          )
                        }
                        className={campoCls}
                      />
                    </label>
                  )}
                  <label className="flex items-center gap-2.5 self-end pb-2.5 text-[13px] font-bold text-ink">
                    <input
                      type="checkbox"
                      checked={config.americano?.final ?? true}
                      onChange={(e) =>
                        setConfig((p) => (p ? { ...p, americano: { ...(p.americano ?? { jogosPorAtleta: 6 }), final: e.target.checked, semifinal: e.target.checked ? p.americano?.semifinal : false } } : p))
                      }
                      className="h-4 w-4"
                    />
                    Final balanceada (1º + 4º contra 2º + 3º)
                  </label>
                  {(config.americano?.final ?? true) && (
                    <label className="flex items-start gap-2.5 text-[13px] font-bold text-ink sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={config.americano?.semifinal === true}
                        onChange={(e) =>
                          setConfig((p) => (p ? { ...p, americano: { ...(p.americano ?? { jogosPorAtleta: 6, final: true }), semifinal: e.target.checked } } : p))
                        }
                        className="mt-0.5 h-4 w-4"
                      />
                      <span>
                        Semifinal com os 8 primeiros
                        <span className="block text-xs font-medium text-muted">
                          1º + 8º contra 4º + 5º e 2º + 7º contra 3º + 6º; as duplas vencedoras fazem a final.
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              </section>
            )}

            {/* 2. Regra do jogo */}
            <section className={secaoCls}>
              {tituloSecao(2, "Regra do jogo", "Como cada partida é disputada.")}
              <div className="space-y-4 px-4 py-4 sm:px-5">
                <label className="block max-w-xl space-y-1.5">
                  <span className="text-[13px] font-bold text-ink">Regra padrão</span>
                  <select
                    value={regraJogoSelecionada}
                    onChange={(e) => {
                      const regrasPartida = buildRegrasPartidaPreset(e.target.value);
                      setConfig((p) => (p ? { ...p, regrasPartida } : p));
                    }}
                    className={campoCls}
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
                        <option value="1SET_4_SEM_TB">1 set até 4 sem tie-break (4x3 vale)</option>
                        <option value="1SET_SOMA_5">Soma de 5 games (3x2, 4x1, 5x0)</option>
                        <option value="2SETS_SUPER10">2 sets até 6 + super tie (até 10)</option>
                        <option value="2SETS_4_TB3x3_SUPER10">2 sets até 4 (tie no 3x3) + super tie até 10</option>
                        <option value="VOLEI_1_21">Vôlei 1 set até 21</option>
                        <option value="VOLEI_3_21">Vôlei melhor de 3 até 21</option>
                        <option value="VOLEI_3_25">Vôlei melhor de 3 até 25</option>
                        <option value="VOLEI_5_25">Vôlei melhor de 5 até 25</option>
                      </>
                    )}
                  </select>
                </label>

                <details open={temRegrasPorFase || undefined} className="group rounded-xl border border-line">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-3">
                    <span>
                      <span className="block text-[13px] font-bold text-ink">Regra diferente por fase</span>
                      <span className="block text-xs text-muted">
                        {temRegrasPorFase
                          ? `${Object.keys(config.regrasPartidaPorFase ?? {}).length} fase(s) com regra própria`
                          : "Opcional — ex.: final com 2 sets e super tie"}
                      </span>
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="grid grid-cols-1 gap-3 border-t border-line px-3.5 py-3.5 sm:grid-cols-2">
                    {([
                      { key: "GRUPOS", label: "Grupos", hint: "Fase de grupos / liga" },
                      { key: "MATA_MATA", label: "Mata-mata (geral)", hint: "Oitavas, quartas, semi, final, 3º lugar" },
                      { key: "SEMI", label: "Semifinal", hint: "Apenas a semi" },
                      { key: "FINAL", label: "Final", hint: "Apenas a grande final" },
                    ] as Array<{ key: FasePartida; label: string; hint: string }>).map((item) => {
                      const regraAtual = config?.regrasPartidaPorFase?.[item.key] ?? null;
                      const presetAtual = regraAtual ? getRegraJogoValue(regraAtual as any) : "PADRAO";
                      return (
                        <label key={item.key} className="block space-y-1.5">
                          <span className="block text-[13px] font-bold text-ink">
                            {item.label} <span className="font-medium text-muted">· {item.hint}</span>
                          </span>
                          <select
                            value={presetAtual}
                            onChange={(e) => {
                              const valor = e.target.value;
                              setConfig((p) => {
                                if (!p) return p;
                                const atual: RegrasPartidaPorFase = { ...(p.regrasPartidaPorFase ?? {}) };
                                if (valor === "PADRAO") {
                                  delete atual[item.key];
                                } else {
                                  atual[item.key] = buildRegrasPartidaPreset(valor);
                                }
                                const temChaves = Object.keys(atual).length > 0;
                                return {
                                  ...p,
                                  regrasPartidaPorFase: temChaves ? atual : undefined,
                                };
                              });
                            }}
                            className={campoCls}
                          >
                            <option value="PADRAO">Igual à regra padrão</option>
                            {!ehVoleiPraia && (
                              <>
                                <option value="1SET_6_TB">1 set até 6 (tie no 6x6)</option>
                                <option value="1SET_6_SEM_TB">1 set até 6 sem tie</option>
                                <option value="1SET_5_SEM_TB">1 set até 5 sem tie</option>
                                <option value="1SET_4_SEM_TB">1 set até 4 sem tie</option>
                                <option value="1SET_SOMA_5">Soma de 5 games</option>
                                <option value="2SETS_SUPER10">2 sets até 6 + super tie 10</option>
                                <option value="2SETS_4_TB3x3_SUPER10">2 sets até 4 (tie no 3x3) + super tie 10</option>
                              </>
                            )}
                            <option value="VOLEI_1_21">Vôlei 1 set até 21</option>
                            <option value="VOLEI_3_21">Vôlei md3 até 21</option>
                            <option value="VOLEI_3_25">Vôlei md3 até 25</option>
                            {!ehVoleiPraia && <option value="VOLEI_5_25">Vôlei md5 até 25</option>}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </details>
              </div>
            </section>

            {/* 3. Grupos */}
            <section className={secaoCls}>
              {tituloSecao(3, "Grupos", usaGrupos ? "Como as inscrições são divididas." : undefined)}
              {!usaGrupos ? (
                <p className="px-4 py-4 text-[13px] text-muted sm:px-5">Não se aplica a este formato.</p>
              ) : (
                <div className="space-y-4 px-4 py-4 sm:px-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="block text-[13px] font-bold text-ink">Divisão</span>
                      <div className="flex gap-0.5 rounded-[10px] bg-sand-2 p-[3px]">
                        {[
                          { id: "AUTO", label: "Automática" },
                          { id: "UNICO", label: "Grupo único" },
                        ].map((op) => {
                          const ativo = (op.id === "UNICO") === grupoUnico;
                          return (
                            <button
                              key={op.id}
                              type="button"
                              aria-pressed={ativo}
                              onClick={() =>
                                setConfig((p) =>
                                  p
                                    ? {
                                        ...p,
                                        grupos: {
                                          ...(p.grupos ?? { modo: "AUTO", tamanhoAlvo: 4 }),
                                          modo: op.id === "UNICO" ? "MANUAL" : "AUTO",
                                          quantidade: op.id === "UNICO" ? 1 : undefined,
                                        },
                                      }
                                    : p
                                )
                              }
                              className={`flex-1 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                                ativo ? "bg-white font-bold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "font-semibold text-ink-2 hover:text-ink"
                              }`}
                            >
                              {op.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="block text-[13px] font-bold text-ink">Tamanho alvo do grupo</span>
                      <select
                        value={config.grupos?.tamanhoAlvo ?? 4}
                        onChange={(e) =>
                          setConfig((p) =>
                            p ? { ...p, grupos: { ...(p.grupos ?? { modo: "AUTO", tamanhoAlvo: 4 }), tamanhoAlvo: Number(e.target.value) as any } } : p
                          )
                        }
                        className={campoCls}
                      >
                        {[3, 4, 5, 6, 7, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} por grupo
                          </option>
                        ))}
                      </select>
                    </label>

                    {usaClassificacao && (
                      <>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-bold text-ink">Classificam por grupo</span>
                          <input
                            value={config.classificacao?.porGrupo ?? 2}
                            onChange={(e) =>
                              setConfig((p) => (p ? { ...p, classificacao: { ...(p.classificacao ?? { porGrupo: 2 }), porGrupo: Number(e.target.value) } } : p))
                            }
                            type="number"
                            min={1}
                            className={campoCls}
                          />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="block text-[13px] font-bold text-ink">Melhores terceiros</span>
                          <input
                            value={config.classificacao?.melhoresTerceiros ?? 0}
                            onChange={(e) =>
                              setConfig((p) =>
                                p ? { ...p, classificacao: { ...(p.classificacao ?? { porGrupo: 2 }), melhoresTerceiros: Number(e.target.value) || 0 } } : p
                              )
                            }
                            type="number"
                            min={0}
                            className={campoCls}
                          />
                        </label>
                      </>
                    )}
                  </div>

                  {resumoGrupos && (
                    <div className="rounded-[10px] bg-ocean-soft px-3.5 py-2.5 text-[13px] font-semibold text-ocean-strong">{resumoGrupos}</div>
                  )}
                </div>
              )}
            </section>

            {/* 4. Mata-mata */}
            <section className={secaoCls}>
              {tituloSecao(4, "Mata-mata", usaMataMata ? "Montagem da chave eliminatória." : undefined)}
              {!usaMataMata ? (
                <p className="px-4 py-4 text-[13px] text-muted sm:px-5">Não se aplica a este formato.</p>
              ) : (
                <div className="space-y-4 px-4 py-4 sm:px-5">
                  <label className="block space-y-1.5">
                    <span className="block text-[13px] font-bold text-ink">Estrutura</span>
                    <select
                      value={config.mataMata?.estrutura ?? "PADRAO"}
                      onChange={(e) =>
                        setConfig((p) =>
                          p
                            ? {
                                ...p,
                                mataMata: {
                                  ...(p.mataMata ?? {}),
                                  estrutura: e.target.value as
                                    | "PADRAO"
                                    | "SUPER_CAMPEONATO_6"
                                    | "GRUPOS_6_MELHORES_PRIMEIROS_BYE"
                                    | "GRUPOS_8_CRUZAMENTO_PADRAO"
                                    | "GRUPOS_10_CRUZAMENTO_PADRAO",
                                },
                              }
                            : p
                        )
                      }
                      className={campoCls}
                    >
                      <option value="PADRAO">Padrão do sistema</option>
                      <option value="GRUPOS_10_CRUZAMENTO_PADRAO">10 classificados (5 chaves x 2) com cruzamento padrão entre chaves</option>
                      <option value="GRUPOS_8_CRUZAMENTO_PADRAO">8 classificados com cruzamento padrão entre chaves</option>
                      <option value="GRUPOS_6_MELHORES_PRIMEIROS_BYE">6 classificados com 2 melhores primeiros direto na semifinal</option>
                    </select>
                    <span className="block text-xs text-muted">
                      8 classificados: 4 chaves com cruzamento padrão nas quartas. 6 classificados: os 2 melhores líderes entram direto na semifinal.
                    </span>
                  </label>

                  {usaClassificacao && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3">
                      <span>
                        <span className="block text-[13px] font-bold text-ink">Grupo único sem final</span>
                        <span className="block text-xs text-muted">Com um só grupo, não há mata-mata: o 1º da classificação é o campeão e o 2º, o vice.</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={config.fase2?.temFinal === false}
                        onChange={(e) =>
                          setConfig((p) =>
                            p
                              ? {
                                  ...p,
                                  fase2: {
                                    ...(p.fase2 ?? { habilitada: true, temFinal: true, disputaTerceiroLugar: false }),
                                    temFinal: !e.target.checked,
                                  },
                                }
                              : p
                          )
                        }
                        className="h-5 w-5 shrink-0 accent-[#d9480f]"
                      />
                    </label>
                  )}

                  {usaClassificacao && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3">
                      <span>
                        <span className="block text-[13px] font-bold text-ink">Disputa de 3º lugar</span>
                        <span className="block text-xs text-muted">A semifinal gera a final e o jogo de 3º lugar automaticamente.</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={config.fase2?.disputaTerceiroLugar === true}
                        onChange={(e) =>
                          setConfig((p) =>
                            p
                              ? {
                                  ...p,
                                  fase2: {
                                    ...(p.fase2 ?? { habilitada: true, temFinal: true, disputaTerceiroLugar: false }),
                                    disputaTerceiroLugar: e.target.checked,
                                  },
                                }
                              : p
                          )
                        }
                        className="h-5 w-5 shrink-0 accent-[#d9480f]"
                      />
                    </label>
                  )}

                  <details className="group rounded-xl border border-line">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-3">
                      <span className="text-[13px] font-bold text-ink">
                        Avançado <span className="font-medium text-muted">· re-seed entre fases</span>
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="space-y-1.5 border-t border-line px-3.5 py-3.5">
                      <select
                        aria-label="Re-seed entre fases do mata-mata"
                        value={
                          config.mataMata?.habilitarReseed === true ? "true" : config.mataMata?.habilitarReseed === false ? "false" : "auto"
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig((p) =>
                            p
                              ? ({
                                  ...p,
                                  mataMata: {
                                    estrutura: (p.mataMata?.estrutura ?? "PADRAO") as
                                      | "PADRAO"
                                      | "SUPER_CAMPEONATO_6"
                                      | "GRUPOS_6_MELHORES_PRIMEIROS_BYE"
                                      | "GRUPOS_8_CRUZAMENTO_PADRAO"
                                      | "GRUPOS_10_CRUZAMENTO_PADRAO",
                                    quantidadeClassificados: p.mataMata?.quantidadeClassificados,
                                    ...(p.mataMata ?? {}),
                                    habilitarReseed: val === "true" ? true : val === "false" ? false : undefined,
                                  },
                                } satisfies CategoriaConfig)
                              : p
                          );
                        }}
                        className={campoCls}
                      >
                        <option value="auto">Automático (re-seed só se houver byes)</option>
                        <option value="true">Sempre usar re-seed por rank</option>
                        <option value="false">Nunca usar re-seed (bracket tradicional)</option>
                      </select>
                      <p className="text-xs text-muted">
                        Automático: com chave cheia (ex.: 8 classificados) segue o avanço normal da chave; com byes (ex.: 6 classificados) reordena por ranking.
                      </p>
                    </div>
                  </details>
                </div>
              )}
            </section>

            {/* 5. Desempate */}
            <section className={secaoCls}>
              {tituloSecao(5, "Critérios de desempate", "Aplicados nesta ordem na classificação dos grupos.")}
              <div className="flex flex-wrap items-center gap-1.5 px-4 py-4 sm:px-5">
                {["Vitórias", "Saldo de games", "Confronto direto (entre 2)", "Games pró", "Sorteio"].map((c, idx, arr) => (
                  <Fragment key={c}>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sand-2 px-3 py-1 text-[13px] font-semibold text-ink">
                      <span className="text-xs font-extrabold text-muted">{idx + 1}</span>
                      {c}
                    </span>
                    {idx < arr.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-muted" />}
                  </Fragment>
                ))}
              </div>
            </section>
          </div>

          <aside className="space-y-5 xl:sticky xl:top-24">
            <section className={secaoCls}>
              <div className="border-b border-line px-4 py-4 sm:px-5">
                <h2 className="text-base font-extrabold text-ink">Montagem da categoria</h2>
                <p className="mt-0.5 text-[13px] text-muted">Use depois de salvar a configuração.</p>
              </div>
              <div className="space-y-2 px-4 py-4 sm:px-5">
                {configAlterada && (
                  <div className="rounded-[10px] bg-[#fdf1dc] px-3 py-2.5 text-xs font-semibold text-[#6b3d00]">
                    Há alterações não salvas. A montagem usa a configuração salva.
                  </div>
                )}
                {ehAmericano ? (
                  <>
                    <label className="block space-y-1.5">
                      <span className="text-[13px] font-bold text-ink">Quadras para o torneio</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={quadrasAmericano}
                        onChange={(e) => setQuadrasAmericano(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                        className={campoCls}
                      />
                    </label>
                    <Button
                      variant="primary"
                      className="w-full"
                      icon={<Repeat />}
                      disabled={Boolean(gerandoAmericano) || !config || configAlterada}
                      title={configAlterada ? "Salve a configuração antes de gerar" : undefined}
                      onClick={() => {
                        if (window.confirm("Gerar as rodadas do Americano com os atletas aprovados? Os jogos atuais da categoria serão substituídos.")) {
                          void acaoAmericano("gerar");
                        }
                      }}
                    >
                      {gerandoAmericano === "gerar" ? "Gerando…" : "Gerar rodadas"}
                    </Button>
                    {config?.americano?.final !== false && (
                      <Button className="w-full" icon={<Trophy />} disabled={Boolean(gerandoAmericano)} onClick={() => void acaoAmericano("final")}>
                        {gerandoAmericano === "final" ? "Gerando…" : config?.americano?.semifinal ? "Gerar semifinais" : "Gerar final balanceada"}
                      </Button>
                    )}
                    {avisoAmericano && <p className="rounded-[10px] bg-sand px-3 py-2.5 text-xs font-semibold text-ink">{avisoAmericano}</p>}
                    <p className="text-xs text-muted">
                      Cada rodada usa as quadras ao mesmo tempo; quem esperou mais entra primeiro e as duplas não se repetem enquanto houver combinação nova. A final sai depois que todos os jogos das rodadas acabarem.
                    </p>
                  </>
                ) : soMataMata ? (
                  <>
                    <Button
                      variant="primary"
                      className="w-full"
                      disabled={gerandoMataMata || !config || configAlterada}
                      title={configAlterada ? "Salve a configuração antes de sortear a chave" : undefined}
                      onClick={() => {
                        if (window.confirm("Sortear a chave do mata-mata com as duplas aprovadas? Os jogos atuais da categoria serão substituídos.")) {
                          void gerarMataMataConfig();
                        }
                      }}
                      icon={<Shuffle />}
                    >
                      {gerandoMataMata ? "Sorteando…" : "Sortear chave e gerar jogos"}
                    </Button>
                    <p className="text-xs text-muted">
                      Sorteio sem cabeça de chave. Se o número de duplas não fechar a chave (2, 4, 8, 16), as sorteadas para passar direto entram na fase seguinte.
                    </p>
                  </>
                ) : (
                <>
                <Button variant="primary" className="w-full" disabled={gerandoGrupos || !config} onClick={() => void gerarGruposEJogos()}>
                  {gerandoGrupos ? "Gerando…" : "Gerar grupos e jogos"}
                </Button>
                <Button
                  className="w-full"
                  disabled={!config || carregandoMontagemGrupos}
                  onClick={abrirMontagemManualGrupos}
                  title="Definir manualmente em qual grupo cada dupla ficará"
                >
                  {carregandoMontagemGrupos ? "Carregando…" : "Montar grupos manualmente"}
                </Button>
                <Button
                  className="w-full"
                  disabled={classificacao.length < 2 || salvandoTrocaGrupos}
                  onClick={abrirTrocaEntreGrupos}
                  title="Trocar duas duplas entre grupos e regerar os jogos"
                >
                  Trocar duplas entre grupos
                </Button>
                <Button className="w-full" disabled={gerandoMataMata} onClick={() => void gerarMataMataConfig()}>
                  {gerandoMataMata ? "Gerando…" : "Gerar mata-mata"}
                </Button>
                </>
                )}
              </div>
            </section>

            <section className="rounded-[14px] border border-red-200 bg-white">
              <div className="px-4 py-4 sm:px-5">
                <h2 className="text-base font-extrabold text-red-800">Zona de risco</h2>
                <p className="mt-0.5 text-[13px] text-muted">Exclui todos os jogos, grupos e rodadas. As inscrições são mantidas.</p>
                <Button variant="danger" className="mt-3 w-full" disabled={resetando} onClick={resetarJogos} icon={<Trash2 />}>
                  {resetando ? "Apagando…" : "Apagar jogos e grupos"}
                </Button>
              </div>
            </section>
          </aside>

          <div className="sticky bottom-4 z-20 xl:col-span-2">
            <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-white/95 px-4 py-3 shadow-[0_8px_28px_rgba(23,24,28,0.14)] backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-2 text-[13px]">
                <span className={`h-2 w-2 rounded-full ${configAlterada ? "bg-[#e0a526]" : "bg-[#1e7f4f]"}`} />
                <span className={configAlterada ? "font-bold text-ink" : "text-muted"}>
                  {configAlterada ? "Alterações não salvas" : "Configuração salva"}
                </span>
              </div>
              <Button variant="primary" disabled={!config || salvandoConfig} onClick={() => void salvarConfiguracao()} icon={<Save />}>
                {salvandoConfig ? "Salvando…" : "Salvar configuração"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {trocaGruposOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setTrocaGruposOpen(false)}>
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[90dvh] overflow-y-auto overscroll-contain"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Manutenção dos grupos</div>
                  <div className="text-lg font-bold text-slate-900">Trocar duplas entre grupos</div>
                  <div className="text-sm text-slate-600 mt-1">
                    O sistema vai trocar as duplas selecionadas entre os grupos e regerar os jogos da fase de grupos.
                  </div>
                </div>
                <button type="button" onClick={() => setTrocaGruposOpen(false)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                  <X className="h-4 w-4" />
                  Fechar
                </button>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Use esse recurso antes de qualquer resultado nos grupos. Ao confirmar, os jogos e rodadas da fase de grupos são recriados.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Dupla 1</label>
                  <select
                    value={trocaGrupoEquipeAId}
                    onChange={(e) => setTrocaGrupoEquipeAId(e.target.value)}
                    disabled={salvandoTrocaGrupos}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white disabled:opacity-50"
                  >
                    {equipesDosGrupos.map((e) => (
                      <option key={e.equipeId} value={e.equipeId}>
                        {e.grupoNome} - {e.equipeNome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Dupla 2</label>
                  <select
                    value={trocaGrupoEquipeBId}
                    onChange={(e) => setTrocaGrupoEquipeBId(e.target.value)}
                    disabled={salvandoTrocaGrupos}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white disabled:opacity-50"
                  >
                    {equipesDosGrupos.map((e) => (
                      <option key={e.equipeId} value={e.equipeId}>
                        {e.grupoNome} - {e.equipeNome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTrocaGruposOpen(false)}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setSalvandoTrocaGrupos(true);
                      setErro(null);
                      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/grupos/trocar-equipes`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          equipeOrigemId: trocaGrupoEquipeAId,
                          equipeDestinoId: trocaGrupoEquipeBId,
                        }),
                      });
                      const payload = (await res.json().catch(() => null)) as any;
                      if (!res.ok) throw new Error(payload?.error || "Falha ao trocar duplas entre grupos");
                      const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                      if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                      setFasePartidas("GRUPOS");
                      await carregarPartidas("GRUPOS");
                      setTrocaGruposOpen(false);
                    } catch (e: any) {
                      setErro(e?.message || "Erro inesperado");
                    } finally {
                      setSalvandoTrocaGrupos(false);
                    }
                  }}
                  disabled={!trocaGrupoEquipeAId || !trocaGrupoEquipeBId || trocaGrupoEquipeAId === trocaGrupoEquipeBId || salvandoTrocaGrupos}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {salvandoTrocaGrupos ? "Salvando..." : "Trocar e regerar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {manualTieBreakOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setManualTieBreakOpen(false)}>
          <div
            className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[85dvh] overflow-y-auto"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Empate técnico</div>
                  <div className="text-lg font-bold text-slate-900">Definir ordem manual para gerar a chave</div>
                  <div className="text-sm text-slate-600 mt-1">
                    O sistema detectou campanha empatada. Ajuste a ordem abaixo para decidir quem fica na melhor colocação.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={confirmandoManualTieBreak}
                  onClick={() => setManualTieBreakOpen(false)}
                  className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                  Fechar
                </button>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Depois que você confirmar, o mata-mata será gerado usando a ordem manual escolhida aqui.
              </div>

              <div className="space-y-4">
                {manualTieBreakGroups.map((grupo) => {
                  const order = manualTieBreakOrder[grupo.key] ?? grupo.items.map((item) => item.equipeId);
                  const map = new Map(grupo.items.map((item) => [item.equipeId, item] as const));
                  return (
                    <div key={grupo.key} className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="bg-slate-50 border-b border-slate-200 px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{grupo.label}</div>
                            <div className="text-xs text-slate-600 mt-0.5">Use as setas para ordenar os empatados.</div>
                          </div>
                          {grupo.rankGrupo === 999 && (
                            <div className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
                              <TrendingUp className="h-3.5 w-3.5" />
                              Classificação por aproveitamento (grupos com tamanhos diferentes)
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-4 space-y-2">
                        {order.map((equipeId, index) => {
                          const item = map.get(equipeId);
                          if (!item) return null;
                          const podeSubir = index > 0;
                          const podeDescer = index < order.length - 1;
                          const usarNormalizado = grupo.rankGrupo === 999 && typeof item.jogosJogados === "number" && Number(item.jogosJogados) > 0;
                          const ap = Number(item.apPercent ?? 0);
                          const vp = Number(item.vitoriasPercent ?? 0);
                          const sgPorJogo = Number(item.saldoGamesPorJogo ?? 0);
                          const gpPorJogo = Number(item.gamesProPorJogo ?? 0);
                          return (
                            <div key={equipeId} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-semibold text-slate-900 truncate">
                                    {index + 1}º - {item.equipeNome}
                                  </div>
                                  <div className="text-xs text-slate-600 truncate">
                                    {item.grupoNome} • V {item.vitorias} • SG {item.saldoGames} • GP {item.gamesPro}
                                  </div>
                                  {usarNormalizado ? (
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-700">
                                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium">
                                        <span className="text-slate-500">J</span>
                                        <span className="font-mono tabular-nums">{Number(item.jogosJogados ?? 0)}</span>
                                      </span>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                                        <span className="text-amber-700">AP%</span>
                                        <span className="font-mono tabular-nums">{ap.toFixed(1)}</span>
                                      </span>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-900">
                                        <span className="text-indigo-700">VIT%</span>
                                        <span className="font-mono tabular-nums">{vp.toFixed(1)}</span>
                                      </span>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium">
                                        <span className="text-slate-500">SG/J</span>
                                        <span className={`font-mono tabular-nums ${sgPorJogo >= 0 ? "text-green-700" : "text-red-700"}`}>
                                          {sgPorJogo > 0 ? `+${sgPorJogo.toFixed(2)}` : sgPorJogo.toFixed(2)}
                                        </span>
                                      </span>
                                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium">
                                        <span className="text-slate-500">GP/J</span>
                                        <span className="font-mono tabular-nums">{gpPorJogo.toFixed(2)}</span>
                                      </span>
                                    </div>
                                  ) : null}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={!podeSubir || confirmandoManualTieBreak}
                                    onClick={() => moverEquipeManualTieBreak({ groupKey: grupo.key, equipeId, delta: -1 })}
                                    className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                                    title="Mover para cima"
                                  >
                                    <ArrowUp className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!podeDescer || confirmandoManualTieBreak}
                                    onClick={() => moverEquipeManualTieBreak({ groupKey: grupo.key, equipeId, delta: 1 })}
                                    className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                                    title="Mover para baixo"
                                  >
                                    <ArrowDown className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={confirmandoManualTieBreak}
                  onClick={() => setManualTieBreakOpen(false)}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={confirmandoManualTieBreak || manualTieBreakGroups.length === 0}
                  onClick={async () => {
                    try {
                      setConfirmandoManualTieBreak(true);
                      setErro(null);
                      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-mata-mata`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ manualTieBreaks: manualTieBreakOrder }),
                      });
                      const payload = (await res.json().catch(() => null)) as any;
                      if (!res.ok) {
                        if (payload?.code === "TIE_BREAK_REQUIRED" && Array.isArray(payload?.tieGroups)) {
                          const groups = payload.tieGroups as ManualTieBreakGroup[];
                          setManualTieBreakGroups(groups);
                          setManualTieBreakOrder(
                            Object.fromEntries(groups.map((g) => [g.key, g.items.map((i) => i.equipeId)]))
                          );
                          return;
                        }
                        throw new Error(payload?.error || "Falha ao gerar mata-mata");
                      }

                      if (payload?.fase) {
                        setFasePartidas(payload.fase);
                        await carregarPartidas(payload.fase);
                      } else {
                        await carregarPartidas();
                      }
                      setManualTieBreakOpen(false);
                    } catch (e: any) {
                      setErro(e?.message || "Erro inesperado");
                    } finally {
                      setConfirmandoManualTieBreak(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {confirmandoManualTieBreak ? "Confirmando…" : "Confirmar ordem e gerar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {montagemGruposOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setMontagemGruposOpen(false)}>
          <div
            className="w-full max-w-5xl rounded-xl border border-slate-200 bg-white shadow-lg max-h-[85dvh] overflow-y-auto"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wider">Montagem manual</div>
                  <div className="text-lg font-bold text-slate-900">Definir grupo e cabeças de chave</div>
                  <div className="text-sm text-slate-600 mt-1">
                    Preencha o grupo de cada dupla e marque até <span className="font-semibold text-amber-700">1 cabeça de chave por grupo</span>.
                  </div>
                </div>
                <button type="button" onClick={() => setMontagemGruposOpen(false)} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                  <X className="h-4 w-4" />
                  Fechar
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="text-sm font-medium text-slate-900">Validação de quantidades</div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-4 gap-3">
                  {gruposEsperadosMontagem.map((grupo) => {
                    const valido = grupo.atual === grupo.esperado;
                    return (
                      <div key={grupo.nome} className={`rounded-md border px-3 py-2 ${valido ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                        <div className="text-sm font-semibold text-slate-900">{grupo.nome}</div>
                        <div className="text-xs text-slate-600">Esperado: {grupo.esperado}</div>
                        <div className={`text-xs font-semibold ${valido ? "text-emerald-700" : "text-amber-700"}`}>Atual: {grupo.atual}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr className="text-left">
                      <th className="px-4 py-3 font-semibold text-slate-700">Dupla</th>
                      <th className="px-4 py-3 font-semibold text-slate-700">Atletas</th>
                      <th className="px-4 py-3 font-semibold text-slate-700">Grupo</th>
                      <th className="px-4 py-3 font-semibold text-amber-700">
                        <span className="inline-flex items-center gap-1">
                          <Crown className="h-4 w-4" />
                          Cabeça
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {montagemGruposLinhas.map((linha) => {
                      const mesmaGrupoCabeca = linha.grupoNome
                        ? montagemGruposLinhas.find(
                            (outra) => outra.grupoNome === linha.grupoNome && outra.cabecaChave && outra.equipeId !== linha.equipeId,
                          )
                        : undefined;
                      const podeMarcarCabeca = Boolean(linha.grupoNome) && !mesmaGrupoCabeca;
                      return (
                        <tr
                          key={linha.equipeId}
                          className={`border-b border-slate-100 last:border-b-0 ${linha.cabecaChave ? "bg-amber-50/60" : ""}`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {linha.cabecaChave && (
                                <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-100 p-0.5 text-amber-600">
                                  <Crown className="h-3.5 w-3.5" />
                                </span>
                              )}
                              <span className="font-medium text-slate-900">{linha.equipeNome}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{linha.atletas.length > 0 ? linha.atletas.join(" / ") : "-"}</td>
                          <td className="px-4 py-3 w-48">
                            <select
                              value={linha.grupoNome}
                              onChange={(e) =>
                                setMontagemGruposLinhas((prev) =>
                                  prev.map((item) =>
                                    item.equipeId === linha.equipeId
                                      ? {
                                          ...item,
                                          grupoNome: e.target.value,
                                          cabecaChave:
                                            e.target.value &&
                                            Boolean(
                                              prev.find(
                                                (outra) =>
                                                  outra.equipeId !== linha.equipeId && outra.grupoNome === e.target.value && outra.cabecaChave,
                                              ),
                                            )
                                              ? false
                                              : item.cabecaChave,
                                        }
                                      : item,
                                  ),
                                )
                              }
                              className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                            >
                              <option value="">Selecione</option>
                              {gruposEsperadosMontagem.map((grupo) => (
                                <option key={grupo.nome} value={grupo.nome}>
                                  {grupo.nome}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 w-28">
                            <button
                              type="button"
                              disabled={!podeMarcarCabeca && !linha.cabecaChave}
                              onClick={() =>
                                setMontagemGruposLinhas((prev) =>
                                  prev.map((item) =>
                                    item.equipeId === linha.equipeId ? { ...item, cabecaChave: !item.cabecaChave } : item,
                                  ),
                                )
                              }
                              className={`inline-flex w-full items-center justify-center gap-1 rounded-md border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                linha.cabecaChave
                                  ? "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-200"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              {linha.cabecaChave ? (
                                <>
                                  <Crown className="h-3.5 w-3.5" /> Selecionada
                                </>
                              ) : mesmaGrupoCabeca ? (
                                "Já há uma"
                              ) : (
                                "Selecionar"
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMontagemGruposOpen(false)}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmarMontagemManualGrupos}
                  disabled={salvandoMontagemGrupos || gruposEsperadosMontagem.length === 0}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {salvandoMontagemGrupos ? "Confirmando…" : "Confirmar grupos"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
