import { db } from "@/db";
import { categoriaConfiguracoes, categorias, esportes, torneios } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  DEFAULT_REGRAS_PARTIDA_BT,
  DEFAULT_REGRAS_PARTIDA_VOLEI,
  type FasePartida,
  type RegrasPartidaConfig,
  type RegrasPartidaPorFase,
} from "@/lib/regras-partida";

/** AMERICANO: inscricao individual, parceiro rotativo a cada jogo e ranking individual (Smart Torneio). */
export type CategoriaFormato = "GRUPOS" | "MATA_MATA" | "LIGA" | "AMERICANO";
export type CategoriaTipoParticipacao = "DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES";

export function tipoParticipacaoEhIndividual(tipo: CategoriaTipoParticipacao | undefined | null): boolean {
  return tipo === "SIMPLES" || tipo === "DUPLAS_SORTEADAS";
}

export function tipoParticipacaoEhDupla(tipo: CategoriaTipoParticipacao | undefined | null): boolean {
  return tipo === "DUPLAS" || tipo === "DUPLAS_SORTEADAS";
}

export type MataMataEstrutura =
  | "PADRAO"
  | "SUPER_CAMPEONATO_6"
  | "GRUPOS_6_MELHORES_PRIMEIROS_BYE"
  | "GRUPOS_8_CRUZAMENTO_PADRAO"
  | "GRUPOS_10_CRUZAMENTO_PADRAO";

export type CategoriaConfigV1 = {
  versao: 1;
  formato: CategoriaFormato;
  tipoParticipacao?: CategoriaTipoParticipacao;
  grupos?: {
    modo: "AUTO" | "MANUAL";
    tamanhoAlvo: number;
    quantidade?: number;
  };
  classificacao?: {
    porGrupo: number;
    melhoresTerceiros?: number;
  };
  fase2?: {
    habilitada: boolean;
    temFinal: boolean;
    disputaTerceiroLugar?: boolean;
  };
  mataMata?: {
    estrutura: MataMataEstrutura;
    quantidadeClassificados?: number;
    habilitarReseed?: boolean;
  };
  regrasPartida?: RegrasPartidaConfig;
  regrasPartidaPorFase?: RegrasPartidaPorFase;
  desempate?: ("PONTOS" | "CONFRONTO_DIRETO" | "SALDO_GAMES" | "GAMES_PRO" | "VITORIAS" | "SORTEIO")[];
  /** formato AMERICANO: quantos jogos cada atleta faz antes da final */
  /**
   * rodizioCompleto: cada atleta joga uma vez com cada parceiro (tabela fixa, so com 4n ou 4n+1 atletas).
   * semifinal: antes da final, semis com os 8 primeiros (1º+8º x 4º+5º e 2º+7º x 3º+6º).
   */
  americano?: { jogosPorAtleta: number; final: boolean; rodizioCompleto?: boolean; semifinal?: boolean };
  /**
   * Ordem escolhida pelo admin nos empates tecnicos ao gerar o mata-mata (chave do grupo empatado -> ids em ordem).
   * Fica gravada para as fases seguintes (quartas, semis) sairem com as mesmas sementes.
   */
  desempateManualMataMata?: Record<string, string[]>;
};

function normalizarDesempateManual(value: unknown): Record<string, string[]> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(v) && v.length > 0 && v.every((id) => typeof id === "string")) out[k] = v as string[];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export const defaultCategoriaConfigV1: CategoriaConfigV1 = {
  versao: 1,
  formato: "GRUPOS",
  tipoParticipacao: "DUPLAS",
  grupos: { modo: "AUTO", tamanhoAlvo: 4 },
  classificacao: { porGrupo: 2 },
  fase2: { habilitada: true, temFinal: true, disputaTerceiroLugar: false },
  mataMata: { estrutura: "SUPER_CAMPEONATO_6" },
  regrasPartida: { ...DEFAULT_REGRAS_PARTIDA_BT },
  desempate: ["VITORIAS", "SALDO_GAMES", "CONFRONTO_DIRETO", "GAMES_PRO", "SORTEIO"],
};

function isEsporteVolei(esporte?: { slug?: string | null; nome?: string | null } | null) {
  const normalizado = `${esporte?.slug ?? ""} ${esporte?.nome ?? ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return normalizado.includes("volei") || normalizado.includes("volleyball");
}

function criarConfigPadrao(esporte?: { slug?: string | null; nome?: string | null } | null): CategoriaConfigV1 {
  return {
    ...defaultCategoriaConfigV1,
    grupos: defaultCategoriaConfigV1.grupos ? { ...defaultCategoriaConfigV1.grupos } : undefined,
    classificacao: defaultCategoriaConfigV1.classificacao ? { ...defaultCategoriaConfigV1.classificacao } : undefined,
    fase2: defaultCategoriaConfigV1.fase2 ? { ...defaultCategoriaConfigV1.fase2 } : undefined,
    mataMata: defaultCategoriaConfigV1.mataMata ? { ...defaultCategoriaConfigV1.mataMata } : undefined,
    regrasPartida: isEsporteVolei(esporte) ? { ...DEFAULT_REGRAS_PARTIDA_VOLEI } : { ...DEFAULT_REGRAS_PARTIDA_BT },
    desempate: [...(defaultCategoriaConfigV1.desempate ?? [])],
  };
}

function normalizeConfig(input: any): CategoriaConfigV1 {
  const versao = 1;
  const formato: CategoriaFormato =
    input?.formato === "MATA_MATA" || input?.formato === "LIGA" || input?.formato === "AMERICANO" ? input.formato : "GRUPOS";
  const tipoParticipacao: CategoriaTipoParticipacao =
    input?.tipoParticipacao === "SIMPLES"
      ? "SIMPLES"
      : input?.tipoParticipacao === "DUPLAS_SORTEADAS"
        ? "DUPLAS_SORTEADAS"
        : "DUPLAS";

  const tamanhoAlvo =
    typeof input?.grupos?.tamanhoAlvo === "number" && Number.isFinite(input.grupos.tamanhoAlvo) && input.grupos.tamanhoAlvo > 1
      ? Math.floor(input.grupos.tamanhoAlvo)
      : 4;
  const modo = input?.grupos?.modo === "MANUAL" ? "MANUAL" : "AUTO";
  const quantidade = typeof input?.grupos?.quantidade === "number" && input.grupos.quantidade > 0 ? input.grupos.quantidade : undefined;

  const porGrupo =
    typeof input?.classificacao?.porGrupo === "number" && input.classificacao.porGrupo > 0
      ? Math.floor(input.classificacao.porGrupo)
      : 2;

  const melhoresTerceiros =
    typeof input?.classificacao?.melhoresTerceiros === "number" && input.classificacao.melhoresTerceiros > 0
      ? Math.floor(input.classificacao.melhoresTerceiros)
      : undefined;

  const fase2Habilitada = input?.fase2?.habilitada === false ? false : true;
  const temFinal = input?.fase2?.temFinal === false ? false : true;
  const disputaTerceiroLugar = input?.fase2?.disputaTerceiroLugar === true;

  // Normaliza configurações de mata-mata
  const estrutura: MataMataEstrutura =
    input?.mataMata?.estrutura === "PADRAO"
      ? "PADRAO"
      : input?.mataMata?.estrutura === "GRUPOS_6_MELHORES_PRIMEIROS_BYE"
        ? "GRUPOS_6_MELHORES_PRIMEIROS_BYE"
        : input?.mataMata?.estrutura === "GRUPOS_8_CRUZAMENTO_PADRAO"
          ? "GRUPOS_8_CRUZAMENTO_PADRAO"
        : "SUPER_CAMPEONATO_6";
  const quantidadeClassificados =
    typeof input?.mataMata?.quantidadeClassificados === "number" && input.mataMata.quantidadeClassificados > 0
      ? Math.floor(input.mataMata.quantidadeClassificados)
      : undefined;
  const habilitarReseed =
    input?.mataMata?.habilitarReseed === true
      ? true
      : input?.mataMata?.habilitarReseed === false
        ? false
        : undefined;

  function normalizarRegrasEntrada(value: unknown): RegrasPartidaConfig | null {
    if (typeof value !== "object" || value === null) return null;
    const regrasInput = value as Record<string, unknown>;
    if (regrasInput["tipo"] === "VOLEI_SETS") {
      const melhorDeRaw = regrasInput["melhorDe"] as number;
      const melhorDe: 1 | 3 | 5 = melhorDeRaw === 5 ? 5 : melhorDeRaw === 1 ? 1 : 3;
      const pontosPorSet: 21 | 25 = (regrasInput["pontosPorSet"] as number) === 21 ? 21 : 25;
      const tieBreakDecisivoRaw = regrasInput["tieBreakDecisivo"] as Record<string, unknown> | undefined;
      // set unico nao tem tie-break decisivo
      const tieBreakHabilitado = melhorDe !== 1 && tieBreakDecisivoRaw?.["habilitado"] !== false;
      const tieBreakAte: 15 = 15;
      const tieBreakDiff: 2 = 2;
      const diffMin: 2 = 2;
      return {
        tipo: "VOLEI_SETS",
        melhorDe,
        pontosPorSet,
        tieBreakDecisivo: {
          habilitado: tieBreakHabilitado,
          ate: tieBreakAte,
          diffMin: tieBreakDiff,
        },
        diffMin,
      };
    }

    const melhorDe: 1 | 3 = (regrasInput["melhorDe"] as number) === 3 ? 3 : 1;
    const gamesRaw = regrasInput["gamesPorSet"] as number | undefined;
    const gamesPorSet: 4 | 5 | 6 = gamesRaw === 4 ? 4 : gamesRaw === 5 ? 5 : 6;
    const tiebreakRaw = regrasInput["tiebreak"] as Record<string, unknown> | undefined;
    const tbHabilitado = tiebreakRaw?.["habilitado"] === false ? false : true;
    const tbEm = typeof tiebreakRaw?.["em"] === "number" ? (tiebreakRaw.em as number) : gamesPorSet;
    const tbAte = typeof tiebreakRaw?.["ate"] === "number" ? (tiebreakRaw.ate as number) : gamesPorSet + 1;
    const tbDiff = typeof tiebreakRaw?.["diffMin"] === "number" ? (tiebreakRaw.diffMin as number) : 2;
    const superTieRaw = regrasInput["superTiebreakDecisivo"] as Record<string, unknown> | undefined;
    const stHabilitado = superTieRaw?.["habilitado"] === true;
    const stAte = typeof superTieRaw?.["ate"] === "number" ? (superTieRaw.ate as number) : 10;
    const stDiff = typeof superTieRaw?.["diffMin"] === "number" ? (superTieRaw.diffMin as number) : 2;
    const incluirSuperTieEmGames = regrasInput["incluirSuperTieEmGames"] === true;
    const somaRaw = Math.trunc(Number(regrasInput["somaGames"]));
    const somaGames = melhorDe === 1 && somaRaw > 0 && somaRaw <= 15 ? somaRaw : undefined;

    return {
      tipo: "BT_SETS",
      melhorDe,
      gamesPorSet,
      tiebreak: { habilitado: tbHabilitado, em: tbEm, ate: tbAte, diffMin: tbDiff },
      superTiebreakDecisivo: { habilitado: melhorDe === 3 ? stHabilitado : false, ate: stAte, diffMin: stDiff },
      incluirSuperTieEmGames,
      ...(somaGames ? { somaGames, tiebreak: { habilitado: false, em: gamesPorSet, ate: 0, diffMin: 2 } } : {}),
    };
  }

  const regrasPorFaseInput = input?.regrasPartidaPorFase && typeof input?.regrasPartidaPorFase === "object" ? input.regrasPartidaPorFase : null;
  const regrasPartidaPorFase: RegrasPartidaPorFase = {};
  if (regrasPorFaseInput) {
    const chaves = Object.keys(regrasPorFaseInput as any) as (keyof RegrasPartidaPorFase)[];
    for (const chave of chaves) {
      const valor = (regrasPorFaseInput as any)[chave];
      if (!valor) continue;
      const faseKey = String(chave).toUpperCase() as FasePartida;
      switch (faseKey) {
        case "GRUPOS":
        case "OITAVAS":
        case "QUARTAS":
        case "SEMI":
        case "FINAL":
        case "TERCEIRO_LUGAR":
        case "LIGA":
        case "MATA_MATA": {
          const norm = normalizarRegrasEntrada(valor);
          if (norm) regrasPartidaPorFase[faseKey] = norm;
          break;
        }
        default:
          break;
      }
    }
  }

  const regrasInput = input?.regrasPartida;
  const regrasPartida: RegrasPartidaConfig = normalizarRegrasEntrada(regrasInput) ??
    (isEsporteVolei({
      slug:
        (input as any)?.esporte?.slug ?? (input as any)?.esporteSlug ?? null,
      nome:
        (input as any)?.esporte?.nome ?? (input as any)?.esporteNome ?? null,
    })
      ? { ...DEFAULT_REGRAS_PARTIDA_VOLEI }
      : { ...DEFAULT_REGRAS_PARTIDA_BT });

  const desempateBase = Array.isArray(input?.desempate) ? input.desempate : defaultCategoriaConfigV1.desempate;
  const desempate = (desempateBase as any[]).filter(Boolean);

  return {
    versao,
    formato,
    tipoParticipacao,
    grupos: formato === "MATA_MATA" ? undefined : { modo, tamanhoAlvo, quantidade: modo === "MANUAL" ? quantidade : undefined },
    classificacao: formato === "GRUPOS" ? { porGrupo, melhoresTerceiros } : undefined,
    fase2: formato === "GRUPOS" ? { habilitada: fase2Habilitada, temFinal, disputaTerceiroLugar } : undefined,
    mataMata: { estrutura, quantidadeClassificados, habilitarReseed },
    regrasPartida,
    regrasPartidaPorFase:
      Object.keys(regrasPartidaPorFase).length > 0 ? regrasPartidaPorFase : undefined,
    desempate,
    desempateManualMataMata: normalizarDesempateManual(input?.desempateManualMataMata),
    americano:
      formato === "AMERICANO"
        ? {
            jogosPorAtleta: Math.trunc(Number(input?.americano?.jogosPorAtleta)) > 0 ? Math.min(30, Math.trunc(Number(input.americano.jogosPorAtleta))) : 6,
            final: input?.americano?.final !== false,
            rodizioCompleto: input?.americano?.rodizioCompleto === true,
            semifinal: input?.americano?.final !== false && input?.americano?.semifinal === true,
          }
        : undefined,
  };
}

export class CategoriaConfigService {
  async obterOuDefault(categoriaId: string) {
    const resultado = await db
      .select({ id: categoriaConfiguracoes.id, versao: categoriaConfiguracoes.versao, config: categoriaConfiguracoes.config })
      .from(categoriaConfiguracoes)
      .where(eq(categoriaConfiguracoes.categoriaId, categoriaId))
      .limit(1);

    const row = resultado[0];
    if (!row) {
      const categoriaMeta = await db
        .select({
          esporteSlug: esportes.slug,
          esporteNome: esportes.nome,
        })
        .from(categorias)
        .innerJoin(torneios, eq(categorias.torneioId, torneios.id))
        .leftJoin(esportes, eq(torneios.esporteId, esportes.id))
        .where(eq(categorias.id, categoriaId))
        .limit(1);
      return criarConfigPadrao({
        slug: categoriaMeta[0]?.esporteSlug ?? null,
        nome: categoriaMeta[0]?.esporteNome ?? null,
      });
    }
    return normalizeConfig({ ...row.config, versao: row.versao });
  }

  async salvar(categoriaId: string, config: CategoriaConfigV1) {
    const normalized = normalizeConfig(config);
    const existente = await db
      .select({ id: categoriaConfiguracoes.id, config: categoriaConfiguracoes.config })
      .from(categoriaConfiguracoes)
      .where(eq(categoriaConfiguracoes.categoriaId, categoriaId))
      .limit(1);

    if (existente[0]) {
      // a tela de configuracao nao conhece o desempate do mata-mata: preserva o que ja estava gravado
      if (!normalized.desempateManualMataMata) {
        const anterior = normalizarDesempateManual((existente[0].config as any)?.desempateManualMataMata);
        if (anterior) normalized.desempateManualMataMata = anterior;
      }
      const [updated] = await db
        .update(categoriaConfiguracoes)
        .set({ versao: normalized.versao, config: normalized as any, atualizadoEm: new Date() })
        .where(eq(categoriaConfiguracoes.categoriaId, categoriaId))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(categoriaConfiguracoes)
      .values({ categoriaId, versao: normalized.versao, config: normalized as any })
      .returning();
    return created;
  }
}

export async function gravarDesempateManualMataMata(categoriaId: string, desempate: Record<string, string[]>) {
  const atual = await categoriaConfigService.obterOuDefault(categoriaId);
  const normalizado = normalizarDesempateManual(desempate);
  await categoriaConfigService.salvar(categoriaId, { ...atual, desempateManualMataMata: normalizado });
}

export const categoriaConfigService = new CategoriaConfigService();
