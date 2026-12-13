import { db } from "@/db";
import { categorias, equipeIntegrantes, equipes, inscricoes, partidas, placarSubmissoes, torneios } from "@/db/schema";
import { and, eq, inArray, not, or } from "drizzle-orm";
import { montarConfrontosProximaFase, sortearChaveDireta } from "@/services/mata-mata-direto";
import { categoriaConfigService, gravarDesempateManualMataMata } from "@/services/categoria-config.service";
import { classificacaoCategoriaService } from "@/services/classificacao-categoria.service";
import { escolherSemRepeticao, ordemSementesChave, primeiraRodadaChave, quartasGrupos6Bye, quartasSeis } from "@/lib/cruzamento-sem-repeticao";
import { deveInvalidarCardPartida, excluirCardPartidaDoGcs } from "@/services/partida-card-cache.service";

type Fase = "OITAVAS" | "QUARTAS" | "SEMI" | "FINAL" | "TERCEIRO_LUGAR";
type FaseProgressiva = Exclude<Fase, "TERCEIRO_LUGAR">;
type QualifiedSeed = {
  equipeId: string;
  grupoId: string;
  grupoNome?: string;
  equipeNome?: string;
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

class ManualTieBreakRequiredError extends Error {
  code = "TIE_BREAK_REQUIRED" as const;
  tieGroups: ManualTieBreakGroup[];

  constructor(tieGroups: ManualTieBreakGroup[]) {
    super("Existe empate tecnico entre campanhas de grupos. Defina a ordem manual para gerar o mata-mata.");
    this.tieGroups = tieGroups;
  }
}

/** 3 grupos x 2 classificados (sem melhores terceiros): os 2 melhores 1os passam direto para a semi. */
function ehEstruturaGrupos6Bye(
  config: { mataMata?: { estrutura?: string }; classificacao?: { porGrupo?: number; melhoresTerceiros?: number } },
  qtdGrupos: number,
  total: number,
) {
  if (total !== 6) return false;
  if (config.mataMata?.estrutura === "GRUPOS_6_MELHORES_PRIMEIROS_BYE") return true;
  return qtdGrupos === 3 && (config.classificacao?.porGrupo ?? 2) === 2 && (config.classificacao?.melhoresTerceiros ?? 0) === 0;
}

function isPowerOfTwo(n: number) {
  return n > 0 && (n & (n - 1)) === 0;
}

function getNextPowerOfTwo(n: number): number {
  if (isPowerOfTwo(n)) return n;
  let power = 1;
  while (power < n) {
    power *= 2;
  }
  return power;
}

/** Pares de uma lista ja ordenada por ranking, na ordem da chave (1x8, 4x5, 2x7, 3x6): jogos vizinhos formam o proximo confronto. */
function parearPorRanking<T>(ordenados: T[]): { a: T; b: T }[] {
  const n = ordenados.length;
  if (n < 2 || (n & (n - 1)) !== 0) {
    const pares: { a: T; b: T }[] = [];
    for (let i = 0; i < n / 2; i++) pares.push({ a: ordenados[i], b: ordenados[n - 1 - i] });
    return pares;
  }
  const ordem = ordemSementesChave(n);
  const pares: { a: T; b: T }[] = [];
  for (let i = 0; i < ordem.length; i += 2) pares.push({ a: ordenados[ordem[i] - 1], b: ordenados[ordem[i + 1] - 1] });
  return pares;
}

function faseParaQuantidade(n: number): FaseProgressiva {
  if (n === 2) return "FINAL";
  if (n === 6) return "QUARTAS";
  if (n === 4) return "SEMI";
  if (n === 8) return "QUARTAS";
  return "OITAVAS";
}

const ordemFases: FaseProgressiva[] = ["OITAVAS", "QUARTAS", "SEMI", "FINAL"];

function proximaFase(fase: Fase): FaseProgressiva | null {
  if (fase === "TERCEIRO_LUGAR") return null;
  const idx = ordemFases.indexOf(fase);
  if (idx < 0) return null;
  return ordemFases[idx + 1] ?? null;
}

function partidaIniciada(p: { status?: any; vencedorId?: any; placarA?: any; placarB?: any; detalhesPlacar?: any }) {
  if (p.status && p.status !== "AGENDADA") return true;
  if (p.vencedorId) return true;
  if ((p.placarA ?? 0) !== 0 || (p.placarB ?? 0) !== 0) return true;
  if (Array.isArray(p.detalhesPlacar) && p.detalhesPlacar.length > 0) return true;
  return false;
}

/** Ordem da chave: a posicao do jogo quando existe; nos jogos antigos, a ordem de criacao. */
function ordemNaChave(a: { posicaoChave: number | null; criadoEm: Date; id: string }, b: typeof a) {
  return (a.posicaoChave ?? Infinity) - (b.posicaoChave ?? Infinity) || a.criadoEm.getTime() - b.criadoEm.getTime() || a.id.localeCompare(b.id);
}

/** Jogos de cada fase numa chave completa (sem byes). */
const JOGOS_POR_FASE: Partial<Record<Fase, number>> = { OITAVAS: 8, QUARTAS: 4, SEMI: 2, FINAL: 1 };

const jogoEncerrado = (p: { status: string | null; vencedorId: string | null }) =>
  (p.status === "FINALIZADA" || p.status === "WO") && Boolean(p.vencedorId);

type JogoDaFase = {
  id: string;
  status: string;
  equipeAId: string;
  equipeBId: string;
  vencedorId: string | null;
  placarA: number | null;
  placarB: number | null;
  detalhesPlacar: unknown;
  fotoUrl: string | null;
  arenaId: string | null;
  quadra: string | null;
  dataHorario: Date | null;
  criadoEm: Date;
  posicaoChave: number | null;
};

export class MataMataService {
  private calcularMetricasNormalizadas(e: QualifiedSeed) {
    const jogosJogados = Number(e.jogosJogados ?? 0);
    if (jogosJogados <= 0) {
      return { jogosJogados: 0, apPercent: 0, vitoriasPercent: 0, saldoGamesPorJogo: 0, gamesProPorJogo: 0 };
    }
    return {
      jogosJogados,
      apPercent: (Number(e.pontos ?? 0) / (jogosJogados * 3)) * 100,
      vitoriasPercent: (Number(e.vitorias ?? 0) / jogosJogados) * 100,
      saldoGamesPorJogo: Number(e.saldoGames ?? 0) / jogosJogados,
      gamesProPorJogo: Number(e.gamesPro ?? 0) / jogosJogados,
    };
  }

  private mesmaCampanha(a: QualifiedSeed, b: QualifiedSeed, superCampeonato: boolean, normalizarPorAproveitamento = false) {
    if (normalizarPorAproveitamento) {
      const na = this.calcularMetricasNormalizadas(a);
      const nb = this.calcularMetricasNormalizadas(b);
      const mesmaQtdJogos = na.jogosJogados === nb.jogosJogados;
      const cmpAp = Math.abs(na.apPercent - nb.apPercent) < 0.0001;
      const cmpVp = Math.abs(na.vitoriasPercent - nb.vitoriasPercent) < 0.0001;
      const cmpSg = Math.abs(na.saldoGamesPorJogo - nb.saldoGamesPorJogo) < 0.0001;
      const cmpGp = Math.abs(na.gamesProPorJogo - nb.gamesProPorJogo) < 0.0001;
      const cmpSets = a.setsPro === b.setsPro;
      if (superCampeonato) {
        if (mesmaQtdJogos) {
          return (
            a.pontos === b.pontos &&
            a.vitorias === b.vitorias &&
            a.setsPro === b.setsPro &&
            a.saldoGames === b.saldoGames
          );
        }
        return cmpAp && cmpVp && cmpSets && cmpSg;
      }
      if (mesmaQtdJogos) {
        return a.vitorias === b.vitorias && a.saldoGames === b.saldoGames && a.gamesPro === b.gamesPro;
      }
      return cmpVp && cmpSg && cmpGp;
    }

    if (superCampeonato) {
      return (
        a.pontos === b.pontos &&
        a.vitorias === b.vitorias &&
        a.setsPro === b.setsPro &&
        a.saldoGames === b.saldoGames
      );
    }

    return a.vitorias === b.vitorias && a.saldoGames === b.saldoGames && a.gamesPro === b.gamesPro;
  }

  private labelRankGrupo(rankGrupo: number) {
    if (rankGrupo === 1) return "1ºs colocados";
    if (rankGrupo === 2) return "2ºs colocados";
    if (rankGrupo === 3) return "3ºs colocados";
    if (rankGrupo === 999) return "melhores terceiros";
    return `${rankGrupo}ºs colocados`;
  }

  private normalizarKeyDesempateManual(label: string, ids: string[]) {
    return `${label}::${[...ids].sort((a, b) => a.localeCompare(b)).join("|")}`;
  }

  private ordenarCandidatosComDesempateManual(params: {
    items: QualifiedSeed[];
    label: string;
    superCampeonato: boolean;
    manualTieBreaks?: Record<string, string[]>;
    normalizarPorAproveitamento?: boolean;
  }) {
    const normalizar = params.normalizarPorAproveitamento ?? false;
    const itemsComMetricas = params.items.map((item) => {
      if (normalizar) {
        const m = this.calcularMetricasNormalizadas(item);
        return {
          ...item,
          jogosJogados: m.jogosJogados,
          apPercent: m.apPercent,
          vitoriasPercent: m.vitoriasPercent,
          saldoGamesPorJogo: m.saldoGamesPorJogo,
          gamesProPorJogo: m.gamesProPorJogo,
        } satisfies QualifiedSeed;
      }
      return item;
    });
    const sorted = [...itemsComMetricas].sort((a, b) => {
      const cmp = this.compararQualificadosPorCampanha(a, b, params.superCampeonato, normalizar);
      if (cmp !== 0) return cmp;
      return a.equipeId.localeCompare(b.equipeId);
    });
    const unresolved: ManualTieBreakGroup[] = [];
    const ordered: QualifiedSeed[] = [];

    let index = 0;
    while (index < sorted.length) {
      let nextIndex = index + 1;
      while (
        nextIndex < sorted.length &&
        this.mesmaCampanha(sorted[index], sorted[nextIndex], params.superCampeonato, normalizar)
      ) {
        nextIndex += 1;
      }

      const bloco = sorted.slice(index, nextIndex);
      if (bloco.length === 1) {
        ordered.push(bloco[0]);
        index = nextIndex;
        continue;
      }

      const key = this.normalizarKeyDesempateManual(params.label, bloco.map((item) => item.equipeId));
      const manualOrder = params.manualTieBreaks?.[key];
      const idsEsperados = new Set(bloco.map((item) => item.equipeId));
      const manualValido =
        Array.isArray(manualOrder) &&
        manualOrder.length === bloco.length &&
        manualOrder.every((id) => idsEsperados.has(id)) &&
        new Set(manualOrder).size === bloco.length;

      if (!manualValido) {
        unresolved.push({
          key,
          label: params.label,
          rankGrupo: bloco[0]?.rankGrupo ?? 0,
          items: bloco.map((item) => ({
            equipeId: item.equipeId,
            equipeNome: item.equipeNome || item.equipeId,
            grupoId: item.grupoId,
            grupoNome: item.grupoNome || item.grupoId,
            rankGrupo: item.rankGrupo,
            pontos: item.pontos,
            saldoGames: item.saldoGames,
            gamesPro: item.gamesPro,
            setsPro: item.setsPro,
            vitorias: item.vitorias,
            jogosJogados: item.jogosJogados,
            apPercent: item.apPercent,
            vitoriasPercent: item.vitoriasPercent,
            saldoGamesPorJogo: item.saldoGamesPorJogo,
            gamesProPorJogo: item.gamesProPorJogo,
          })),
        });
        ordered.push(...bloco);
        index = nextIndex;
        continue;
      }

      const blocoMap = new Map(bloco.map((item) => [item.equipeId, item]));
      ordered.push(...manualOrder.map((id) => blocoMap.get(id)).filter((item): item is QualifiedSeed => Boolean(item)));
      index = nextIndex;
    }

    return { ordered, unresolved };
  }

  private resolverOrdenacaoManual(params: {
    qualificados: QualifiedSeed[];
    superCampeonato: boolean;
    manualTieBreaks?: Record<string, string[]>;
    /** so consulta: devolve os empates pendentes em vez de lancar erro */
    tolerarEmpate?: boolean;
  }) {
    const qualificadosPorRank = new Map<number, QualifiedSeed[]>();
    for (const item of params.qualificados) {
      const atuais = qualificadosPorRank.get(item.rankGrupo) ?? [];
      atuais.push(item);
      qualificadosPorRank.set(item.rankGrupo, atuais);
    }

    const orderedByRank = new Map<number, QualifiedSeed[]>();
    const unresolved: ManualTieBreakGroup[] = [];

    for (const [rankGrupo, items] of qualificadosPorRank.entries()) {
      const label = `Ordem manual dos ${this.labelRankGrupo(rankGrupo)} empatados`;
      const result = this.ordenarCandidatosComDesempateManual({
        items,
        label,
        superCampeonato: params.superCampeonato,
        manualTieBreaks: params.manualTieBreaks,
      });
      orderedByRank.set(rankGrupo, result.ordered);
      unresolved.push(...result.unresolved);
    }

    if (unresolved.length > 0 && !params.tolerarEmpate) {
      throw new ManualTieBreakRequiredError(unresolved);
    }

    const orderIndex = new Map<string, number>();
    for (const items of orderedByRank.values()) {
      items.forEach((item, index) => {
        orderIndex.set(item.equipeId, index);
      });
    }

    // primeiro todas as 1as colocadas, depois as 2as, depois os melhores terceiros (rankGrupo 999);
    // dentro de cada posicao vale a campanha (ja ordenada em orderedByRank, com o desempate manual)
    const orderedSeeds = [...params.qualificados].sort((a, b) => {
      if (a.rankGrupo !== b.rankGrupo) return a.rankGrupo - b.rankGrupo;
      const orderCmp = (orderIndex.get(a.equipeId) ?? 0) - (orderIndex.get(b.equipeId) ?? 0);
      if (orderCmp !== 0) return orderCmp;
      return a.equipeId.localeCompare(b.equipeId);
    });

    return { orderedByRank, orderedSeeds, unresolved };
  }

  private async isSuperCampeonato(params: { categoriaId: string }) {
    const rows = await db
      .select({ superCampeonato: torneios.superCampeonato })
      .from(categorias)
      .innerJoin(torneios, eq(categorias.torneioId, torneios.id))
      .where(eq(categorias.id, params.categoriaId))
      .limit(1);
    return rows[0]?.superCampeonato ?? false;
  }

  private fasesPosteriores(apos: Fase): Fase[] {
    if (apos === "OITAVAS") return ["QUARTAS", "SEMI", "FINAL", "TERCEIRO_LUGAR"];
    if (apos === "QUARTAS") return ["SEMI", "FINAL", "TERCEIRO_LUGAR"];
    if (apos === "SEMI") return ["FINAL", "TERCEIRO_LUGAR"];
    return [];
  }

  private async obterConfrontosDecisivosSemi(params: { torneioId: string; categoriaId: string }) {
    const config = await categoriaConfigService.obterOuDefault(params.categoriaId);
    const disputaTerceiroLugar = config.fase2?.disputaTerceiroLugar === true;

    if (config.formato === "MATA_MATA") {
      const r = await this.confrontosProximaFaseSemGrupos({ ...params, faseAtual: "SEMI" });
      const final = r.pronto && r.confrontos.length === 1 ? r.confrontos[0] : null;
      const terceiroLugar = final && disputaTerceiroLugar && r.perdedores.length === 2 ? { a: r.perdedores[0], b: r.perdedores[1] } : null;
      return { pronto: Boolean(final), disputaTerceiroLugar, final, terceiroLugar };
    }

    const jogos = await db
      .select({
        id: partidas.id,
        status: partidas.status,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        vencedorId: partidas.vencedorId,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "SEMI")));

    const finalizados = jogos
      .filter((jogo) => (jogo.status === "FINALIZADA" || jogo.status === "WO") && jogo.vencedorId)
      .sort((a, b) => a.id.localeCompare(b.id));

    if (jogos.length === 0 || finalizados.length !== jogos.length) {
      return {
        pronto: false,
        disputaTerceiroLugar,
        final: null as { a: string; b: string } | null,
        terceiroLugar: null as { a: string; b: string } | null,
      };
    }

    const vencedores = finalizados.map((jogo) => jogo.vencedorId!).filter(Boolean);
    const perdedores = finalizados
      .map((jogo) => (jogo.vencedorId === jogo.equipeAId ? jogo.equipeBId : jogo.equipeAId))
      .filter(Boolean) as string[];

    if (vencedores.length !== 2 || perdedores.length !== 2) {
      throw new Error("Não foi possível identificar os classificados da semifinal.");
    }

    return {
      pronto: true,
      disputaTerceiroLugar,
      final: { a: vencedores[0], b: vencedores[1] },
      terceiroLugar: disputaTerceiroLugar ? { a: perdedores[0], b: perdedores[1] } : null,
    };
  }

  private async sincronizarPartidaDecisiva(params: {
    torneioId: string;
    categoriaId: string;
    fase: "FINAL" | "TERCEIRO_LUGAR";
    confronto: { a: string; b: string } | null;
  }) {
    const existentes = await db
      .select({
        id: partidas.id,
        fotoUrl: partidas.fotoUrl,
        arenaId: partidas.arenaId,
        quadra: partidas.quadra,
        dataHorario: partidas.dataHorario,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.fase)));

    if (!params.confronto) {
      if (existentes.length === 0) return { criou: 0, atualizou: 0, removeu: 0 };
      await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: params.fase });
      const urls = existentes.map((row) => row.fotoUrl).filter((value): value is string => Boolean(value?.trim()));
      await db
        .delete(partidas)
        .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.fase)));
      await Promise.all(urls.map((url) => excluirCardPartidaDoGcs(url)));
      return { criou: 0, atualizou: 0, removeu: existentes.length };
    }

    if (existentes.length > 1) {
      await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: params.fase });
      const urls = existentes.map((row) => row.fotoUrl).filter((value): value is string => Boolean(value?.trim()));
      await db
        .delete(partidas)
        .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.fase)));
      await Promise.all(urls.map((url) => excluirCardPartidaDoGcs(url)));
      await db.insert(partidas).values({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        grupoId: null,
        equipeAId: params.confronto.a,
        equipeBId: params.confronto.b,
        fase: params.fase,
        status: "AGENDADA",
        placarA: 0,
        placarB: 0,
        atualizadoEm: new Date(),
      });
      return { criou: 1, atualizou: 0, removeu: existentes.length };
    }

    const atual = existentes[0];
    if (!atual) {
      await db.insert(partidas).values({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        grupoId: null,
        equipeAId: params.confronto.a,
        equipeBId: params.confronto.b,
        fase: params.fase,
        status: "AGENDADA",
        placarA: 0,
        placarB: 0,
        atualizadoEm: new Date(),
      });
      return { criou: 1, atualizou: 0, removeu: 0 };
    }

    const deveInvalidarCard = deveInvalidarCardPartida(atual, {
      dataHorario: atual.dataHorario,
      arenaId: atual.arenaId,
      quadra: atual.quadra,
      equipeAId: params.confronto.a,
      equipeBId: params.confronto.b,
    });

    const confrontoMudou = atual.equipeAId !== params.confronto.a || atual.equipeBId !== params.confronto.b;
    if (!confrontoMudou) {
      return { criou: 0, atualizou: 0, removeu: 0 };
    }

    await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: params.fase });
    await db
      .update(partidas)
      .set({
        equipeAId: params.confronto.a,
        equipeBId: params.confronto.b,
        placarA: 0,
        placarB: 0,
        vencedorId: null,
        detalhesPlacar: null as any,
        status: "AGENDADA",
        finalizadoEm: null,
        ...(deveInvalidarCard ? { fotoUrl: null } : {}),
        atualizadoEm: new Date(),
      })
      .where(eq(partidas.id, atual.id));

    if (deveInvalidarCard) {
      await excluirCardPartidaDoGcs(atual.fotoUrl);
    }

    return { criou: 0, atualizou: 1, removeu: 0 };
  }

  private async sincronizarFasesDecisivasDaSemi(params: { torneioId: string; categoriaId: string }) {
    const confrontos = await this.obterConfrontosDecisivosSemi(params);
    if (!confrontos.pronto) {
      return { faseCriada: null as FaseProgressiva | null, faseAtualizada: null as FaseProgressiva | null, partidasCriadas: 0, partidasAtualizadas: 0 };
    }

    const [finalResultado, terceiroResultado] = await Promise.all([
      this.sincronizarPartidaDecisiva({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        fase: "FINAL",
        confronto: confrontos.final,
      }),
      this.sincronizarPartidaDecisiva({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        fase: "TERCEIRO_LUGAR",
        confronto: confrontos.terceiroLugar,
      }),
    ]);

    const partidasCriadas = finalResultado.criou + terceiroResultado.criou;
    const partidasAtualizadas =
      finalResultado.atualizou + terceiroResultado.atualizou + finalResultado.removeu + terceiroResultado.removeu;

    if (partidasCriadas > 0) {
      return {
        faseCriada: "FINAL" as FaseProgressiva,
        faseAtualizada: partidasAtualizadas > 0 ? ("FINAL" as FaseProgressiva) : null,
        partidasCriadas,
        partidasAtualizadas,
      };
    }

    if (partidasAtualizadas > 0) {
      return {
        faseCriada: null as FaseProgressiva | null,
        faseAtualizada: "FINAL" as FaseProgressiva,
        partidasCriadas: 0,
        partidasAtualizadas,
      };
    }

    return { faseCriada: null as FaseProgressiva | null, faseAtualizada: null as FaseProgressiva | null, partidasCriadas: 0, partidasAtualizadas: 0 };
  }

  private async calcularSeeds(params: { categoriaId: string; manualTieBreaks?: Record<string, string[]>; tolerarEmpate?: boolean }) {
    const config = await categoriaConfigService.obterOuDefault(params.categoriaId);
    if (config.formato !== "GRUPOS") throw new Error("Formato da categoria não é GRUPOS");
    if (config.fase2?.habilitada === false) throw new Error("Fase 2 desabilitada");
    const superCampeonato = await this.isSuperCampeonato({ categoriaId: params.categoriaId });
    // desempate escolhido ao gerar o mata-mata fica gravado; o informado agora tem prioridade
    params = { ...params, manualTieBreaks: { ...(config.desempateManualMataMata ?? {}), ...(params.manualTieBreaks ?? {}) } };
    const porGrupo = config.classificacao?.porGrupo ?? 2;
    const melhoresTerceiros = config.classificacao?.melhoresTerceiros ?? 0;

    const grupos = await classificacaoCategoriaService.obterClassificacao(params.categoriaId);
    if (grupos.length === 0) throw new Error("Nenhum grupo encontrado");

    if (superCampeonato) {
      const g0 = grupos[0];
      const qtdClassificados = config.mataMata?.quantidadeClassificados ?? 6;
      const topN = (g0?.equipes ?? []).slice(0, qtdClassificados);
      const qualificados = topN.map((e, idx) => ({
        equipeId: e.equipeId,
        grupoId: g0.grupoId,
        rankGrupo: idx + 1,
        pontos: e.pontos ?? 0,
        saldoGames: e.saldoGames ?? 0,
        gamesPro: e.gamesPro ?? 0,
        setsPro: (e as any).setsPro ?? 0,
        vitorias: e.jogosVencidos ?? 0,
      }));
      return { config, grupos, qualificados, superCampeonato, seeds: qualificados.map((s) => s.equipeId) };
    }

    const qualificados: (QualifiedSeed & { equipeNome?: string; grupoNome?: string })[] = [];

    for (const g of grupos) {
      const top = g.equipes.slice(0, porGrupo);
      for (let i = 0; i < top.length; i++) {
        const e = top[i];
        qualificados.push({
          equipeId: e.equipeId,
          grupoId: g.grupoId,
          grupoNome: g.grupoNome,
          equipeNome: e.equipeNome,
          rankGrupo: i + 1,
          pontos: e.pontos ?? 0,
          saldoGames: e.saldoGames ?? 0,
          gamesPro: e.gamesPro ?? 0,
          setsPro: (e as any).setsPro ?? 0,
          vitorias: e.jogosVencidos ?? 0,
          jogosJogados: (e as any).jogosJogados ?? 0,
        });
      }
    }

    const empatesPendentes: ManualTieBreakGroup[] = [];
    if (melhoresTerceiros > 0) {
      const restantes: any[] = [];
      for (const g of grupos) {
        const rest = g.equipes.slice(porGrupo);
        for (const e of rest) {
          restantes.push({
            equipeId: e.equipeId,
            grupoId: g.grupoId,
            grupoNome: g.grupoNome,
            equipeNome: e.equipeNome,
            rankGrupo: 999,
            pontos: e.pontos ?? 0,
            saldoGames: e.saldoGames ?? 0,
            gamesPro: e.gamesPro ?? 0,
            setsPro: (e as any).setsPro ?? 0,
            vitorias: e.jogosVencidos ?? 0,
            jogosJogados: (e as any).jogosJogados ?? 0,
          });
        }
      }
      const terceirosOrdenados = this.ordenarCandidatosComDesempateManual({
        items: restantes,
        label: "Ordem manual dos melhores terceiros empatados",
        superCampeonato,
        manualTieBreaks: params.manualTieBreaks,
        normalizarPorAproveitamento: true,
      });
      if (terceirosOrdenados.unresolved.length > 0) {
        if (!params.tolerarEmpate) throw new ManualTieBreakRequiredError(terceirosOrdenados.unresolved);
        empatesPendentes.push(...terceirosOrdenados.unresolved);
      }
      for (const e of terceirosOrdenados.ordered.slice(0, melhoresTerceiros)) qualificados.push(e);
    }

    const resolvido = this.resolverOrdenacaoManual({
      qualificados,
      superCampeonato,
      manualTieBreaks: params.manualTieBreaks,
      tolerarEmpate: params.tolerarEmpate,
    });
    empatesPendentes.push(...resolvido.unresolved);

    return {
      config,
      grupos,
      qualificados,
      superCampeonato,
      seeds: resolvido.orderedSeeds.map((s) => s.equipeId),
      orderedByRank: resolvido.orderedByRank,
      empatesPendentes,
    };
  }

  /**
   * Classificacao geral dos classificados da fase de grupos, na mesma ordem de sementes usada para gerar o mata-mata.
   * So consulta (pagina publica): empate tecnico ainda sem ordem manual volta marcado em vez de lancar erro.
   */
  async classificacaoGeral(params: { torneioId: string; categoriaId: string }) {
    const config = await categoriaConfigService.obterOuDefault(params.categoriaId);
    if (config.formato !== "GRUPOS" || config.fase2?.habilitada === false) return null;
    if (await this.isSuperCampeonato({ categoriaId: params.categoriaId })) return null;
    const { grupos, qualificados, seeds, empatesPendentes = [] } = await this.calcularSeeds({ categoriaId: params.categoriaId, tolerarEmpate: true });
    if (grupos.length < 2 || seeds.length === 0) return null;

    const jogosGrupos = await db
      .select({ status: partidas.status })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "GRUPOS")));
    const pendentes = jogosGrupos.filter((j) => j.status !== "FINALIZADA" && j.status !== "WO" && j.status !== "CANCELADA").length;

    const porId = new Map(qualificados.map((q) => [q.equipeId, q as QualifiedSeed & { equipeNome?: string; grupoNome?: string }] as const));
    const empatadas = new Set(empatesPendentes.flatMap((g) => g.items.map((i) => i.equipeId)));
    const total = seeds.length;
    const tamanhoChave = getNextPowerOfTwo(total);
    // chave incompleta (ex.: 12 classificados numa chave de 16): as melhores passam direto para a rodada seguinte
    const diretoProximaFase = total === tamanhoChave ? 0 : tamanhoChave - total;

    return {
      total,
      diretoProximaFase,
      jogosGruposPendentes: pendentes,
      equipes: seeds.map((id, idx) => {
        const q = porId.get(id);
        return {
          posicao: idx + 1,
          equipeId: id,
          equipeNome: q?.equipeNome ?? "",
          grupoNome: q?.grupoNome ?? "",
          posicaoNoGrupo: !q || q.rankGrupo === 999 ? null : q.rankGrupo,
          vitorias: q?.vitorias ?? 0,
          saldoGames: q?.saldoGames ?? 0,
          gamesPro: q?.gamesPro ?? 0,
          jogos: q?.jogosJogados ?? 0,
          empateTecnico: empatadas.has(id),
        };
      }),
    };
  }

  private compararQualificados(a: QualifiedSeed, b: QualifiedSeed, superCampeonato: boolean, normalizarPorAproveitamento = false) {
    if (normalizarPorAproveitamento) {
      const na = this.calcularMetricasNormalizadas(a);
      const nb = this.calcularMetricasNormalizadas(b);
      if (na.jogosJogados === nb.jogosJogados && na.jogosJogados > 0) {
        if (superCampeonato) {
          if (b.pontos !== a.pontos) return b.pontos - a.pontos;
          if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
          if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
          if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        } else {
          if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
          if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
          if (b.gamesPro !== a.gamesPro) return b.gamesPro - a.gamesPro;
        }
        return a.equipeId.localeCompare(b.equipeId);
      }

      if (Math.abs(nb.apPercent - na.apPercent) > 0.0001) return nb.apPercent - na.apPercent;
      if (Math.abs(nb.vitoriasPercent - na.vitoriasPercent) > 0.0001) return nb.vitoriasPercent - na.vitoriasPercent;
      if (superCampeonato) {
        if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
      }
      if (Math.abs(nb.saldoGamesPorJogo - na.saldoGamesPorJogo) > 0.0001) {
        return nb.saldoGamesPorJogo - na.saldoGamesPorJogo;
      }
      if (Math.abs(nb.gamesProPorJogo - na.gamesProPorJogo) > 0.0001) {
        return nb.gamesProPorJogo - na.gamesProPorJogo;
      }
      return a.equipeId.localeCompare(b.equipeId);
    }

    if (superCampeonato) {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
      if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
    } else {
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
      const ma = this.calcularMetricasNormalizadas(a);
      const mb = this.calcularMetricasNormalizadas(b);
      if (Math.abs(mb.apPercent - ma.apPercent) > 0.0001) return mb.apPercent - ma.apPercent;
      if (b.gamesPro !== a.gamesPro) return b.gamesPro - a.gamesPro;
    }
    return a.equipeId.localeCompare(b.equipeId);
  }

  private compararQualificadosPorCampanha(a: QualifiedSeed, b: QualifiedSeed, superCampeonato: boolean, normalizarPorAproveitamento = false) {
    if (normalizarPorAproveitamento) {
      const na = this.calcularMetricasNormalizadas(a);
      const nb = this.calcularMetricasNormalizadas(b);
      if (na.jogosJogados === nb.jogosJogados && na.jogosJogados > 0) {
        if (superCampeonato) {
          if (b.pontos !== a.pontos) return b.pontos - a.pontos;
          if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
          if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
          if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
          return 0;
        }
        if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
        if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
        const ma = this.calcularMetricasNormalizadas(a);
        const mb = this.calcularMetricasNormalizadas(b);
        if (Math.abs(mb.apPercent - ma.apPercent) > 0.0001) return mb.apPercent - ma.apPercent;
        if (b.gamesPro !== a.gamesPro) return b.gamesPro - a.gamesPro;
        return 0;
      }

      if (Math.abs(nb.apPercent - na.apPercent) > 0.0001) return nb.apPercent - na.apPercent;
      if (Math.abs(nb.vitoriasPercent - na.vitoriasPercent) > 0.0001) return nb.vitoriasPercent - na.vitoriasPercent;
      if (superCampeonato) {
        if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
      }
      if (Math.abs(nb.saldoGamesPorJogo - na.saldoGamesPorJogo) > 0.0001) {
        return nb.saldoGamesPorJogo - na.saldoGamesPorJogo;
      }
      if (Math.abs(nb.gamesProPorJogo - na.gamesProPorJogo) > 0.0001) {
        return nb.gamesProPorJogo - na.gamesProPorJogo;
      }
      return 0;
    }

    if (superCampeonato) {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      if (b.setsPro !== a.setsPro) return b.setsPro - a.setsPro;
      if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
      return 0;
    }

    if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
    if (b.saldoGames !== a.saldoGames) return b.saldoGames - a.saldoGames;
    const ma = this.calcularMetricasNormalizadas(a);
    const mb = this.calcularMetricasNormalizadas(b);
    if (Math.abs(mb.apPercent - ma.apPercent) > 0.0001) return mb.apPercent - ma.apPercent;
    if (b.gamesPro !== a.gamesPro) return b.gamesPro - a.gamesPro;
    return 0;
  }

  private montarEstruturaGrupos6MelhoresPrimeirosBye(params: {
    qualificados: QualifiedSeed[];
    superCampeonato: boolean;
    primeirosOrdenados?: QualifiedSeed[];
    segundosOrdenados?: QualifiedSeed[];
  }) {
    const primeiros =
      params.primeirosOrdenados && params.primeirosOrdenados.length > 0
        ? params.primeirosOrdenados
        : params.qualificados
            .filter((item) => item.rankGrupo === 1)
            .sort((a, b) => this.compararQualificados(a, b, params.superCampeonato));
    const segundos =
      params.segundosOrdenados && params.segundosOrdenados.length > 0
        ? params.segundosOrdenados
        : params.qualificados
            .filter((item) => item.rankGrupo === 2)
            .sort((a, b) => this.compararQualificados(a, b, params.superCampeonato));

    if (primeiros.length < 3 || segundos.length < 3) {
      throw new Error("Esta estrutura exige 3 grupos com 2 classificados por grupo, para gerar 3 primeiros e 3 segundos colocados.");
    }

    const grupoDe = new Map<string, string>();
    for (const item of [...primeiros, ...segundos]) grupoDe.set(item.equipeId, item.grupoId);
    const mesmoGrupo = (a: string, b: string) => !!grupoDe.get(a) && grupoDe.get(a) === grupoDe.get(b);

    const byeSemifinal = [primeiros[0].equipeId, primeiros[1].equipeId];
    // 3o melhor 1o x pior 2o; melhor 2o x 2o melhor 2o (trocando se repetir jogo do grupo)
    const quartas = quartasGrupos6Bye(
      primeiros[2].equipeId,
      [segundos[0].equipeId, segundos[1].equipeId, segundos[2].equipeId],
      mesmoGrupo,
    );
    const ordemSeeds = [
      primeiros[0].equipeId,
      primeiros[1].equipeId,
      primeiros[2].equipeId,
      segundos[0].equipeId,
      segundos[1].equipeId,
      segundos[2].equipeId,
    ];

    return { byeSemifinal, quartas, ordemSeeds, mesmoGrupo };
  }

  private async calcularPairingsProximaFase(params: { torneioId: string; categoriaId: string; faseAtual: Fase }) {
    const faseProxima = proximaFase(params.faseAtual);
    if (!faseProxima) return { faseProxima: null as any, pairings: [] as { a: string; b: string }[] };
    if (params.faseAtual === "TERCEIRO_LUGAR") {
      return { faseProxima: null as any, pairings: [] as { a: string; b: string }[] };
    }

    const jogos = await db
      .select({ id: partidas.id, status: partidas.status, vencedorId: partidas.vencedorId, criadoEm: partidas.criadoEm, posicaoChave: partidas.posicaoChave })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.faseAtual)));

    const finalizados = jogos.filter((j) => (j.status === "FINALIZADA" || j.status === "WO") && j.vencedorId);
    if (finalizados.length !== jogos.length) return { faseProxima, pairings: [] as { a: string; b: string }[] };

    // ordem da chave = ordem em que os jogos foram criados (ex.: quartas 1 e 2 formam a semi 1).
    // Pelo id (aleatorio) a semi podia juntar lados errados e cruzar duplas do mesmo grupo antes da final.
    const winners = finalizados
      .slice()
      .sort(ordemNaChave)
      .map((j) => j.vencedorId!)
      .filter(Boolean);

    const configCategoria = await categoriaConfigService.obterOuDefault(params.categoriaId);
    if (configCategoria.formato === "MATA_MATA") {
      const r = await this.confrontosProximaFaseSemGrupos(params);
      return { faseProxima, pairings: r.pronto ? r.confrontos : [] };
    }

    const pairings: { a: string; b: string }[] = [];
    const { seeds, qualificados, superCampeonato, config, grupos, orderedByRank } = await this.calcularSeeds({ categoriaId: params.categoriaId });
    const grupoDaEquipe = new Map<string, string>();
    for (const q of qualificados) grupoDaEquipe.set(q.equipeId, q.grupoId);
    const jaSeEnfrentaram = (a: string, b: string) => !!grupoDaEquipe.get(a) && grupoDaEquipe.get(a) === grupoDaEquipe.get(b);
    const estrutura = config.mataMata?.estrutura ?? "SUPER_CAMPEONATO_6";

    if (superCampeonato) {
      const rank = new Map<string, number>();
      for (let i = 0; i < seeds.length; i++) rank.set(seeds[i], i + 1);

      if (estrutura === "SUPER_CAMPEONATO_6") {
        if (faseProxima === "SEMI") {
          // Caso antigo: 1º e 2º passam direto
          if (params.faseAtual === "QUARTAS" && winners.length === 2 && seeds.length === 6) {
            const semifinalistas = [seeds[0], seeds[1], winners[0], winners[1]].filter(Boolean);
            if (semifinalistas.length !== 4) {
              throw new Error("Não foi possível montar a semifinal do Super Campeonato.");
            }
            // Ordena os 4 semifinalistas de acordo com seu rank da 1ª fase
            semifinalistas.sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
            // 1º vs 4º, 2º vs 3º
            pairings.push({ a: semifinalistas[0], b: semifinalistas[3] });
            pairings.push({ a: semifinalistas[1], b: semifinalistas[2] });
            return { faseProxima, pairings };
          }
        }
      } else {
        // Estrutura PADRAO: por padrão, re-seeding SOMENTE se houve byes;
        // se habilitarReseed=true -> sempre re-seed; se habilitarReseed=false -> nunca re-seed.
        // Quando não há re-seed, usa avanço normal de bracket tradicional (vencedor por ordem de jogos).
        const total = seeds.length;
        const tamanhoChaveOriginal = getNextPowerOfTwo(total);

        let tamanhoFaseAtual = tamanhoChaveOriginal;
        const idxFaseAtual = ordemFases.indexOf(params.faseAtual);
        for (let i = 0; i < idxFaseAtual; i++) {
          tamanhoFaseAtual /= 2;
        }

        const idxFaseAnterior = idxFaseAtual - 1;
        let tamanhoFaseAnterior = tamanhoChaveOriginal;
        for (let i = 0; i < idxFaseAnterior; i++) {
          tamanhoFaseAnterior /= 2;
        }
        const byesFaseAnterior = tamanhoFaseAnterior - jogos.length;

        const byesEquipes: string[] = [];
        for (let i = 0; i < byesFaseAnterior; i++) {
          byesEquipes.push(seeds[i]);
        }

        const habilitarReseed = config.mataMata?.habilitarReseed;
        const usarReseed =
          habilitarReseed === true || (habilitarReseed === undefined && byesFaseAnterior > 0);

        const equipesFaseAtual = [...byesEquipes, ...winners].filter(Boolean);

        if (usarReseed) {
          equipesFaseAtual.sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
          pairings.push(...parearPorRanking(equipesFaseAtual));
        } else {
          for (let i = 0; i < equipesFaseAtual.length; i += 2) {
            pairings.push({ a: equipesFaseAtual[i], b: equipesFaseAtual[i + 1] });
          }
        }
        return { faseProxima, pairings };
      }
    }

    // Caso não seja Super Campeonato, mantemos a logica original
    const totalQualificados = seeds.length;
    const temByesNaPrimeiraFase = totalQualificados === 6 || totalQualificados === 10 || !isPowerOfTwo(totalQualificados);
    const tamanhoChaveOriginalNormal = getNextPowerOfTwo(totalQualificados);
    const byesTotal = tamanhoChaveOriginalNormal - totalQualificados;
    const byesEquipesIds: string[] = byesTotal > 0 ? seeds.slice(0, byesTotal) : [];

    if (params.faseAtual === "OITAVAS" && totalQualificados === 12) {
      // 12 classificados: 1a-4a sementes passaram direto. Quartas na ordem da chave:
      // 1a x venc.(8x9), 4a x venc.(5x12) | 2a x venc.(7x10), 3a x venc.(6x11) -> 1a e 2a so na final
      const rank = new Map<string, number>();
      for (let i = 0; i < seeds.length; i++) rank.set(seeds[i], i + 1);
      const jogosOitavas = await db
        .select({ equipeAId: partidas.equipeAId, equipeBId: partidas.equipeBId, vencedorId: partidas.vencedorId })
        .from(partidas)
        .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "OITAVAS")));
      // cada jogo e identificado pela semente mais forte dele (5, 6, 7 ou 8)
      const vencedorDoJogoDa = new Map<number, string>();
      for (const j of jogosOitavas) {
        const melhor = Math.min(rank.get(j.equipeAId ?? "") ?? 999, rank.get(j.equipeBId ?? "") ?? 999);
        if (j.vencedorId) vencedorDoJogoDa.set(melhor, j.vencedorId);
      }
      const [s1, s2, s3, s4] = seeds;
      const [v5, v6, v7, v8] = [5, 6, 7, 8].map((s) => vencedorDoJogoDa.get(s));
      if (!s1 || !s2 || !s3 || !s4 || !v5 || !v6 || !v7 || !v8) return { faseProxima, pairings: [] as { a: string; b: string }[] };
      const ladoDeCima = [
        [{ a: s1, b: v8 }, { a: s4, b: v5 }],
        [{ a: s1, b: v5 }, { a: s4, b: v8 }],
      ];
      const ladoDeBaixo = [
        [{ a: s2, b: v7 }, { a: s3, b: v6 }],
        [{ a: s2, b: v6 }, { a: s3, b: v7 }],
      ];
      pairings.push(...escolherSemRepeticao(ladoDeCima, jaSeEnfrentaram), ...escolherSemRepeticao(ladoDeBaixo, jaSeEnfrentaram));
    } else if (temByesNaPrimeiraFase && params.faseAtual === "OITAVAS" && totalQualificados === 10) {
      const rank = new Map<string, number>();
      for (let i = 0; i < seeds.length; i++) rank.set(seeds[i], i + 1);

      const habilitarReseed = config.mataMata?.habilitarReseed;
      const usarReseed = habilitarReseed === true || habilitarReseed === undefined;
      const equipesFaseAtual = [...byesEquipesIds, ...winners].filter(Boolean);

      if (usarReseed) {
        equipesFaseAtual.sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
        pairings.push(...parearPorRanking(equipesFaseAtual));
      } else {
        for (let i = 0; i < equipesFaseAtual.length; i += 2) {
          pairings.push({ a: equipesFaseAtual[i], b: equipesFaseAtual[i + 1] });
        }
      }
    } else if (params.faseAtual === "QUARTAS" && winners.length === 2) {
      if (ehEstruturaGrupos6Bye(config, grupos.length, seeds.length)) {
        const estruturaByes = this.montarEstruturaGrupos6MelhoresPrimeirosBye({
          qualificados,
          superCampeonato,
          primeirosOrdenados: orderedByRank?.get(1) ?? [],
          segundosOrdenados: orderedByRank?.get(2) ?? [],
        });
        const rank = new Map<string, number>();
        for (let i = 0; i < estruturaByes.ordemSeeds.length; i++) {
          rank.set(estruturaByes.ordemSeeds[i], i + 1);
        }

        const jogosFull = await db
          .select({ id: partidas.id, equipeAId: partidas.equipeAId, equipeBId: partidas.equipeBId, vencedorId: partidas.vencedorId })
          .from(partidas)
          .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "QUARTAS")));
        const quartasValidas = jogosFull
          .filter((m) => m.vencedorId && m.equipeAId && m.equipeBId)
          .map((m) => ({
            ...m,
            melhorSeed: Math.min(rank.get(m.equipeAId!) ?? 999, rank.get(m.equipeBId!) ?? 999),
          }))
          .sort((a, b) => a.melhorSeed - b.melhorSeed || a.id.localeCompare(b.id));
        if (quartasValidas.length !== 2) return { faseProxima, pairings: [] as { a: string; b: string }[] };

        // re-seed: melhor 1o x pior vencedor das quartas; 2o melhor 1o x melhor vencedor (trocando se repetir jogo do grupo)
        const [melhorVencedor, piorVencedor] = quartasValidas
          .map((m) => m.vencedorId!)
          .sort((x, y) => (rank.get(x) ?? 999) - (rank.get(y) ?? 999));
        const [bye1, bye2] = estruturaByes.byeSemifinal;
        pairings.push(
          ...escolherSemRepeticao(
            [
              [{ a: bye1, b: piorVencedor }, { a: bye2, b: melhorVencedor }],
              [{ a: bye1, b: melhorVencedor }, { a: bye2, b: piorVencedor }],
            ],
            estruturaByes.mesmoGrupo,
          ),
        );
      } else if (seeds.length === 6) {
        const s1 = seeds[0];
        const s2 = seeds[1];
        const rank = new Map<string, number>();
        for (let i = 0; i < seeds.length; i++) {
          rank.set(seeds[i], i + 1);
        }

        const jogosFull = await db
          .select({ id: partidas.id, equipeAId: partidas.equipeAId, equipeBId: partidas.equipeBId, vencedorId: partidas.vencedorId })
          .from(partidas)
          .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "QUARTAS")));
        const quartasValidas = jogosFull
          .filter((m) => m.vencedorId && m.equipeAId && m.equipeBId)
          .map((m) => ({
            ...m,
            melhorSeed: Math.min(rank.get(m.equipeAId!) ?? 999, rank.get(m.equipeBId!) ?? 999),
          }))
          .sort((a, b) => a.melhorSeed - b.melhorSeed || a.id.localeCompare(b.id));
        if (quartasValidas.length !== 2) return { faseProxima, pairings: [] as { a: string; b: string }[] };

        const ladoMaisForte = quartasValidas[0];
        const outroLado = quartasValidas[1];
        pairings.push(
          ...escolherSemRepeticao(
            [
              [{ a: s1, b: outroLado.vencedorId! }, { a: s2, b: ladoMaisForte.vencedorId! }],
              [{ a: s1, b: ladoMaisForte.vencedorId! }, { a: s2, b: outroLado.vencedorId! }],
            ],
            jaSeEnfrentaram,
          ),
        );
      } else {
        if (winners.length % 2 !== 0) throw new Error("Não foi possível gerar a próxima fase: quantidade de vencedores inválida.");
        pairings.push({ a: winners[0], b: winners[1] });
      }
    } else {
      if (winners.length % 2 !== 0) {
        throw new Error("Não foi possível gerar a próxima fase: quantidade de vencedores inválida.");
      }
      for (let i = 0; i < winners.length; i += 2) {
        pairings.push({ a: winners[i], b: winners[i + 1] });
      }
    }

    return { faseProxima, pairings };
  }

  private async garantirSemResultados(params: { torneioId: string; categoriaId: string; fase: Fase }) {
    const rows = await db
      .select({
        id: partidas.id,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.fase)));

    const started = rows.some((p) => {
      if (p.status !== "AGENDADA") return true;
      if (p.vencedorId) return true;
      if ((p.placarA ?? 0) !== 0 || (p.placarB ?? 0) !== 0) return true;
      if (p.detalhesPlacar && (p.detalhesPlacar as any[]).length > 0) return true;
      return false;
    });
    if (started) {
      throw new Error(`Não é possível ajustar a chave: a fase ${params.fase} já tem placares lançados.`);
    }
  }

  private async limparFasesPosteriores(params: { torneioId: string; categoriaId: string; apos: Fase }) {
    const fases = this.fasesPosteriores(params.apos);
    for (const fase of fases) {
      const existentes = await db
        .select({ id: partidas.id, fotoUrl: partidas.fotoUrl })
        .from(partidas)
        .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, fase)));
      if (existentes.length === 0) continue;
      await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase });

      const idsParaApagar = existentes.map((row) => row.id);
      const urlsParaExcluir = existentes.map((row) => row.fotoUrl).filter((value): value is string => Boolean(value?.trim()));

      await db.transaction(async (tx) => {
        if (idsParaApagar.length > 0) {
          await tx.delete(placarSubmissoes).where(inArray(placarSubmissoes.partidaId, idsParaApagar));
        }
        await tx.delete(partidas).where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, fase)));
      });

      await Promise.all(urlsParaExcluir.map((url) => excluirCardPartidaDoGcs(url)));
    }
  }

  async resetarChaveDepoisDeFaseSePossivel(params: { torneioId: string; categoriaId: string; faseAtual: Fase }) {
    await this.limparFasesPosteriores({ torneioId: params.torneioId, categoriaId: params.categoriaId, apos: params.faseAtual });
    return { ok: true };
  }

  async montarFaseManual(params: {
    torneioId: string;
    categoriaId: string;
    fase: Fase;
    confrontos: Array<{ equipeAId: string; equipeBId: string }>;
    limparPosteriores?: boolean;
  }) {
    const fase = params.fase;
    if (fase === "TERCEIRO_LUGAR" || !ordemFases.includes(fase)) {
      throw new Error("Fase inválida para montagem manual");
    }

    const confrontos = Array.isArray(params.confrontos) ? params.confrontos : [];
    if (confrontos.length === 0) {
      throw new Error("Informe ao menos um confronto para montar a fase");
    }

    const equipesUsadas = new Set<string>();
    for (const c of confrontos) {
      const a = String(c?.equipeAId || "").trim();
      const b = String(c?.equipeBId || "").trim();
      if (!a || !b) throw new Error("Todos os confrontos precisam ter Dupla A e Dupla B");
      if (a === b) throw new Error("Dupla A e Dupla B precisam ser diferentes no confronto");
      if (equipesUsadas.has(a) || equipesUsadas.has(b)) {
        throw new Error("Uma mesma dupla não pode aparecer em mais de um confronto na mesma fase");
      }
      equipesUsadas.add(a);
      equipesUsadas.add(b);
    }

    const equipesPermitidasRows = await db
      .select({ id: equipes.id })
      .from(inscricoes)
      .innerJoin(equipes, eq(inscricoes.equipeId, equipes.id))
      .where(and(eq(inscricoes.torneioId, params.torneioId), eq(inscricoes.categoriaId, params.categoriaId), eq(inscricoes.status, "APROVADA")));

    const permitidas = new Set(equipesPermitidasRows.map((r) => r.id));
    for (const id of equipesUsadas) {
      if (!permitidas.has(id)) {
        throw new Error("Uma das duplas selecionadas não está aprovada nesta categoria");
      }
    }

    const fasesAlvo = params.limparPosteriores === false ? [fase] : [fase, ...this.fasesPosteriores(fase)];

    const existentes = await db
      .select({
        id: partidas.id,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
        fotoUrl: partidas.fotoUrl,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), inArray(partidas.fase, fasesAlvo as any)));

    if (existentes.some(partidaIniciada)) {
      throw new Error("Não é possível montar a fase: existem jogos iniciados ou com placar lançado na fase escolhida (ou posteriores)");
    }

    const idsParaApagar = existentes.map((r) => r.id);
    const urlsParaExcluir = existentes.map((r) => r.fotoUrl).filter((value): value is string => Boolean(value?.trim()));
    const comPosicao = confrontos.length === JOGOS_POR_FASE[fase] && !(await this.isSuperCampeonato({ categoriaId: params.categoriaId }));

    await db.transaction(async (tx) => {
      if (idsParaApagar.length > 0) {
        await tx.delete(placarSubmissoes).where(inArray(placarSubmissoes.partidaId, idsParaApagar));
        await tx
          .delete(partidas)
          .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), inArray(partidas.fase, fasesAlvo as any)));
      }

      const base = Date.now();
      for (const [ordem, c] of confrontos.entries()) {
        await tx.insert(partidas).values({
          // dentro da transacao o now() e o mesmo: horario explicito guarda a ordem da chave
          criadoEm: new Date(base + ordem),
          posicaoChave: comPosicao ? ordem + 1 : null,
          torneioId: params.torneioId,
          categoriaId: params.categoriaId,
          rodadaId: null,
          grupoId: null,
          arenaId: null,
          equipeAId: c.equipeAId,
          equipeBId: c.equipeBId,
          fase,
          status: "AGENDADA",
          placarA: 0,
          placarB: 0,
          detalhesPlacar: null as any,
          vencedorId: null,
          atualizadoEm: new Date(),
        });
      }
    });

    await Promise.all(urlsParaExcluir.map((url) => excluirCardPartidaDoGcs(url)));

    return { ok: true, fase, partidasCriadas: confrontos.length, fasesAfetadas: fasesAlvo };
  }

  async substituirEquipeNaFase(params: {
    torneioId: string;
    categoriaId: string;
    partidaId: string;
    equipeOrigemId: string;
    equipeDestinoId: string;
  }) {
    if (params.equipeOrigemId === params.equipeDestinoId) {
      throw new Error("Escolha uma dupla diferente para substituir");
    }

    const partidaRows = await db
      .select({
        id: partidas.id,
        fase: partidas.fase,
      })
      .from(partidas)
      .where(and(eq(partidas.id, params.partidaId), eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId)))
      .limit(1);
    const partida = partidaRows[0];
    if (!partida) throw new Error("Partida não encontrada");
    if (partida.fase === "GRUPOS") throw new Error("Substituição em lote é somente no mata-mata");

    const faseAtual = partida.fase as Fase;
    await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: faseAtual });
    await this.limparFasesPosteriores({ torneioId: params.torneioId, categoriaId: params.categoriaId, apos: faseAtual });

    const faseRows = await db
      .select({
        id: partidas.id,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        fotoUrl: partidas.fotoUrl,
        arenaId: partidas.arenaId,
        quadra: partidas.quadra,
        dataHorario: partidas.dataHorario,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, faseAtual)));

    const afetadas = faseRows.filter((row) => row.equipeAId === params.equipeOrigemId || row.equipeBId === params.equipeOrigemId);
    if (afetadas.length === 0) {
      throw new Error("A dupla escolhida não aparece nesta fase da chave");
    }

    await db.transaction(async (tx) => {
      for (const row of afetadas) {
        const proximoEquipeAId = row.equipeAId === params.equipeOrigemId ? params.equipeDestinoId : row.equipeAId;
        const proximoEquipeBId = row.equipeBId === params.equipeOrigemId ? params.equipeDestinoId : row.equipeBId;
        const deveInvalidarCard = deveInvalidarCardPartida(row, {
          dataHorario: row.dataHorario,
          arenaId: row.arenaId,
          quadra: row.quadra,
          equipeAId: proximoEquipeAId,
          equipeBId: proximoEquipeBId,
        });
        await tx
          .update(partidas)
          .set({
            equipeAId: proximoEquipeAId,
            equipeBId: proximoEquipeBId,
            vencedorId: null,
            placarA: 0,
            placarB: 0,
            detalhesPlacar: null as any,
            status: "AGENDADA",
            finalizadoEm: null,
            ...(deveInvalidarCard ? { fotoUrl: null } : {}),
            atualizadoEm: new Date(),
          })
          .where(eq(partidas.id, row.id));
      }
    });

    await Promise.all(afetadas.map((row) => excluirCardPartidaDoGcs(row.fotoUrl)));

    return { fase: faseAtual, partidasAtualizadas: afetadas.length };
  }

  async cancelarPlacarSePossivel(params: { torneioId: string; categoriaId: string; partidaId: string }) {
    const partidaRows = await db
      .select({
        id: partidas.id,
        fase: partidas.fase,
        status: partidas.status,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
      })
      .from(partidas)
      .where(and(eq(partidas.id, params.partidaId), eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId)))
      .limit(1);
    const partida = partidaRows[0];
    if (!partida) throw new Error("Partida não encontrada");
    if (partida.fase === "GRUPOS") throw new Error("Cancelamento de placar é somente no mata-mata");

    const faseAtual = partida.fase as Fase;
    const faseProxima = proximaFase(faseAtual);
    const teams = [partida.equipeAId, partida.equipeBId];
    let jogosPosteriores: Array<{
      id: string;
      fase: Fase | "GRUPOS";
      status: string | null;
      equipeAId: string | null;
      equipeBId: string | null;
      vencedorId: string | null;
      placarA: number | null;
      placarB: number | null;
      detalhesPlacar: unknown;
      fotoUrl: string | null;
    }> = [];

    if (faseProxima) {
      const posteriores = this.fasesPosteriores(faseAtual);
      jogosPosteriores = await db
        .select({
          id: partidas.id,
          fase: partidas.fase,
          status: partidas.status,
          equipeAId: partidas.equipeAId,
          equipeBId: partidas.equipeBId,
          vencedorId: partidas.vencedorId,
          placarA: partidas.placarA,
          placarB: partidas.placarB,
          detalhesPlacar: partidas.detalhesPlacar,
          fotoUrl: partidas.fotoUrl,
        })
        .from(partidas)
        .where(
          and(
            eq(partidas.torneioId, params.torneioId),
            eq(partidas.categoriaId, params.categoriaId),
            inArray(partidas.fase, posteriores as any),
            or(inArray(partidas.equipeAId, teams), inArray(partidas.equipeBId, teams))
          )
        );

      const algumJogoIniciado = jogosPosteriores.some((j) => partidaIniciada(j));
      if (algumJogoIniciado) {
        throw new Error("Não é possível cancelar: já houve jogo na fase seguinte para uma das duplas");
      }
    }

    const jogosPosterioresIds = faseProxima
      ? jogosPosteriores.map((jogo) => jogo.id)
      : [];
    const jogosPosterioresUrls = faseProxima
      ? jogosPosteriores.map((jogo) => jogo.fotoUrl).filter((value): value is string => Boolean(value?.trim()))
      : [];

    const updated = await db.transaction(async (tx) => {
      if (jogosPosterioresIds.length > 0) {
        await tx.delete(placarSubmissoes).where(inArray(placarSubmissoes.partidaId, jogosPosterioresIds));
        await tx.delete(partidas).where(inArray(partidas.id, jogosPosterioresIds));
      }

      const [u] = await tx
        .update(partidas)
        .set({
          vencedorId: null,
          placarA: 0,
          placarB: 0,
          detalhesPlacar: null as any,
          status: "AGENDADA",
          finalizadoEm: null,
          atualizadoEm: new Date(),
        })
        .where(eq(partidas.id, params.partidaId))
        .returning();
      return u;
    });

    await Promise.all(jogosPosterioresUrls.map((url) => excluirCardPartidaDoGcs(url)));

    return updated;
  }

  /** Equipes aprovadas da categoria, para o formato "Só mata-mata". */
  private async equipesAprovadasSemGrupos(categoriaId: string, tipoParticipacao?: string) {
    const rows = await db
      .select({ equipeId: inscricoes.equipeId })
      .from(inscricoes)
      .where(and(eq(inscricoes.categoriaId, categoriaId), eq(inscricoes.status, "APROVADA")));
    const equipeIds = Array.from(new Set(rows.map((r) => r.equipeId).filter((id): id is string => Boolean(id))));

    if (tipoParticipacao === "DUPLAS_SORTEADAS" && equipeIds.length > 0) {
      const integrantes = await db
        .select({ equipeId: equipeIntegrantes.equipeId })
        .from(equipeIntegrantes)
        .where(inArray(equipeIntegrantes.equipeId, equipeIds));
      const porEquipe = new Map<string, number>();
      for (const i of integrantes) porEquipe.set(i.equipeId, (porEquipe.get(i.equipeId) ?? 0) + 1);
      if (equipeIds.some((id) => (porEquipe.get(id) ?? 0) < 2)) {
        throw new Error("Ainda há atletas sem dupla. Sorteie ou forme as duplas na aba Inscrições antes de gerar o mata-mata.");
      }
    }
    return equipeIds;
  }

  /** Sorteia a chave direto das inscricoes aprovadas (sem grupos e sem cabeca de chave). */
  private async gerarPrimeiraFaseSemGrupos(params: { torneioId: string; categoriaId: string; tipoParticipacao?: string }) {
    const existentes = await db
      .select({
        id: partidas.id,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
        fotoUrl: partidas.fotoUrl,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId)));
    if (existentes.some(partidaIniciada)) {
      throw new Error("Não é possível sortear a chave: já existem jogos com resultado nesta categoria.");
    }

    const equipeIds = await this.equipesAprovadasSemGrupos(params.categoriaId, params.tipoParticipacao);
    const chave = sortearChaveDireta(equipeIds);

    await db.delete(partidas).where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId)));
    // insere um a um para preservar a ordem do sorteio em criado_em (usada no avanco da chave)
    for (const jogo of chave.jogos) {
      await db.insert(partidas).values({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        grupoId: null,
        equipeAId: jogo.a,
        equipeBId: jogo.b,
        fase: chave.fase,
        status: "AGENDADA",
        placarA: 0,
        placarB: 0,
        atualizadoEm: new Date(),
      });
    }
    await Promise.all(existentes.map((p) => excluirCardPartidaDoGcs(p.fotoUrl)));

    return { fase: chave.fase, partidasCriadas: chave.jogos.length, qualificados: equipeIds.length, byes: chave.byes.length };
  }

  /**
   * Confrontos da fase seguinte no formato "Só mata-mata". Na primeira fase, quem nao jogou
   * (passou direto) entra junto com os vencedores.
   */
  private async confrontosProximaFaseSemGrupos(params: { torneioId: string; categoriaId: string; faseAtual: Fase }) {
    const vazio = { pronto: false, confrontos: [] as { a: string; b: string }[], perdedores: [] as string[] };
    const todas = await db
      .select({
        id: partidas.id,
        fase: partidas.fase,
        status: partidas.status,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        vencedorId: partidas.vencedorId,
        criadoEm: partidas.criadoEm,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId)));

    const jogos = todas
      .filter((p) => p.fase === params.faseAtual)
      .sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime() || a.id.localeCompare(b.id));
    if (jogos.length === 0) return vazio;
    if (jogos.some((j) => !((j.status === "FINALIZADA" || j.status === "WO") && j.vencedorId))) return vazio;

    const vencedores = jogos.map((j) => j.vencedorId!);
    const perdedores = jogos.map((j) => (j.vencedorId === j.equipeAId ? j.equipeBId : j.equipeAId));

    const primeiraFase = ordemFases.find((f) => todas.some((p) => p.fase === f));
    let byes: string[] = [];
    if (primeiraFase === params.faseAtual) {
      const config = await categoriaConfigService.obterOuDefault(params.categoriaId);
      const jogaram = new Set(jogos.flatMap((j) => [j.equipeAId, j.equipeBId]));
      byes = (await this.equipesAprovadasSemGrupos(params.categoriaId, config.tipoParticipacao))
        .filter((id) => !jogaram.has(id))
        .sort((a, b) => a.localeCompare(b));
    }

    return { pronto: true, confrontos: montarConfrontosProximaFase(byes, vencedores), perdedores };
  }

  async gerarPrimeiraFase(params: { torneioId: string; categoriaId: string; manualTieBreaks?: Record<string, string[]> }) {
    const configCategoria = await categoriaConfigService.obterOuDefault(params.categoriaId);
    if (configCategoria.formato === "MATA_MATA") {
      return this.gerarPrimeiraFaseSemGrupos({ ...params, tipoParticipacao: configCategoria.tipoParticipacao });
    }

    const { config, grupos, qualificados, seeds: seedIds, superCampeonato, orderedByRank } = await this.calcularSeeds({
      categoriaId: params.categoriaId,
      manualTieBreaks: params.manualTieBreaks,
    });
    if (!superCampeonato && params.manualTieBreaks && Object.keys(params.manualTieBreaks).length > 0) {
      await gravarDesempateManualMataMata(params.categoriaId, {
        ...(config.desempateManualMataMata ?? {}),
        ...params.manualTieBreaks,
      });
    }
    const total = qualificados.length;
    
    // Regra específica para Super Campeonato
    if (superCampeonato) {
      await db.delete(partidas).where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), not(eq(partidas.fase, "GRUPOS"))));

      const estrutura = config.mataMata?.estrutura ?? "SUPER_CAMPEONATO_6";

      if (estrutura === "SUPER_CAMPEONATO_6") {
        if (total !== 6) {
          throw new Error("Super Campeonato precisa de pelo menos 6 equipes no Grupo Único para gerar o mata-mata (Quartas: 3ºx6º e 4ºx5º; 1º e 2º bye).");
        }

        const s3 = seedIds[2];
        const s4 = seedIds[3];
        const s5 = seedIds[4];
        const s6 = seedIds[5];

        const pairings = [
          { a: s3, b: s6 }, // Jogo 1 Quartas
          { a: s4, b: s5 }, // Jogo 2 Quartas
        ];

        let partidasCriadas = 0;
        for (const p of pairings) {
          await db.insert(partidas).values({
            torneioId: params.torneioId,
            categoriaId: params.categoriaId,
            grupoId: null,
            equipeAId: p.a,
            equipeBId: p.b,
            fase: "QUARTAS",
            status: "AGENDADA",
            placarA: 0,
            placarB: 0,
            atualizadoEm: new Date(),
          });
          partidasCriadas += 1;
        }
        return { fase: "QUARTAS", partidasCriadas, qualificados: total };
      } else {
        // Estrutura PADRAO (chave com byes)
        const tamanhoChave = getNextPowerOfTwo(total);
        // Calcula a primeira fase da chave
        let primeiraFase: Fase;
        if (tamanhoChave === 2) primeiraFase = "FINAL";
        else if (tamanhoChave === 4) primeiraFase = "SEMI";
        else if (tamanhoChave === 8) primeiraFase = "QUARTAS";
        else primeiraFase = "OITAVAS";

        // cruzamentos na ordem da chave (1 e 2 so se cruzam na final); posicoes alem do total sao byes
        const pairings = primeiraRodadaChave(seedIds, () => false).jogos;

        let partidasCriadas = 0;
        const baseCriacao = Date.now();
        for (const [ordem, p] of pairings.entries()) {
          await db.insert(partidas).values({
            // horario explicito guarda a ordem da chave
            criadoEm: new Date(baseCriacao + ordem),
            torneioId: params.torneioId,
            categoriaId: params.categoriaId,
            grupoId: null,
            equipeAId: p.a,
            equipeBId: p.b,
            fase: primeiraFase,
            status: "AGENDADA",
            placarA: 0,
            placarB: 0,
            atualizadoEm: new Date(),
          });
          partidasCriadas += 1;
        }
        return { fase: primeiraFase, partidasCriadas, qualificados: total };
      }
    }

    if (grupos.length === 1 && (config.fase2?.temFinal ?? true) === false) {
      return { fase: null as any, partidasCriadas: 0, qualificados: total };
    }

    if (!(isPowerOfTwo(total) || total === 6 || total === 10 || total === 12)) {
      throw new Error("Quantidade de classificados não fecha chave (2/4/6/8/10/12/16). Ajuste porGrupo/melhoresTerceiros.");
    }

    const jogosMataMata = await db
      .select({ status: partidas.status, vencedorId: partidas.vencedorId, placarA: partidas.placarA, placarB: partidas.placarB, detalhesPlacar: partidas.detalhesPlacar })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), not(eq(partidas.fase, "GRUPOS"))));
    if (jogosMataMata.some(partidaIniciada)) {
      throw new Error("O mata-mata já tem jogos iniciados ou com placar. Use a montagem manual para ajustar a chave.");
    }
    await db.delete(partidas).where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), not(eq(partidas.fase, "GRUPOS"))));

    let fase = faseParaQuantidade(total);
    if (total === 10) fase = "OITAVAS";

    const pairings: { a: string; b: string }[] = [];
    const gruposOrdenados = [...grupos].sort((a, b) => a.grupoNome.localeCompare(b.grupoNome));

    const primeirosOrdenados = orderedByRank.get(1) ?? [];
    const segundosOrdenados = orderedByRank.get(2) ?? [];

    if (total === 10 && (config.mataMata?.estrutura === "GRUPOS_10_CRUZAMENTO_PADRAO" || (gruposOrdenados.length === 5 && (config.classificacao?.porGrupo ?? 2) === 2 && (config.classificacao?.melhoresTerceiros ?? 0) === 0))) {
      if (!(gruposOrdenados.length === 5 && (config.classificacao?.porGrupo ?? 2) >= 2 && total === 10)) {
        throw new Error("A estrutura de 10 classificados com cruzamento padrão exige 5 grupos com 2 classificados por grupo (melhores terceiros = 0).");
      }
      if (primeirosOrdenados.length !== 5 || segundosOrdenados.length !== 5) {
        throw new Error("Não foi possível montar cruzamento padrão entre chaves para 10 classificados: faltam 1os ou 2os colocados.");
      }
      const sementes = [...primeirosOrdenados, ...segundosOrdenados];
      const tamanhoChave = 16;
      for (let i = 0; i < tamanhoChave / 2; i++) {
        const idx1 = i;
        const idx2 = tamanhoChave - 1 - i;
        if (idx1 < sementes.length && idx2 < sementes.length) {
          pairings.push({ a: sementes[idx1].equipeId, b: sementes[idx2].equipeId });
        }
      }
    } else if (total === 6) {
      if (ehEstruturaGrupos6Bye(config, grupos.length, total)) {
        const estruturaByes = this.montarEstruturaGrupos6MelhoresPrimeirosBye({
          qualificados,
          superCampeonato,
          primeirosOrdenados: orderedByRank.get(1) ?? [],
          segundosOrdenados: orderedByRank.get(2) ?? [],
        });
        pairings.push(...estruturaByes.quartas);
      } else {
        const s3 = seedIds[2];
        const s4 = seedIds[3];
        const s5 = seedIds[4];
        const s6 = seedIds[5];
        if (!seedIds[0] || !seedIds[1] || !s3 || !s4 || !s5 || !s6) {
          throw new Error("Não foi possível montar a chave para 6 classificados.");
        }
        const grupoDe = new Map(qualificados.map((q) => [q.equipeId, q.grupoId] as const));
        pairings.push(...quartasSeis(s3, s4, s5, s6, (a, b) => !!grupoDe.get(a) && grupoDe.get(a) === grupoDe.get(b)));
      }
    } else if (config.mataMata?.estrutura === "GRUPOS_8_CRUZAMENTO_PADRAO" && total === 8) {
      // com outra quantidade de classificados (ex.: 2 grupos, 4 classificados) a estrutura nao se aplica e segue a regra geral
      if (!(gruposOrdenados.length === 4 && (config.classificacao?.porGrupo ?? 2) >= 2)) {
        throw new Error("A estrutura de 8 classificados com cruzamento padrão exige 4 grupos com 2 classificados por grupo.");
      }
      const g0 = gruposOrdenados[0].equipes;
      const g1 = gruposOrdenados[1].equipes;
      const g2 = gruposOrdenados[2].equipes;
      const g3 = gruposOrdenados[3].equipes;
      pairings.push({ a: g0[0].equipeId, b: g3[1].equipeId });
      pairings.push({ a: g1[0].equipeId, b: g2[1].equipeId });
      pairings.push({ a: g2[0].equipeId, b: g1[1].equipeId });
      pairings.push({ a: g3[0].equipeId, b: g0[1].equipeId });
    } else if (gruposOrdenados.length === 2 && (config.classificacao?.porGrupo ?? 2) >= 2 && total === 4) {
      const ga = gruposOrdenados[0].equipes;
      const gb = gruposOrdenados[1].equipes;
      pairings.push({ a: ga[0].equipeId, b: gb[1].equipeId });
      pairings.push({ a: gb[0].equipeId, b: ga[1].equipeId });
    } else if (gruposOrdenados.length === 2 && (config.classificacao?.porGrupo ?? 2) >= 4 && total === 8) {
      const ga = gruposOrdenados[0].equipes;
      const gb = gruposOrdenados[1].equipes;
      pairings.push({ a: ga[0].equipeId, b: gb[3].equipeId });
      pairings.push({ a: ga[1].equipeId, b: gb[2].equipeId });
      pairings.push({ a: gb[0].equipeId, b: ga[3].equipeId });
      pairings.push({ a: gb[1].equipeId, b: ga[2].equipeId });
    } else if (gruposOrdenados.length === 4 && (config.classificacao?.porGrupo ?? 2) >= 2 && total === 8) {
      const g0 = gruposOrdenados[0].equipes;
      const g1 = gruposOrdenados[1].equipes;
      const g2 = gruposOrdenados[2].equipes;
      const g3 = gruposOrdenados[3].equipes;
      pairings.push({ a: g0[0].equipeId, b: g3[1].equipeId });
      pairings.push({ a: g1[0].equipeId, b: g2[1].equipeId });
      pairings.push({ a: g2[0].equipeId, b: g1[1].equipeId });
      pairings.push({ a: g3[0].equipeId, b: g0[1].equipeId });
    } else if (gruposOrdenados.length === 1 && total === 2) {
      const g0 = gruposOrdenados[0].equipes;
      pairings.push({ a: g0[0].equipeId, b: g0[1].equipeId });
    } else {
      // chave por semente na ordem do chaveamento (1 e 2 so se cruzam na final); com 12, as 4 melhores passam direto as quartas
      const grupoDe = new Map(qualificados.map((q) => [q.equipeId, q.grupoId] as const));
      const { jogos } = primeiraRodadaChave(seedIds, (a, b) => !!grupoDe.get(a) && grupoDe.get(a) === grupoDe.get(b));
      pairings.push(...jogos);
    }

    // chave completa (sem byes): cada jogo guarda a posicao e o avanco segue jogo a jogo
    const comPosicao = isPowerOfTwo(total) && pairings.length * 2 === total;
    let partidasCriadas = 0;
    const baseCriacao = Date.now();
    for (const [i, p] of pairings.entries()) {
      await db.insert(partidas).values({
        // horario explicito guarda a ordem da chave (jogos vizinhos formam o proximo confronto)
        criadoEm: new Date(baseCriacao + i),
        posicaoChave: comPosicao ? i + 1 : null,
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        grupoId: null,
        equipeAId: p.a,
        equipeBId: p.b,
        fase,
        status: "AGENDADA",
        placarA: 0,
        placarB: 0,
        atualizadoEm: new Date(),
      });
      partidasCriadas += 1;
    }

    return { fase, partidasCriadas, qualificados: total };
  }

  private async jogosDaFase(params: { torneioId: string; categoriaId: string; fase: Fase }): Promise<JogoDaFase[]> {
    return db
      .select({
        id: partidas.id,
        status: partidas.status,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
        fotoUrl: partidas.fotoUrl,
        arenaId: partidas.arenaId,
        quadra: partidas.quadra,
        dataHorario: partidas.dataHorario,
        criadoEm: partidas.criadoEm,
        posicaoChave: partidas.posicaoChave,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, params.fase)));
  }

  /** Cria o jogo de uma posicao da chave, ou corrige o confronto se ele mudou e o jogo ainda nao comecou. */
  private async garantirJogoNaPosicao(params: {
    torneioId: string;
    categoriaId: string;
    fase: Fase;
    posicao: number;
    a: string;
    b: string;
    existentes: JogoDaFase[];
  }) {
    const atual = params.existentes.find((j) => j.posicaoChave === params.posicao);
    if (!atual) {
      const criados = await db
        .insert(partidas)
        .values({
          torneioId: params.torneioId,
          categoriaId: params.categoriaId,
          grupoId: null,
          equipeAId: params.a,
          equipeBId: params.b,
          fase: params.fase,
          posicaoChave: params.posicao,
          status: "AGENDADA",
          placarA: 0,
          placarB: 0,
          atualizadoEm: new Date(),
        })
        // dois placares fechando juntos: o indice unico (categoria, fase, posicao) segura o segundo
        .onConflictDoNothing()
        .returning({ id: partidas.id });
      return { criou: criados.length, atualizou: 0 };
    }
    if ((atual.equipeAId === params.a && atual.equipeBId === params.b) || partidaIniciada(atual)) return { criou: 0, atualizou: 0 };

    const deveInvalidarCard = deveInvalidarCardPartida(atual, {
      dataHorario: atual.dataHorario,
      arenaId: atual.arenaId,
      quadra: atual.quadra,
      equipeAId: params.a,
      equipeBId: params.b,
    });
    await db
      .update(partidas)
      .set({
        equipeAId: params.a,
        equipeBId: params.b,
        chamadoEm: null,
        ...(deveInvalidarCard ? { fotoUrl: null } : {}),
        atualizadoEm: new Date(),
      })
      .where(eq(partidas.id, atual.id));
    if (deveInvalidarCard) await excluirCardPartidaDoGcs(atual.fotoUrl);
    return { criou: 0, atualizou: 1 };
  }

  /**
   * Primeira fase do mata-mata saindo dos grupos (2 por grupo): cada jogo sai assim que os dois grupos dele encerram.
   * 4 grupos: quartas A1 x D2, B1 x C2, C1 x B2, D1 x A2. 2 grupos: semi A1 x B2, B1 x A2.
   * A mesma chave do botao "Gerar mata-mata".
   */
  private async liberarQuartasPorGrupos(params: { torneioId: string; categoriaId: string }) {
    const nada = { criados: 0, atualizados: 0 };
    const config = await categoriaConfigService.obterOuDefault(params.categoriaId);
    if (config.formato !== "GRUPOS" || config.fase2?.habilitada === false) return nada;
    if ((config.classificacao?.porGrupo ?? 2) !== 2 || (config.classificacao?.melhoresTerceiros ?? 0) > 0) return nada;

    // a tabela do grupo e gravada a parte: recalcula antes, senao o ultimo placar ainda nao conta
    await classificacaoCategoriaService.recalcularPorCategoria(params.categoriaId);
    const grupos = [...(await classificacaoCategoriaService.obterClassificacao(params.categoriaId))].sort((a, b) =>
      a.grupoNome.localeCompare(b.grupoNome)
    );
    if ((grupos.length !== 4 && grupos.length !== 2) || grupos.some((g) => g.equipes.length < 2)) return nada;
    const fase: Fase = grupos.length === 4 ? "QUARTAS" : "SEMI";

    const existentes = await this.jogosDaFase({ ...params, fase });
    // chave montada do jeito antigo (sem posicao): nao mexe
    if (existentes.some((j) => j.posicaoChave == null)) return nada;

    const jogosGrupos = await db
      .select({ grupoId: partidas.grupoId, status: partidas.status })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, "GRUPOS")));
    const encerrado = (grupoId: string) => {
      const jogos = jogosGrupos.filter((j) => j.grupoId === grupoId && j.status !== "CANCELADA");
      return jogos.length > 0 && jogos.every((j) => j.status === "FINALIZADA" || j.status === "WO");
    };

    const cruzamentos: Array<[number, number]> =
      grupos.length === 4
        ? [
            [0, 3],
            [1, 2],
            [2, 1],
            [3, 0],
          ]
        : [
            [0, 1],
            [1, 0],
          ];
    let criados = 0;
    let atualizados = 0;
    for (const [i, [g1, g2]] of cruzamentos.entries()) {
      if (!encerrado(grupos[g1].grupoId) || !encerrado(grupos[g2].grupoId)) continue;
      const r = await this.garantirJogoNaPosicao({
        ...params,
        fase,
        posicao: i + 1,
        a: grupos[g1].equipes[0].equipeId,
        b: grupos[g2].equipes[1].equipeId,
        existentes,
      });
      criados += r.criou;
      atualizados += r.atualizou;
    }
    return { criados, atualizados };
  }

  /** Jogo k da fase seguinte sai quando os jogos 2k-1 e 2k desta fase terminam (sem esperar a fase inteira). */
  private async liberarFaseSeguintePorPosicao(params: { torneioId: string; categoriaId: string; fase: "OITAVAS" | "QUARTAS" }) {
    const nada = { criados: 0, atualizados: 0 };
    const jogos = await this.jogosDaFase(params);
    if (jogos.length === 0 || jogos.some((j) => j.posicaoChave == null)) return nada;
    const faseSeguinte = proximaFase(params.fase)!;
    const existentes = await this.jogosDaFase({ ...params, fase: faseSeguinte });
    if (existentes.some((j) => j.posicaoChave == null)) return nada;

    const porPosicao = new Map(jogos.map((j) => [j.posicaoChave!, j]));
    let criados = 0;
    let atualizados = 0;
    for (let k = 1; k <= (JOGOS_POR_FASE[params.fase] ?? 0) / 2; k++) {
      const j1 = porPosicao.get(2 * k - 1);
      const j2 = porPosicao.get(2 * k);
      if (!j1 || !j2 || !jogoEncerrado(j1) || !jogoEncerrado(j2)) continue;
      const r = await this.garantirJogoNaPosicao({
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        fase: faseSeguinte,
        posicao: k,
        a: j1.vencedorId!,
        b: j2.vencedorId!,
        existentes,
      });
      criados += r.criou;
      atualizados += r.atualizou;
    }
    return { criados, atualizados };
  }

  /**
   * Mata-mata progressivo: libera cada jogo assim que os dois lados estao definidos, para tocar o torneio
   * com quadra livre sem esperar a fase inteira. Chamado depois de cada placar (grupos e mata-mata).
   * Final e 3o lugar seguem esperando as duas semis. Super Campeonato fica de fora.
   */
  async liberarJogosProntos(params: { torneioId: string; categoriaId: string }) {
    if (await this.isSuperCampeonato({ categoriaId: params.categoriaId })) return { criados: 0, atualizados: 0 };
    const etapas = [
      await this.liberarQuartasPorGrupos(params),
      await this.liberarFaseSeguintePorPosicao({ ...params, fase: "OITAVAS" }),
      await this.liberarFaseSeguintePorPosicao({ ...params, fase: "QUARTAS" }),
    ];
    return {
      criados: etapas.reduce((s, e) => s + e.criados, 0),
      atualizados: etapas.reduce((s, e) => s + e.atualizados, 0),
    };
  }

  async gerarProximaFaseSeCompleta(params: { torneioId: string; categoriaId: string; faseAtual: Fase }) {
    if (params.faseAtual === "SEMI") {
      const r = await this.sincronizarFasesDecisivasDaSemi({ torneioId: params.torneioId, categoriaId: params.categoriaId });
      return { faseCriada: r.faseCriada ?? r.faseAtualizada, partidasCriadas: r.partidasCriadas };
    }

    const faseProxima = proximaFase(params.faseAtual);
    if (!faseProxima) return { faseCriada: null as any, partidasCriadas: 0 };

    const existentes = await db
      .select({ id: partidas.id })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, faseProxima)))
      .limit(1);
    if (existentes.length > 0) return { faseCriada: null as any, partidasCriadas: 0 };

    const calc = await this.calcularPairingsProximaFase(params);
    if (calc.pairings.length === 0) return { faseCriada: null as any, partidasCriadas: 0 };

    let partidasCriadas = 0;
    const base = Date.now();
    for (const [ordem, p] of calc.pairings.entries()) {
      await db.insert(partidas).values({
        // horario explicito guarda a ordem da chave (jogos vizinhos formam o proximo confronto)
        criadoEm: new Date(base + ordem),
        torneioId: params.torneioId,
        categoriaId: params.categoriaId,
        grupoId: null,
        equipeAId: p.a,
        equipeBId: p.b,
        fase: calc.faseProxima,
        status: "AGENDADA",
        placarA: 0,
        placarB: 0,
        atualizadoEm: new Date(),
      });
      partidasCriadas += 1;
    }

    return { faseCriada: calc.faseProxima, partidasCriadas };
  }

  async sincronizarChaveAposAtualizacaoResultado(params: { torneioId: string; categoriaId: string; faseAtual: Fase }) {
    if (params.faseAtual === "SEMI") {
      return this.sincronizarFasesDecisivasDaSemi({ torneioId: params.torneioId, categoriaId: params.categoriaId });
    }

    // chave com posicao: o jogo da fase seguinte nasce assim que os dois jogos que o alimentam terminam
    const jogosFase = await this.jogosDaFase({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: params.faseAtual });
    if (jogosFase.length > 0 && jogosFase.every((j) => j.posicaoChave != null)) {
      const r = await this.liberarJogosProntos({ torneioId: params.torneioId, categoriaId: params.categoriaId });
      const seguinte = proximaFase(params.faseAtual);
      return {
        faseCriada: (r.criados > 0 ? seguinte : null) as any,
        faseAtualizada: (r.atualizados > 0 ? seguinte : null) as any,
        partidasCriadas: r.criados,
        partidasAtualizadas: r.atualizados,
      };
    }

    const faseProxima = proximaFase(params.faseAtual);
    if (!faseProxima) return { faseCriada: null as any, faseAtualizada: null as any, partidasCriadas: 0, partidasAtualizadas: 0 };

    const existentes = await db
      .select({
        id: partidas.id,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
        fotoUrl: partidas.fotoUrl,
        arenaId: partidas.arenaId,
        quadra: partidas.quadra,
        dataHorario: partidas.dataHorario,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        criadoEm: partidas.criadoEm,
      })
      .from(partidas)
      .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, faseProxima)));

    if (existentes.length === 0) {
      const r = await this.gerarProximaFaseSeCompleta(params);
      return { faseCriada: r.faseCriada, faseAtualizada: null as any, partidasCriadas: r.partidasCriadas, partidasAtualizadas: 0 };
    }

    const calc = await this.calcularPairingsProximaFase(params);
    if (calc.pairings.length === 0) {
      return { faseCriada: null as any, faseAtualizada: null as any, partidasCriadas: 0, partidasAtualizadas: 0 };
    }

    await this.garantirSemResultados({ torneioId: params.torneioId, categoriaId: params.categoriaId, fase: faseProxima });
    await this.limparFasesPosteriores({ torneioId: params.torneioId, categoriaId: params.categoriaId, apos: faseProxima });

    if (existentes.length !== calc.pairings.length) {
      const urlsParaExcluir = existentes.map((row) => row.fotoUrl).filter((value): value is string => Boolean(value?.trim()));
      await db.transaction(async (tx) => {
        await tx
          .delete(partidas)
          .where(and(eq(partidas.torneioId, params.torneioId), eq(partidas.categoriaId, params.categoriaId), eq(partidas.fase, faseProxima)));

        const base = Date.now();
        for (const [ordem, p] of calc.pairings.entries()) {
          await tx.insert(partidas).values({
            torneioId: params.torneioId,
            categoriaId: params.categoriaId,
            grupoId: null,
            equipeAId: p.a,
            equipeBId: p.b,
            fase: faseProxima,
            status: "AGENDADA",
            placarA: 0,
            placarB: 0,
            // dentro da transacao o now() e o mesmo: horario explicito guarda a ordem da chave
            criadoEm: new Date(base + ordem),
            atualizadoEm: new Date(),
          });
        }
      });

      await Promise.all(urlsParaExcluir.map((url) => excluirCardPartidaDoGcs(url)));

      return {
        faseCriada: null as any,
        faseAtualizada: faseProxima,
        partidasCriadas: 0,
        partidasAtualizadas: calc.pairings.length,
      };
    }

    const sorted = existentes.slice().sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime() || a.id.localeCompare(b.id));
    let partidasAtualizadas = 0;
    for (let i = 0; i < sorted.length; i++) {
      const p = calc.pairings[i];
      const atual = sorted[i];
      const deveInvalidarCard = deveInvalidarCardPartida(atual, {
        dataHorario: atual.dataHorario,
        arenaId: atual.arenaId,
        quadra: atual.quadra,
        equipeAId: p.a,
        equipeBId: p.b,
      });
      await db
        .update(partidas)
        .set({
          equipeAId: p.a,
          equipeBId: p.b,
          placarA: 0,
          placarB: 0,
          vencedorId: null,
          detalhesPlacar: null as any,
          status: "AGENDADA",
          finalizadoEm: null,
          ...(deveInvalidarCard ? { fotoUrl: null } : {}),
          atualizadoEm: new Date(),
        })
        .where(eq(partidas.id, atual.id));
      if (deveInvalidarCard) {
        await excluirCardPartidaDoGcs(atual.fotoUrl);
      }
      partidasAtualizadas += 1;
    }

    return { faseCriada: null as any, faseAtualizada: faseProxima, partidasCriadas: 0, partidasAtualizadas };
  }
}

export const mataMataService = new MataMataService();
