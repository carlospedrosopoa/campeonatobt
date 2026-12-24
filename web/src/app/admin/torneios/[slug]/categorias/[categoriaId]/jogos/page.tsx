"use client";

import { rotuloQuadra } from "@/lib/quadra";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Banknote,
  Calendar,
  ChevronDown,
  ChevronRight,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  Gamepad2,
  ImageIcon,
  MapPin,
  Network,
  Pencil,
  RefreshCw,
  Save,
  Settings,
  Smartphone,
  Swords,
  TrendingUp,
  Trophy,
  Trash2,
  X,
} from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Menu } from "@/components/admin/ui";
import { CategoriaHeader } from "@/components/admin/categoria-header";
import { gerarCardPartidaAdmin } from "@/lib/match-card-client";
import { abrirTabelaJogosPdfPorChaves } from "@/lib/jogos-tabela-pdf-client";
import { exportarPlanilhaContingenciaCategoria } from "@/lib/jogos-contingencia-excel-client";
import { isRegrasBeachTennisSets, isRegrasVoleiSets, obterRegrasPartidaEfetivas, type FasePartida, type RegrasPartidaConfig, type RegrasPartidaPorFase } from "@/lib/regras-partida";
import { PartidaHeadToHeadButton } from "@/components/admin/PartidaHeadToHeadButton";
import { NomeEquipeComSobrenome } from "@/lib/nome-atleta";
import { CriteriosDesempate } from "@/components/CriteriosDesempate";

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
    jogosAnulados?: number;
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
  /** placar informado por atleta, aguardando confirmacao */
  placarPendente?: {
    id: string;
    detalhesPlacar: { set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[] | null;
    vencedorId: string | null;
    informadoPor: { id: string; nome: string };
    informadoPeloLado: "A" | "B" | null;
    informadoEm: string;
  } | null;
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

type FiltroStatusPartida = "TODOS" | "A_JOGAR" | "SEM_HORARIO" | "FINALIZADOS";

function partidaFinalizada(p: { status: string }) {
  return p.status === "FINALIZADA" || p.status === "WO";
}

function passaFiltroStatus(p: { status: string; dataHorario?: string | null }, filtro: FiltroStatusPartida) {
  if (filtro === "TODOS") return true;
  if (filtro === "FINALIZADOS") return partidaFinalizada(p);
  if (filtro === "SEM_HORARIO") return p.status === "AGENDADA" && !p.dataHorario;
  return p.status === "AGENDADA";
}

const getStatusBadge = (status: string, dataHorario?: string | null) => {
  if (status === "AGENDADA" && !dataHorario) return <Badge tone="neutral">Sem horário</Badge>;
  if (status === "AGENDADA") return <Badge tone="warning">A jogar</Badge>;
  if (status === "FINALIZADA") return <Badge tone="success">Finalizado</Badge>;
  if (status === "WO") return <Badge tone="danger">W.O.</Badge>;
  if (status === "CANCELADA") return <Badge tone="neutral">Anulada</Badge>;
  return <Badge tone="neutral">{status}</Badge>;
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
  const [decidindoPlacarId, setDecidindoPlacarId] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  const [config, setConfig] = useState<CategoriaConfig | null>(null);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [gerandoGrupos, setGerandoGrupos] = useState(false);
  const [recalculando, setRecalculando] = useState(false);
  const [gerandoMataMata, setGerandoMataMata] = useState(false);
  const [gerandoProximaFase, setGerandoProximaFase] = useState(false);
  const [resetando, setResetando] = useState(false);

  const [manualTieBreakOpen, setManualTieBreakOpen] = useState(false);
  const [manualTieBreakGroups, setManualTieBreakGroups] = useState<ManualTieBreakGroup[]>([]);
  const [manualTieBreakOrder, setManualTieBreakOrder] = useState<Record<string, string[]>>({});
  const [confirmandoManualTieBreak, setConfirmandoManualTieBreak] = useState(false);

  const [classificacao, setClassificacao] = useState<GrupoClassificacao[]>([]);
  // grupos com a lista de jogos aberta (fase de grupos: classificacao + jogos de cada grupo)
  const [gruposAbertos, setGruposAbertos] = useState<Set<string>>(new Set());

  const [fasePartidas, setFasePartidas] = useState<"GRUPOS" | "OITAVAS" | "QUARTAS" | "SEMI" | "FINAL">("GRUPOS");
  const [partidas, setPartidas] = useState<Partida[]>([]);
  const [carregandoPartidas, setCarregandoPartidas] = useState(false);
  const [filtroAtletaId, setFiltroAtletaId] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusPartida>("TODOS");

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

    if (resConfig.ok) setConfig((await resConfig.json()) as CategoriaConfig);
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

  /** Liga ou grupo unico sem final: com os jogos encerrados, 1o e 2o da classificacao sao campeao e vice. */
  async function resultadoSemFinal() {
    const [resCfg, resGrupos, resClass] = await Promise.all([
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/config`, { cache: "no-store" }),
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=GRUPOS`, { cache: "no-store" }),
      fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" }),
    ]);
    if (!resCfg.ok || !resGrupos.ok || !resClass.ok) return null;
    const cfg = (await resCfg.json()) as CategoriaConfig;
    const semFinal =
      cfg.formato === "LIGA" || (cfg.formato === "GRUPOS" && (cfg.fase2?.habilitada === false || cfg.fase2?.temFinal === false));
    if (!semFinal) return null;
    const grupos = (await resClass.json()) as GrupoClassificacao[];
    if (grupos.length !== 1) return null;
    const jogosGrupo = ((await resGrupos.json()) as (Partida & { amistoso?: boolean })[]).filter((p) => !p.amistoso);
    const encerrados = jogosGrupo.every((p) => p.status === "FINALIZADA" || p.status === "WO" || p.status === "CANCELADA");
    if (!encerrados || !jogosGrupo.some((p) => p.status === "FINALIZADA" || p.status === "WO")) return null;
    const [primeiro, segundo] = grupos[0].equipes;
    if (!primeiro || !segundo) return null;
    return {
      campeao: primeiro.equipeNome || primeiro.equipeId.slice(0, 8),
      vice: segundo.equipeNome || segundo.equipeId.slice(0, 8),
    };
  }

  // Liga, ou grupo unico com a final desligada: nao ha mata-mata para gerar
  const semMataMata =
    !!config &&
    (config.formato === "LIGA" ||
      (config.formato === "GRUPOS" &&
        classificacao.length === 1 &&
        (config.fase2?.habilitada === false || config.fase2?.temFinal === false)));

  async function carregarResultadoFinal() {
    try {
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas?fase=FINAL`, { cache: "no-store" });
      if (!res.ok) return setResultadoFinal(null);
      const jogos = (await res.json()) as Partida[];
      const final = jogos.find((p) => (p.status === "FINALIZADA" || p.status === "WO") && p.vencedorId);
      if (!final) return setResultadoFinal(await resultadoSemFinal());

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

  async function decidirPlacarPendente(p: Partida, acao: "confirmar" | "recusar") {
    const pend = p.placarPendente;
    if (!pend) return;
    const texto = (pend.detalhesPlacar ?? []).map((s) => `${s.a}-${s.b}`).join(" · ");
    const pergunta =
      acao === "confirmar"
        ? `Confirmar o placar ${texto} informado por ${pend.informadoPor.nome}? Ele passa a valer como resultado oficial.`
        : `Recusar o placar ${texto} informado por ${pend.informadoPor.nome}? O jogo volta a ficar sem placar.`;
    if (!window.confirm(pergunta)) return;
    try {
      setDecidindoPlacarId(p.id);
      setErro(null);
      const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${p.id}/placar-pendente`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Não foi possível concluir");
      await carregarPartidas();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setDecidindoPlacarId(null);
    }
  }

  function renderPartidaCard(p: Partida) {
    const finalizada = partidaFinalizada(p);
    const sets = (p.detalhesPlacar ?? []).slice().sort((a, b) => a.set - b.set);
    const venceuA = Boolean(p.vencedorId) && p.vencedorId === p.equipeAId;
    const venceuB = Boolean(p.vencedorId) && p.vencedorId === p.equipeBId;
    const data = p.dataHorario ? new Date(p.dataHorario) : null;
    const dataValida = data && !Number.isNaN(data.getTime()) ? data : null;
    const hora = dataValida
      ? dataValida.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })
      : null;
    const dia = dataValida
      ? dataValida.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })
      : null;
    const local = p.arenaNome ? `${p.arenaNome}${p.quadra ? ` · Q${p.quadra.replace(/^quadra\s*/i, "")}` : ""}` : rotuloQuadra(p.quadra);

    const linhaEquipe = (lado: "A" | "B") => {
      const venceu = lado === "A" ? venceuA : venceuB;
      const perdeu = finalizada && !venceu && Boolean(p.vencedorId);
      return (
        <div className="flex items-center justify-between gap-3">
          <span className={`min-w-0 truncate text-sm leading-tight ${venceu ? "font-extrabold text-ink" : perdeu ? "font-semibold text-muted" : "font-semibold text-ink"}`}>
            {lado === "A" ? (
              <NomeEquipeComSobrenome atletas={p.equipeAAtletas} nomeEquipeFallback={p.equipeANome || p.equipeAId.slice(0, 8)} />
            ) : (
              <NomeEquipeComSobrenome atletas={p.equipeBAtletas} nomeEquipeFallback={p.equipeBNome || p.equipeBId.slice(0, 8)} />
            )}
          </span>
          <span className={`flex shrink-0 gap-1 font-display text-[19px] font-bold tabular-nums ${perdeu ? "text-muted" : "text-ink"}`}>
            {sets.length === 0 ? (
              <span className="w-6 text-center text-[#b5b2aa]">–</span>
            ) : (
              sets.map((s) => {
                const valor = lado === "A" ? s.a : s.b;
                const tb = s.tiebreak ? (lado === "A" ? s.tbA : s.tbB) : undefined;
                return (
                  <span key={s.set} className="relative w-6 text-center">
                    {valor}
                    {tb !== undefined && tb !== null && <sup className="absolute -right-1 top-0 text-[10px] font-semibold text-muted">{tb}</sup>}
                  </span>
                );
              })
            )}
          </span>
        </div>
      );
    };

    const iconBtn =
      "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sand-2 hover:text-ink [&_svg]:h-4 [&_svg]:w-4";

    return (
      <div
        key={p.id}
        className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-b border-sand-2 px-4 py-3 last:border-b-0 hover:bg-paper sm:px-5 md:grid-cols-[80px_minmax(0,1fr)_auto]"
      >
        <div className="min-w-0">
          {hora ? (
            <>
              <div className="font-display text-xl font-bold leading-none tabular-nums text-ink">{hora}</div>
              <div className="mt-1 truncate text-xs text-muted">{dia}</div>
            </>
          ) : (
            <>
              <div className="font-display text-xl font-bold leading-none text-[#8a4e00]">—</div>
              <div className="mt-1 truncate text-xs font-bold text-[#8a4e00]">
                {p.dataLimite ? `até ${formatDataHora(p.dataLimite)}` : "Sem horário"}
              </div>
            </>
          )}
        </div>

        <div className="min-w-0 space-y-1">
          {linhaEquipe("A")}
          {linhaEquipe("B")}
          {p.placarPendente && !finalizada && (() => {
            const pend = p.placarPendente;
            const texto = (pend.detalhesPlacar ?? []).map((s) => `${s.a}-${s.b}`).join(" · ");
            const atletasDupla = pend.informadoPeloLado === "A" ? p.equipeAAtletas : pend.informadoPeloLado === "B" ? p.equipeBAtletas : undefined;
            const dupla = atletasDupla?.map((a) => a.nome.trim().split(/s+/)[0]).join("/") ?? null;
            const ocupado = decidindoPlacarId === p.id;
            return (
              <div className="mt-1 flex flex-wrap items-center gap-2 rounded-[10px] bg-[#fdf1dc] px-3 py-2 text-xs text-[#6b3d00]">
                <span className="min-w-0 flex-1">
                  <strong>Aguardando confirmação:</strong> <span className="font-bold tabular-nums">{texto}</span>, informado por{" "}
                  {pend.informadoPor.nome}
                  {dupla ? ` (dupla ${dupla})` : ""}
                </span>
                <Button size="sm" variant="dark" disabled={ocupado} onClick={() => void decidirPlacarPendente(p, "confirmar")}>
                  {ocupado ? "…" : "Confirmar"}
                </Button>
                <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void decidirPlacarPendente(p, "recusar")}>
                  Recusar
                </Button>
              </div>
            );
          })()}
          <div className="flex items-center gap-1.5 pt-0.5 text-xs text-muted">
            {p.arenaLogoUrl ? <img src={p.arenaLogoUrl} alt="" className="h-4 w-4 rounded-full object-cover" /> : <MapPin className="h-3.5 w-3.5" />}
            <span className="truncate">{local ?? "Local a definir"}</span>
            {p.grupoNome && fasePartidas !== "GRUPOS" && <span className="truncate">· {p.grupoNome}</span>}
          </div>
        </div>

        <div className="col-span-2 flex items-center justify-end gap-1 md:col-span-1">
          <span className="mr-auto md:mr-2">{getStatusBadge(p.status, p.dataHorario)}</span>
          <PartidaHeadToHeadButton slug={slug} categoriaId={categoriaId} partidaId={p.id} compact />
          <button type="button" onClick={() => gerarCardPartida(p)} className={iconBtn} title="Gerar card da partida" aria-label="Gerar card da partida">
            <ImageIcon />
          </button>
          <button type="button" onClick={() => abrirAgendamento(p)} className={iconBtn} title="Agendar horário e quadra" aria-label="Agendar horário e quadra">
            <Calendar />
          </button>
          {fasePartidas !== "GRUPOS" && p.status === "AGENDADA" && (
            <button type="button" onClick={() => abrirAlterarConfronto(p)} className={iconBtn} title="Alterar confronto" aria-label="Alterar confronto">
              <Pencil />
            </button>
          )}
          <Button size="sm" variant={finalizada ? "secondary" : "dark"} onClick={() => startEditPartida(p)} className="ml-1">
            {finalizada ? "Editar placar" : "Lançar placar"}
          </Button>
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

  async function recalcularClassificacao() {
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
  }

  async function gerarProximaFase() {
    try {
      setGerandoProximaFase(true);
      let proximaFaseDestino: string | null = null;
      if (fasePartidas === "GRUPOS") {
        const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-mata-mata`, { method: "POST" });
        const payload = (await res.json().catch(() => null)) as any;
        if (!res.ok) {
          if (res.status === 409 && payload?.code === "TIE_BREAK_REQUIRED") {
            const groups = (Array.isArray(payload.tieGroups) ? payload.tieGroups : []) as ManualTieBreakGroup[];
            setManualTieBreakGroups(groups);
            // ordem inicial = a sugerida pelo sistema (sem isso as setas nao mexiam e o 1o "Confirmar" voltava o mesmo erro)
            setManualTieBreakOrder(Object.fromEntries(groups.map((g) => [g.key, g.items.map((i) => i.equipeId)])));
            setManualTieBreakOpen(true);
            return;
          }
          throw new Error(payload?.error || "Falha ao gerar mata-mata");
        }
        proximaFaseDestino =
          (payload?.proximaFase as string) ||
          (payload?.primeiraFase as string) ||
          (payload?.faseCriada as string) ||
          null;
        if (!proximaFaseDestino) {
          const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
          if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
        }
      } else {
        const res = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/gerar-proxima-fase`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ faseAtual: fasePartidas }),
        });
        const payload = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(payload?.error || "Falha ao gerar próxima fase");
        proximaFaseDestino = (payload?.faseCriada || payload?.faseAtualizada) as string | null;
        if (!proximaFaseDestino) {
          throw new Error("A próxima fase ainda não está pronta. Verifique se todos os jogos da fase atual estão finalizados.");
        }
      }
      if (proximaFaseDestino) {
        setFasePartidas(proximaFaseDestino as any);
        await carregarPartidas(proximaFaseDestino as any);
      } else {
        await carregarPartidas();
      }
      await carregarResultadoFinal();
    } catch (e: any) {
      setErro(e?.message || "Erro inesperado");
    } finally {
      setGerandoProximaFase(false);
    }
  }

  const FASES_PARTIDA = [
    { id: "GRUPOS", label: "Fase de grupos" },
    { id: "OITAVAS", label: "Oitavas" },
    { id: "QUARTAS", label: "Quartas" },
    { id: "SEMI", label: "Semifinal" },
    { id: "FINAL", label: "Final" },
  ] as const;
  const indiceFaseAtual = FASES_PARTIDA.findIndex((f) => f.id === fasePartidas);
  const totalFase = partidas.length;
  const finalizadasFase = partidas.filter(partidaFinalizada).length;
  const progressoFase = totalFase > 0 ? Math.round((finalizadasFase / totalFase) * 100) : 0;
  const contagemStatus: Record<FiltroStatusPartida, number> = {
    TODOS: partidasFiltradas.length,
    A_JOGAR: partidasFiltradas.filter((p) => passaFiltroStatus(p, "A_JOGAR")).length,
    SEM_HORARIO: partidasFiltradas.filter((p) => passaFiltroStatus(p, "SEM_HORARIO")).length,
    FINALIZADOS: partidasFiltradas.filter((p) => passaFiltroStatus(p, "FINALIZADOS")).length,
  };
  const visivel = (p: Partida) => passaFiltroStatus(p, filtroStatus);
  const classificamPorGrupo = config?.classificacao?.porGrupo ?? 0;
  const mostrarClassificacaoLateral = fasePartidas === "GRUPOS" && classificacao.length > 0;
  const rotuloProximaFase = fasePartidas === "GRUPOS" ? "Gerar mata-mata" : "Gerar próxima fase";


  function renderTabelaClassificacao(g: GrupoClassificacao) {
    return (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-[11px] font-bold text-muted">
              <th className="w-9 py-1.5 text-left" />
              <th className="py-1.5 text-left">Dupla</th>
              <th className="w-8 py-1.5 text-right" title="Pontos">P</th>
              <th className="w-8 py-1.5 text-right" title="Jogos">J</th>
              <th className="w-8 py-1.5 text-right" title="Vitórias">V</th>
              <th className="w-10 py-1.5 text-right" title="Saldo de games">SG</th>
              <th className="w-9 py-1.5 text-right" title="Games pró">GP</th>
              <th className="w-11 py-1.5 text-right" title="Aproveitamento">AP</th>
            </tr>
          </thead>
          <tbody>
            {g.equipes.map((e, idx) => {
              const ap = e.jogosJogados > 0 ? Math.round((e.pontos / (e.jogosJogados * 3)) * 100) : 0;
              const classifica = classificamPorGrupo > 0 ? idx < classificamPorGrupo : idx < 2;
              return (
                <tr key={e.equipeId} className="border-t border-sand-2">
                  <td className="py-1.5">
                    <span
                      className={`inline-flex h-5 min-w-[26px] px-1 items-center justify-center rounded-md text-[11px] font-extrabold ${
                        classifica ? "bg-[#e3f3ea] text-[#17663f]" : "bg-sand-2 text-ink-2"
                      }`}
                    >
                      {idx + 1}º
                    </span>
                  </td>
                  <td className="max-w-0 py-1.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      {Boolean(e.cabecaChave) && (
                        <span title="Cabeça de chave do grupo" className="shrink-0 text-[#b7791f]">
                          <Crown className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <span className="truncate font-semibold leading-tight text-ink">
                        <NomeEquipeComSobrenome atletas={equipeAtletasMap.get(e.equipeId)} nomeEquipeFallback={e.equipeNome || e.equipeId.slice(0, 8)} />
                      </span>
                    </div>
                  </td>
                  <td className="py-1.5 text-right font-extrabold tabular-nums text-ink">{e.pontos}</td>
                  <td className="py-1.5 text-right tabular-nums text-ink-2">{e.jogosJogados + (e.jogosAnulados ?? 0)}</td>
                  <td className="py-1.5 text-right tabular-nums text-ink-2">{e.jogosVencidos}</td>
                  <td className={`py-1.5 text-right font-bold tabular-nums ${e.saldoGames >= 0 ? "text-[#17663f]" : "text-[#a11f14]"}`}>
                    {e.saldoGames > 0 ? `+${e.saldoGames}` : e.saldoGames}
                  </td>
                  <td className="py-1.5 text-right tabular-nums text-ink-2">{e.gamesPro}</td>
                  <td className="py-1.5 text-right tabular-nums text-ink-2">{ap}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
    );
  }

  const barraFiltros = (
    <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center sm:px-5">
      <div className="-mx-1 flex gap-0.5 overflow-x-auto rounded-[10px] bg-sand-2 p-[3px] [scrollbar-width:none]">
        {(
          [
            { id: "TODOS", label: "Todos" },
            { id: "A_JOGAR", label: "A jogar" },
            { id: "SEM_HORARIO", label: "Sem horário" },
            { id: "FINALIZADOS", label: "Finalizados" },
          ] as const
        ).map((f) => {
          const on = filtroStatus === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFiltroStatus(f.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
                on ? "bg-white font-bold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "font-semibold text-ink-2 hover:text-ink"
              }`}
            >
              {f.label} <span className="tabular-nums">{contagemStatus[f.id]}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 lg:ml-auto">
        <select
          value={filtroAtletaId}
          onChange={(e) => setFiltroAtletaId(e.target.value)}
          aria-label="Filtrar partidas por atleta"
          className="h-9 min-w-0 flex-1 rounded-[9px] border border-line bg-white px-2.5 text-[13px] text-ink outline-none focus:border-[#b5b2aa] lg:w-56 lg:flex-none"
        >
          <option value="">Todos os atletas</option>
          {atletasFiltroOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          onClick={() => carregarPartidas()}
          disabled={carregandoPartidas}
          aria-label="Atualizar partidas"
          title="Atualizar partidas"
          className="w-9 px-0"
        >
          <RefreshCw className={carregandoPartidas ? "animate-spin" : ""} />
        </Button>
      </div>
    </div>
  );

  function alternarGrupo(nome: string) {
    setGruposAbertos((atual) => {
      const novo = new Set(atual);
      if (novo.has(nome)) novo.delete(nome);
      else novo.add(nome);
      return novo;
    });
  }

  // fase de grupos: cada grupo com a classificacao e, logo abaixo, os jogos dele (abre e fecha)
  const blocosGrupos = (() => {
    const nomesClassificacao = new Set(classificacao.map((g) => (g.grupoNome || "").trim()));
    const semClassificacao = partidasAgrupadasPorGrupo.filter((g) => !nomesClassificacao.has(g.grupoNome));
    const blocos = [
      ...classificacao.map((g) => ({ chave: g.grupoId, nome: (g.grupoNome || "").trim(), grupo: g as GrupoClassificacao | null })),
      ...semClassificacao.map((g) => ({ chave: g.grupoNome, nome: g.grupoNome, grupo: null as GrupoClassificacao | null })),
    ];
    const todosAbertos = blocos.length > 0 && blocos.every((b) => gruposAbertos.has(b.nome));
    return (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink">Grupos</h2>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setGruposAbertos(todosAbertos ? new Set() : new Set(blocos.map((b) => b.nome)))}>
              {todosAbertos ? "Fechar todos os jogos" : "Abrir todos os jogos"}
            </Button>
            <Button variant="ghost" size="sm" disabled={recalculando} onClick={() => void recalcularClassificacao()} icon={<RefreshCw className={recalculando ? "animate-spin" : ""} />}>
              {recalculando ? "Recalculando…" : "Recalcular"}
            </Button>
          </div>
        </div>
        <CriteriosDesempate />
        <Card className="overflow-hidden [&>div]:border-b-0">{barraFiltros}</Card>
        {blocos.map((b) => {
          const jogosGrupo = partidas.filter((p) => (p.grupoNome || "Sem grupo").trim() === (b.nome || "Sem grupo"));
          const finalizados = jogosGrupo.filter(partidaFinalizada).length;
          const jogosVisiveis = partidasFiltradas.filter((p) => (p.grupoNome || "Sem grupo").trim() === (b.nome || "Sem grupo")).filter(visivel);
          // filtro por atleta abre sozinho os grupos onde ele joga
          const aberto = gruposAbertos.has(b.nome) || Boolean(filtroAtletaId);
          return (
            <Card key={b.chave} className="overflow-hidden">
              <div className="flex items-center justify-between px-4 pt-3 sm:px-5">
                <span className="font-extrabold text-ink">{b.nome || "Sem grupo"}</span>
                {jogosGrupo.length > 0 && (
                  <span className="text-xs tabular-nums text-muted">
                    {finalizados}/{jogosGrupo.length} jogos
                  </span>
                )}
              </div>
              {b.grupo && <div className="px-4 pb-2 sm:px-5">{renderTabelaClassificacao(b.grupo)}</div>}
              <button
                type="button"
                onClick={() => alternarGrupo(b.nome)}
                aria-expanded={aberto}
                className="flex w-full items-center justify-between gap-2 border-t border-line bg-paper px-4 py-2.5 text-left text-[13px] font-bold text-ink-2 hover:bg-sand-2 sm:px-5"
              >
                <span>
                  Jogos do {b.nome || "grupo"}{" "}
                  <span className="font-semibold text-muted">
                    ({jogosVisiveis.length}
                    {jogosVisiveis.length !== jogosGrupo.length ? ` de ${jogosGrupo.length}` : ""})
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? "rotate-180" : ""}`} />
              </button>
              {aberto &&
                (jogosVisiveis.length === 0 ? (
                  <p className="border-t border-sand-2 px-4 py-3 text-sm text-muted sm:px-5">Nenhum jogo deste grupo no filtro atual.</p>
                ) : (
                  <div className="border-t border-sand-2">{jogosVisiveis.map((p) => renderPartidaCard(p))}</div>
                ))}
            </Card>
          );
        })}
      </section>
    );
  })();
  return (
    <div className="space-y-5">
      <CategoriaHeader
        slug={slug}
        categoriaId={categoriaId}
        categoria={categoria}
        ativa="jogos"
        acoes={
          <>
            <Menu
              items={[
                {
                  label: gerandoRelatorioJogos ? "Gerando PDF…" : "Tabela de jogos (PDF)",
                  icon: <FileText />,
                  onSelect: () => void gerarRelatorioJogos(),
                  disabled: !categoria || gerandoRelatorioJogos,
                },
                {
                  label: gerandoRelatorioClassificacao ? "Gerando…" : "Classificação com fotos (PNG)",
                  icon: <Crown />,
                  onSelect: () => void gerarRelatorioClassificacao(),
                  disabled: classificacao.length === 0 || gerandoRelatorioClassificacao,
                },
                {
                  label: gerandoPlanilhaContingencia ? "Gerando Excel…" : "Excel de contingência",
                  icon: <FileSpreadsheet />,
                  onSelect: () => void gerarPlanilhaContingencia(),
                  disabled: !categoria || gerandoPlanilhaContingencia,
                },
              ]}
              trigger={({ toggle }) => (
                <Button onClick={toggle} icon={<Download />}>
                  Exportar
                  <ChevronDown className="!h-3.5 !w-3.5" />
                </Button>
              )}
            />
            {!semMataMata && (
              <Button
                variant="primary"
                disabled={gerandoProximaFase || fasePartidas === "FINAL"}
                onClick={() => void gerarProximaFase()}
                title="Gera o mata-mata depois dos grupos, ou sincroniza a fase seguinte"
              >
                {gerandoProximaFase ? "Gerando…" : rotuloProximaFase}
                <ChevronRight />
              </Button>
            )}
          </>
        }
      />

      {erro && <Alert>{erro}</Alert>}

      {resultadoFinal && (
        <Card className="flex flex-col gap-4 overflow-hidden p-5 sm:flex-row sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-signal text-white">
            <Trophy className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-signal-strong">Categoria concluída</div>
            <div className="mt-1 font-display text-2xl font-bold leading-tight text-ink">{resultadoFinal.campeao}</div>
            <div className="text-[13px] text-ink-2">
              Campeões · vice: <span className="font-semibold text-ink">{resultadoFinal.vice}</span>
            </div>
          </div>
        </Card>
      )}

      <Card className="flex items-stretch gap-1 overflow-x-auto p-1.5 [scrollbar-width:none]">
        {FASES_PARTIDA.map((fase, idx) => {
          const atual = fase.id === fasePartidas;
          const passada = idx < indiceFaseAtual;
          return (
            <Fragment key={fase.id}>
              {idx > 0 && <ChevronRight className="my-auto h-4 w-4 shrink-0 text-[#b5b2aa]" />}
              <button
                type="button"
                onClick={() => setFasePartidas(fase.id)}
                aria-pressed={atual}
                className={`flex min-w-[150px] flex-1 items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors ${
                  atual ? "bg-ocean-soft" : "hover:bg-sand"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                    atual ? "bg-ocean text-white" : passada ? "bg-ink text-white" : "border-[1.5px] border-[#b5b2aa] text-muted"
                  }`}
                >
                  {fase.id === "FINAL" ? <Crown className="h-3.5 w-3.5" /> : idx + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${atual ? "font-extrabold text-ink" : "font-bold text-ink-2"}`}>{fase.label}</span>
                  <span className={`block truncate text-xs ${atual ? "font-semibold text-ocean-strong" : "text-muted"}`}>
                    {atual ? (carregandoPartidas ? "Carregando…" : totalFase ? `${finalizadasFase} de ${totalFase} jogos` : "Sem jogos") : "Ver jogos"}
                  </span>
                </span>
                {atual && totalFase > 0 && (
                  <span className="hidden h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-white xl:block">
                    <span className="block h-1.5 rounded-full bg-ocean" style={{ width: `${progressoFase}%` }} />
                  </span>
                )}
              </button>
            </Fragment>
          );
        })}
      </Card>

      {mostrarClassificacaoLateral ? (
        blocosGrupos
      ) : (
      <div className="space-y-5">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">Classificação</h2>
            <Button variant="ghost" size="sm" disabled={recalculando} onClick={() => void recalcularClassificacao()} icon={<RefreshCw className={recalculando ? "animate-spin" : ""} />}>
              {recalculando ? "Recalculando…" : "Recalcular"}
            </Button>
          </div>
          {classificacao.length === 0 ? (
            <Card>
              <EmptyState title="Sem classificação ainda" description="Gere os grupos na aba Configuração ou recalcule depois dos primeiros jogos." />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {classificacao.map((g) => {
                const jogosGrupo = partidas.filter((p) => (p.grupoNome || "").trim() === (g.grupoNome || "").trim());
                const jogosGrupoFinalizados = jogosGrupo.filter(partidaFinalizada).length;
                return (
                  <Card key={g.grupoId} className="px-4 py-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-extrabold text-ink">{g.grupoNome}</span>
                      {jogosGrupo.length > 0 && (
                        <span className="text-xs tabular-nums text-muted">
                          {jogosGrupoFinalizados}/{jogosGrupo.length} jogos
                        </span>
                      )}
                    </div>
                    {renderTabelaClassificacao(g)}
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-ink">Partidas</h2>
          <Card className="overflow-hidden">
            {barraFiltros}
            <div className="px-4 empty:hidden sm:px-5 [&>*:last-child]:mb-4">
        {classificadosByes?.classificadosParaProximaFase && classificadosByes.classificadosParaProximaFase.length > 0 && fasePartidas !== "GRUPOS" && fasePartidas !== "FINAL" && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-gradient-to-br from-emerald-50 via-white to-white p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <div className="inline-flex items-center justify-center rounded-md bg-emerald-500 text-white p-1.5 shadow-sm">
                <Trophy className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Classificados para {labelFasePartida(classificadosByes.proximaFase)}
                </div>
                <div className="text-xs text-emerald-700/80">
                  Estas equipes passaram direto por bye e já estão garantidas na próxima fase.
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {classificadosByes.classificadosParaProximaFase.map((item, idx) => (
                <div key={item.equipeId} className="relative rounded-lg border border-emerald-100 bg-white p-4 shadow-sm hover:shadow-md transition-all">
                  <div className="absolute -top-2 -left-2 inline-flex items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 shadow-sm">
                    #{idx + 1}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    {item.seedLabel}
                    {item.grupoNome ? ` • ${item.grupoNome}` : ""}
                  </div>
                  <div className="font-semibold text-slate-900 leading-tight">
                    {item.equipeNome}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 border border-emerald-100 px-2 py-1 text-[11px] font-medium text-emerald-800">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Classificado direto (bye)
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {classificadosByes?.proximaFase === fasePartidas && partidasFiltradas.length === 0 && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                  Preview — {labelFasePartida(fasePartidas)}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Os confrontos serão gerados automaticamente após o encerramento da fase anterior.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-50 text-amber-700 border-amber-100">
                A definir
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classificadosByes.classificadosParaProximaFase.map((item, idx) => (
                <div key={`preview-${item.equipeId}`} className="group relative flex flex-col justify-between rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide text-slate-600">
                          {labelFasePartida(classificadosByes.proximaFase)}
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
                          <div className="font-semibold text-slate-900">{item.equipeNome}</div>
                          <div className="mt-1 text-[11px] text-emerald-700 inline-flex items-center gap-1">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                            Classificado por bye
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
                            {classificadosByes.proximaFase === "SEMI" ? "Quartas de final" : "Fase anterior"}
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
        )}
            </div>

            {partidasFiltradas.filter(visivel).length === 0 ? (
              <EmptyState
                icon={<Gamepad2 />}
                title={
                  classificadosByes?.proximaFase === fasePartidas && partidasFiltradas.length === 0
                    ? "Confrontos gerados ao fim da fase anterior"
                    : partidasFiltradas.length > 0
                      ? "Nenhuma partida neste filtro"
                      : "Nenhuma partida nesta fase"
                }
                description={partidasFiltradas.length > 0 ? "Troque o filtro de status ou de atleta." : undefined}
              />
            ) : fasePartidas === "GRUPOS" ? (
              <div>
                {partidasAgrupadasPorGrupo
                  .map((grupo) => ({ ...grupo, partidas: grupo.partidas.filter(visivel) }))
                  .filter((grupo) => grupo.partidas.length > 0)
                  .map((grupo) => (
                    <section key={grupo.grupoNome}>
                      <div className="flex items-center justify-between border-b border-sand-2 bg-paper px-4 py-2 sm:px-5">
                        <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">{grupo.grupoNome}</span>
                        <span className="text-xs text-muted">{grupo.partidas.length} jogo(s)</span>
                      </div>
                      {grupo.partidas.map((p) => renderPartidaCard(p))}
                    </section>
                  ))}
              </div>
            ) : fasePartidas === "FINAL" ? (
              <div>
                {partidasAgrupadasDecisivas
                  .map((grupo) => ({ ...grupo, partidas: grupo.partidas.filter(visivel) }))
                  .filter((grupo) => grupo.partidas.length > 0)
                  .map((grupo) => (
                    <section key={grupo.titulo}>
                      <div className="flex items-center justify-between border-b border-sand-2 bg-paper px-4 py-2 sm:px-5">
                        <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">{grupo.titulo}</span>
                        <span className="text-xs text-muted">{grupo.partidas.length} jogo(s)</span>
                      </div>
                      {grupo.partidas.map((p) => renderPartidaCard(p))}
                    </section>
                  ))}
              </div>
            ) : (
              <div>{partidasFiltradas.filter(visivel).map((p) => renderPartidaCard(p))}</div>
            )}
          </Card>
        </section>
      </div>
      )}

      {editPartidaId &&
        (() => {
          const partida = partidas.find((p) => p.id === editPartidaId);
          if (!partida) return null;
          const regras = obterRegrasPartidaEfetivas({
            regrasBase: config?.regrasPartida ?? null,
            regrasPorFase: config?.regrasPartidaPorFase ?? null,
            fase: editPartidaFase ?? null,
          });
          const regrasBT = isRegrasBeachTennisSets(regras) ? regras : null;
          const regrasVolei = isRegrasVoleiSets(regras) ? regras : null;
          const melhorDe = regrasVolei?.melhorDe ?? regrasBT?.melhorDe ?? 1;
          const superTie = regrasBT?.superTiebreakDecisivo?.habilitado ?? false;
          const tbHabilitado = regrasBT?.tiebreak?.habilitado ?? true;
          const tbEm = regrasBT?.tiebreak?.em ?? (regrasBT?.gamesPorSet ?? 6);
          const s1aN = Number(formPlacar.s1a);
          const s1bN = Number(formPlacar.s1b);
          const s2aN = Number(formPlacar.s2a);
          const s2bN = Number(formPlacar.s2b);
          const isTbScore = (a: number, b: number) =>
            Number.isFinite(a) && Number.isFinite(b) && ((a === tbEm && b === tbEm) || (Math.max(a, b) === tbEm + 1 && Math.min(a, b) === tbEm));

          const showTb1 = Boolean(regrasBT) && tbHabilitado && (Boolean(formPlacar.tb1a.trim() || formPlacar.tb1b.trim()) || isTbScore(s1aN, s1bN));
          const showTb2 = Boolean(regrasBT) && tbHabilitado && (Boolean(formPlacar.tb2a.trim() || formPlacar.tb2b.trim()) || isTbScore(s2aN, s2bN));
          const camposSets: Array<{
            aKey: keyof typeof formPlacar;
            bKey: keyof typeof formPlacar;
            tbAKey?: keyof typeof formPlacar;
            tbBKey?: keyof typeof formPlacar;
          }> = [
            { aKey: "s1a", bKey: "s1b", tbAKey: "tb1a", tbBKey: "tb1b" },
            { aKey: "s2a", bKey: "s2b", tbAKey: "tb2a", tbBKey: "tb2b" },
            { aKey: "s3a", bKey: "s3b" },
            { aKey: "s4a", bKey: "s4b" },
            { aKey: "s5a", bKey: "s5b" },
          ];

          const regraResumo = [
            melhorDe > 1 ? `melhor de ${melhorDe} sets` : "set único",
            (regrasBT as any)?.somaGames ? `soma de ${(regrasBT as any).somaGames} games` : regrasBT?.gamesPorSet ? `${regrasBT.gamesPorSet} games` : null,
            regrasBT && tbHabilitado ? `tie-break em ${tbEm}–${tbEm}` : null,
            superTie ? "super tie decisivo" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const localPartida = [
            partida.arenaNome,
            rotuloQuadra(partida.quadra),
            partida.dataHorario ? formatDataHora(partida.dataHorario) : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const inputPlacarCls =
            "h-14 w-full rounded-xl border-[1.5px] border-[#d9d5cc] bg-white text-center font-display text-3xl font-bold tabular-nums text-ink outline-none focus:border-ink focus:ring-2 focus:ring-signal/15 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
          const inputTbCls =
            "h-11 w-full rounded-[10px] border-[1.5px] border-[#d9d5cc] bg-white text-center font-display text-xl font-bold tabular-nums text-ink outline-none focus:border-ink [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

          return (
            <div className="fixed inset-0 z-50 flex justify-end bg-[rgba(22,24,29,0.5)]" onMouseDown={() => setEditPartidaId(null)}>
              <aside
                role="dialog"
                aria-modal="true"
                aria-label="Lançar placar"
                className="flex h-full w-full max-w-[560px] flex-col bg-white shadow-[-12px_0_40px_rgba(0,0,0,0.18)]"
                onMouseDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditPartidaId(null);
                }}
              >
                <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-5 sm:px-6">
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-signal-strong">Lançar placar</div>
                    <div className="mt-1 font-display text-[26px] font-bold leading-tight text-ink">
                      {partida.grupoNome ?? labelFasePartida(partida.fase)}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                      {getStatusBadge(partida.status, partida.dataHorario)}
                      <span>{localPartida || "Local e horário a definir"}</span>
                    </div>
                  </div>
                  <Button aria-label="Fechar" className="w-10 shrink-0 px-0" onClick={() => setEditPartidaId(null)}>
                    <X />
                  </Button>
                </header>

                <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                  <div className="grid grid-cols-[76px_minmax(0,1fr)_minmax(0,1fr)] items-end gap-3">
                    <span />
                    <div className="text-center text-sm font-extrabold leading-tight text-ink">
                      <NomeEquipeComSobrenome atletas={partida.equipeAAtletas} nomeEquipeFallback={partida.equipeANome || partida.equipeAId.slice(0, 8)} />
                    </div>
                    <div className="text-center text-sm font-extrabold leading-tight text-ink">
                      <NomeEquipeComSobrenome atletas={partida.equipeBAtletas} nomeEquipeFallback={partida.equipeBNome || partida.equipeBId.slice(0, 8)} />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {camposSets.slice(0, melhorDe).map((campo, index) => {
                      const mostrarTb = index === 0 ? showTb1 : index === 1 ? showTb2 : false;
                      const tbAKey = campo.tbAKey;
                      const tbBKey = campo.tbBKey;
                      const label =
                        regrasVolei && index === melhorDe - 1 && regrasVolei.tieBreakDecisivo?.habilitado
                          ? `Set ${index + 1} (tie-break)`
                          : regrasBT && index === 2 && superTie
                            ? "Super tie"
                            : `Set ${index + 1}`;

                      return (
                        <div key={campo.aKey} className="space-y-2">
                          <div className="grid grid-cols-[76px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
                            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">{label}</span>
                            <input
                              value={formPlacar[campo.aKey]}
                              onChange={(e) => setFormPlacar((p) => ({ ...p, [campo.aKey]: e.target.value }))}
                              type="number"
                              inputMode="numeric"
                              aria-label={`${label} — dupla A`}
                              autoFocus={index === 0}
                              className={inputPlacarCls}
                            />
                            <input
                              value={formPlacar[campo.bKey]}
                              onChange={(e) => setFormPlacar((p) => ({ ...p, [campo.bKey]: e.target.value }))}
                              type="number"
                              inputMode="numeric"
                              aria-label={`${label} — dupla B`}
                              className={inputPlacarCls}
                            />
                          </div>
                          {mostrarTb && tbAKey && tbBKey ? (
                            <div className="grid grid-cols-[76px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
                              <span className="text-xs font-semibold text-muted">Tie-break</span>
                              <input
                                value={formPlacar[tbAKey]}
                                onChange={(e) => setFormPlacar((p) => ({ ...p, [tbAKey]: e.target.value }))}
                                type="number"
                                inputMode="numeric"
                                aria-label={`Tie-break ${label} — dupla A`}
                                className={inputTbCls}
                              />
                              <input
                                value={formPlacar[tbBKey]}
                                onChange={(e) => setFormPlacar((p) => ({ ...p, [tbBKey]: e.target.value }))}
                                type="number"
                                inputMode="numeric"
                                aria-label={`Tie-break ${label} — dupla B`}
                                className={inputTbCls}
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {regraResumo && (
                    <div className="rounded-[10px] bg-sand px-3 py-2.5 text-xs text-ink-2">
                      Regra desta fase: <span className="font-semibold text-ink">{regraResumo}</span>
                    </div>
                  )}

                  <details className="group rounded-[10px] border border-line">
                    <summary className="cursor-pointer list-none px-3 py-2.5 text-[13px] font-bold text-ink-2 hover:text-ink">
                      Foto e transmissão <span className="font-medium text-muted">(opcional)</span>
                    </summary>
                    <div className="grid grid-cols-1 gap-3 border-t border-line px-3 py-3">
                      <label className="space-y-1">
                        <span className="text-xs font-semibold text-muted">Link da foto</span>
                        <input
                          type="text"
                          value={fotoUrl}
                          onChange={(e) => setFotoUrl(e.target.value)}
                          placeholder="https://..."
                          className="h-10 w-full rounded-[10px] border border-[#d9d5cc] px-3 text-sm outline-none focus:border-[#b5b2aa]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-semibold text-muted">Link da transmissão</span>
                        <input
                          type="text"
                          value={transmissaoUrl}
                          onChange={(e) => setTransmissaoUrl(e.target.value)}
                          placeholder="https://..."
                          className="h-10 w-full rounded-[10px] border border-[#d9d5cc] px-3 text-sm outline-none focus:border-[#b5b2aa]"
                        />
                      </label>
                    </div>
                  </details>
                </div>

                <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-paper px-5 py-4 sm:px-6">
                  {fasePartidas === "GRUPOS" && (
                    <Button
                      variant={partida.status === "CANCELADA" ? "secondary" : "ghost"}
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
                    >
                      {partida.status === "CANCELADA" ? "Reativar jogo" : "Anular jogo"}
                    </Button>
                  )}
                  {(partida.status === "FINALIZADA" || partida.status === "WO") && (
                    <Button
                      variant="danger"
                      className="mr-auto"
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
                          if (fasePartidas === "GRUPOS") {
                            await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/recalcular-classificacao`, { method: "POST" }).catch(() => null);
                            const resClass = await fetch(`/api/v1/torneios/${slug}/categorias/${categoriaId}/classificacao`, { cache: "no-store" });
                            if (resClass.ok) setClassificacao((await resClass.json()) as GrupoClassificacao[]);
                          }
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
                    >
                      Cancelar placar
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => setEditPartidaId(null)}>
                    Fechar
                  </Button>
                  <Button variant="primary" onClick={() => salvarPlacar(partida)} disabled={salvandoPartida} icon={<Save />}>
                    {salvandoPartida ? "Salvando…" : "Salvar placar"}
                  </Button>
                </footer>
              </aside>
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

      {editConfrontoId &&
        (() => {
          const partida = partidas.find((p) => p.id === editConfrontoId);
          if (!partida) return null;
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
                        Disponível para manutenção da chave antes de qualquer jogo da fase começar.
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

                  {partida.fase !== "GRUPOS" && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="text-sm text-slate-700">
                        Modo manutenção: permite reorganizar confrontos da fase mesmo com repetição temporária de duplas, desde que nenhum jogo da fase tenha começado.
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
                  )}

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
                          const res = await fetch(
                            `/api/v1/torneios/${slug}/categorias/${categoriaId}/partidas/${partida.id}/alterar-confronto`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                equipeAId: confrontoEquipeAId,
                                equipeBId: confrontoEquipeBId,
                                force: partida.fase !== "GRUPOS" && modoManutencaoConfronto,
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
