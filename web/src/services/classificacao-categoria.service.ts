import { db } from "@/db";
import { categorias, grupoEquipes, grupos, partidas, torneios } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { obterIgnoreSuperTieMin } from "@/lib/regras-partida";
import { categoriaConfigService } from "@/services/categoria-config.service";
import { criteriosDesempateGrupo } from "@/lib/criterios-desempate";
import { equipesDisplayService } from "@/services/equipes-display.service";

type MatchRow = {
  id: string;
  grupoId: string | null;
  equipeAId: string;
  equipeBId: string;
  status: "AGENDADA" | "EM_ANDAMENTO" | "FINALIZADA" | "WO" | "CANCELADA";
  vencedorId: string | null;
  placarA: number | null;
  placarB: number | null;
  detalhesPlacar: { set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[] | null;
};

type TeamStats = {
  equipeId: string;
  pontos: number;
  jogosJogados: number;
  jogosVencidos: number;
  jogosPerdidos: number;
  gamesPro: number;
  gamesContra: number;
  saldoGames: number;
};

type CriterioDesempate = "PONTOS" | "CONFRONTO_DIRETO" | "SALDO_GAMES" | "GAMES_PRO" | "VITORIAS" | "SETS_PRO" | "SORTEIO";

type TeamClassificacao = {
  equipeId: string;
  equipeNome: string;
  pontos: number;
  jogosJogados: number;
  jogosVencidos: number;
  jogosPerdidos: number;
  saldoGames: number;
  gamesPro: number;
  gamesContra: number;
  setsPro: number;
};

function computeGames(det: MatchRow["detalhesPlacar"], opts?: { ignoreSuperTieMin?: number | null }) {
  if (!det || det.length === 0) return null;
  let a = 0;
  let b = 0;
  for (const s of det) {
    const ignoreMin = opts?.ignoreSuperTieMin ?? null;
    if (ignoreMin && s?.tiebreak) {
      const max = Math.max(Number(s.a) || 0, Number(s.b) || 0);
      if (max >= ignoreMin) continue;
    }
    a += Number(s.a) || 0;
    b += Number(s.b) || 0;
  }
  return { a, b };
}

function resolveWinner(m: MatchRow) {
  if (m.vencedorId) return m.vencedorId;
  if (m.status !== "FINALIZADA" && m.status !== "WO") return null;
  const a = m.placarA ?? 0;
  const b = m.placarB ?? 0;
  if (a === b) return null;
  return a > b ? m.equipeAId : m.equipeBId;
}

function ordenarEquipesPorCriterios(params: {
  equipes: TeamClassificacao[];
  criterios: CriterioDesempate[];
  grupoId: string;
  headToHeadWinner: (grupoId: string, a: string, b: string) => string | null;
}) {
  const { equipes, criterios, grupoId, headToHeadWinner } = params;

  const ordenarRecursivo = (lista: TeamClassificacao[], criteriosRestantes: CriterioDesempate[]): TeamClassificacao[] => {
    if (lista.length <= 1) return lista.slice();
    if (criteriosRestantes.length === 0) {
      return lista.slice().sort((a, b) => a.equipeId.localeCompare(b.equipeId));
    }

    const [criterioAtual, ...proximos] = criteriosRestantes;

    if (criterioAtual === "CONFRONTO_DIRETO") {
      if (lista.length === 2) {
        const [a, b] = lista;
        const vencedor = headToHeadWinner(grupoId, a.equipeId, b.equipeId);
        if (vencedor === a.equipeId) return [a, b];
        if (vencedor === b.equipeId) return [b, a];
        return ordenarRecursivo(lista, proximos);
      }
      // 3 ou mais empatados: vitorias nos jogos entre eles (mini-tabela)
      const vitoriasEntreSi = new Map<string, number>();
      for (const x of lista) {
        let v = 0;
        for (const y of lista) if (x !== y && headToHeadWinner(grupoId, x.equipeId, y.equipeId) === x.equipeId) v += 1;
        vitoriasEntreSi.set(x.equipeId, v);
      }
      return separarPorValor(lista, (e) => vitoriasEntreSi.get(e.equipeId) ?? 0, proximos);
    }

    if (criterioAtual === "SORTEIO") {
      return lista.slice().sort((a, b) => a.equipeId.localeCompare(b.equipeId));
    }

    const valorDoCriterio = (equipe: TeamClassificacao) => {
      if (criterioAtual === "PONTOS") return equipe.pontos ?? 0;
      if (criterioAtual === "VITORIAS") return equipe.jogosVencidos ?? 0;
      if (criterioAtual === "SALDO_GAMES") return equipe.saldoGames ?? 0;
      if (criterioAtual === "SETS_PRO") return equipe.setsPro ?? 0;
      if (criterioAtual === "GAMES_PRO") return equipe.gamesPro ?? 0;
      return 0;
    };

    return separarPorValor(lista, valorDoCriterio, proximos);
  };

  // separa pelo valor do criterio; quem continua empatado num bloco menor recomeca os criterios,
  // assim o confronto direto vale entre os 2 que sobraram de um empate triplo
  const separarPorValor = (
    lista: TeamClassificacao[],
    valor: (e: TeamClassificacao) => number,
    proximos: CriterioDesempate[],
  ): TeamClassificacao[] => {
    const gruposPorValor = new Map<number, TeamClassificacao[]>();
    for (const equipe of lista) {
      const v = valor(equipe);
      const atuais = gruposPorValor.get(v) ?? [];
      atuais.push(equipe);
      gruposPorValor.set(v, atuais);
    }
    return Array.from(gruposPorValor.entries())
      .sort((a, b) => b[0] - a[0])
      .flatMap(([, empatados]) => ordenarRecursivo(empatados, empatados.length < lista.length ? criterios : proximos));
  };

  return ordenarRecursivo(equipes, criterios);
}

export class ClassificacaoCategoriaService {
  async recalcularPorCategoria(categoriaId: string) {
    const config = await categoriaConfigService.obterOuDefault(categoriaId);
    const torneioRow = await db
      .select({ superCampeonato: torneios.superCampeonato, superCampeonatoFormato: torneios.superCampeonatoFormato })
      .from(categorias)
      .innerJoin(torneios, eq(categorias.torneioId, torneios.id))
      .where(eq(categorias.id, categoriaId))
      .limit(1);
    const superCampeonato = torneioRow[0]?.superCampeonato ?? false;
    const superCampeonatoFormato = torneioRow[0]?.superCampeonatoFormato ?? "2_SET_SUPER_TIE";
    const ignoreSuperTieMin = obterIgnoreSuperTieMin({
      regras: config.regrasPartida,
      superCampeonato,
      superCampeonatoFormato,
    });

    const gruposRows = await db.select({ id: grupos.id }).from(grupos).where(eq(grupos.categoriaId, categoriaId));
    const grupoIds = gruposRows.map((g) => g.id);
    if (grupoIds.length === 0) {
      return { gruposAtualizados: 0 };
    }

    const equipesRows = await db
      .select({ id: grupoEquipes.id, grupoId: grupoEquipes.grupoId, equipeId: grupoEquipes.equipeId })
      .from(grupoEquipes)
      .where(inArray(grupoEquipes.grupoId, grupoIds));

    const stats = new Map<string, TeamStats>();
    for (const e of equipesRows) {
      const key = `${e.grupoId}:${e.equipeId}`;
      stats.set(key, {
        equipeId: e.equipeId,
        pontos: 0,
        jogosJogados: 0,
        jogosVencidos: 0,
        jogosPerdidos: 0,
        gamesPro: 0,
        gamesContra: 0,
        saldoGames: 0,
      });
    }

    const jogos = (await db
      .select({
        id: partidas.id,
        grupoId: partidas.grupoId,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
      })
      .from(partidas)
      .where(and(inArray(partidas.grupoId, grupoIds), eq(partidas.fase, "GRUPOS")))) as unknown as MatchRow[];

    for (const m of jogos) {
      if (!m.grupoId) continue;
      if (m.status !== "FINALIZADA" && m.status !== "WO") continue;

      const keyA = `${m.grupoId}:${m.equipeAId}`;
      const keyB = `${m.grupoId}:${m.equipeBId}`;
      const a = stats.get(keyA);
      const b = stats.get(keyB);
      if (!a || !b) continue;

      a.jogosJogados += 1;
      b.jogosJogados += 1;

      const games = computeGames(m.detalhesPlacar, { ignoreSuperTieMin });
      if (games) {
        a.gamesPro += games.a;
        a.gamesContra += games.b;
        b.gamesPro += games.b;
        b.gamesContra += games.a;
        a.saldoGames = a.gamesPro - a.gamesContra;
        b.saldoGames = b.gamesPro - b.gamesContra;
      }

      const winner = resolveWinner(m);
      const setsA = m.placarA ?? 0;
      const setsB = m.placarB ?? 0;

      let pontosVencedor = 1;
      let pontosPerdedor = 0;
      const pontosVencedorWO = superCampeonato ? 3 : 1;

      if (superCampeonato) {
        if (superCampeonatoFormato === "1_SET") {
          // Verifica se o set único foi decidido em tiebreak
          const detalhes = m.detalhesPlacar;
          const teveTiebreak = detalhes && detalhes.length > 0 && !!detalhes[0].tiebreak;
          if (teveTiebreak) {
            pontosVencedor = 2;
            pontosPerdedor = 1;
          } else {
            pontosVencedor = 3;
            pontosPerdedor = 0;
          }
        } else {
          // Formato 2_SET_SUPER_TIE (padrão)
          const setsMax = Math.max(setsA, setsB);
          const setsMin = Math.min(setsA, setsB);
          pontosVencedor = setsMax === 2 && setsMin === 1 ? 2 : 3;
          pontosPerdedor = setsMax === 2 && setsMin === 1 ? 1 : 0;
        }
      }

      if (winner === m.equipeAId) {
        a.jogosVencidos += 1;
        b.jogosPerdidos += 1;
        a.pontos += m.status === "WO" ? pontosVencedorWO : pontosVencedor;
        b.pontos += m.status === "WO" ? 0 : pontosPerdedor;
      } else if (winner === m.equipeBId) {
        b.jogosVencidos += 1;
        a.jogosPerdidos += 1;
        b.pontos += m.status === "WO" ? pontosVencedorWO : pontosVencedor;
        a.pontos += m.status === "WO" ? 0 : pontosPerdedor;
      }
    }

    await db.transaction(async (tx) => {
      for (const e of equipesRows) {
        const key = `${e.grupoId}:${e.equipeId}`;
        const s = stats.get(key);
        if (!s) continue;
        await tx
          .update(grupoEquipes)
          .set({
            pontos: s.pontos,
            jogosJogados: s.jogosJogados,
            jogosVencidos: s.jogosVencidos,
            jogosPerdidos: s.jogosPerdidos,
            saldoGames: s.saldoGames,
          })
          .where(eq(grupoEquipes.id, e.id));
      }
    });

    return { gruposAtualizados: grupoIds.length };
  }

  async obterClassificacao(categoriaId: string) {
    const config = await categoriaConfigService.obterOuDefault(categoriaId);
    const torneioRow = await db
      .select({ superCampeonato: torneios.superCampeonato, superCampeonatoFormato: torneios.superCampeonatoFormato })
      .from(categorias)
      .innerJoin(torneios, eq(categorias.torneioId, torneios.id))
      .where(eq(categorias.id, categoriaId))
      .limit(1);
    const superCampeonato = torneioRow[0]?.superCampeonato ?? false;
    const superCampeonatoFormato = torneioRow[0]?.superCampeonatoFormato ?? "2_SET_SUPER_TIE";

    // mesma lista mostrada aos atletas em "Criterios de desempate"
    const desempate: CriterioDesempate[] = criteriosDesempateGrupo(superCampeonato);

    const ignoreSuperTieMin = obterIgnoreSuperTieMin({
      regras: config.regrasPartida,
      superCampeonato,
      superCampeonatoFormato,
    });

    const gruposRows = await db.select({ id: grupos.id, nome: grupos.nome }).from(grupos).where(eq(grupos.categoriaId, categoriaId));
    const grupoIds = gruposRows.map((g) => g.id);
    if (grupoIds.length === 0) return [];

    type EquipeRowComCabeca = {
      grupoId: string;
      equipeId: string;
      pontos: number | null;
      jogosJogados: number | null;
      jogosVencidos: number | null;
      jogosPerdidos: number | null;
      saldoGames: number | null;
      cabecaChave: boolean | null;
    };
    let equipesRows: EquipeRowComCabeca[];
    try {
      equipesRows = (await db
        .select({
          grupoId: grupoEquipes.grupoId,
          equipeId: grupoEquipes.equipeId,
          pontos: grupoEquipes.pontos,
          jogosJogados: grupoEquipes.jogosJogados,
          jogosVencidos: grupoEquipes.jogosVencidos,
          jogosPerdidos: grupoEquipes.jogosPerdidos,
          saldoGames: grupoEquipes.saldoGames,
          cabecaChave: grupoEquipes.cabecaChave,
        })
        .from(grupoEquipes)
        .where(inArray(grupoEquipes.grupoId, grupoIds))) as EquipeRowComCabeca[];
    } catch (e: any) {
      const msg = String(e?.message ?? e ?? "");
      if (!/cabeca_chave/i.test(msg)) throw e;
      const rows = (await db
        .select({
          grupoId: grupoEquipes.grupoId,
          equipeId: grupoEquipes.equipeId,
          pontos: grupoEquipes.pontos,
          jogosJogados: grupoEquipes.jogosJogados,
          jogosVencidos: grupoEquipes.jogosVencidos,
          jogosPerdidos: grupoEquipes.jogosPerdidos,
          saldoGames: grupoEquipes.saldoGames,
        })
        .from(grupoEquipes)
        .where(inArray(grupoEquipes.grupoId, grupoIds))) as Omit<EquipeRowComCabeca, "cabecaChave">[];
      equipesRows = rows.map((r) => ({ ...r, cabecaChave: false }));
    }

    const jogos = (await db
      .select({
        id: partidas.id,
        grupoId: partidas.grupoId,
        equipeAId: partidas.equipeAId,
        equipeBId: partidas.equipeBId,
        status: partidas.status,
        vencedorId: partidas.vencedorId,
        placarA: partidas.placarA,
        placarB: partidas.placarB,
        detalhesPlacar: partidas.detalhesPlacar,
      })
      .from(partidas)
      .where(and(inArray(partidas.grupoId, grupoIds), eq(partidas.fase, "GRUPOS")))) as unknown as MatchRow[];

    const gamesPorEquipe = new Map<string, { pro: number; contra: number; setsPro: number }>();
    // jogo anulado conta como jogo da tabela (coluna J), mas sem pontos nem estatistica
    const anuladosPorEquipe = new Map<string, number>();
    for (const m of jogos) {
      if (!m.grupoId || m.status !== "CANCELADA") continue;
      for (const id of [m.equipeAId, m.equipeBId]) {
        const k = `${m.grupoId}:${id}`;
        anuladosPorEquipe.set(k, (anuladosPorEquipe.get(k) ?? 0) + 1);
      }
    }
    for (const m of jogos) {
      if (!m.grupoId) continue;
      if (m.status !== "FINALIZADA" && m.status !== "WO") continue;
      const games = computeGames(m.detalhesPlacar, { ignoreSuperTieMin });
      const keyA = `${m.grupoId}:${m.equipeAId}`;
      const keyB = `${m.grupoId}:${m.equipeBId}`;
      const a = gamesPorEquipe.get(keyA) ?? { pro: 0, contra: 0, setsPro: 0 };
      const b = gamesPorEquipe.get(keyB) ?? { pro: 0, contra: 0, setsPro: 0 };
      if (games) {
        a.pro += games.a;
        a.contra += games.b;
        b.pro += games.b;
        b.contra += games.a;
      }
      a.setsPro += Number(m.placarA ?? 0);
      b.setsPro += Number(m.placarB ?? 0);
      gamesPorEquipe.set(keyA, a);
      gamesPorEquipe.set(keyB, b);
    }

    const headToHeadWinner = (grupoId: string, a: string, b: string) => {
      const match = jogos.find(
        (m) =>
          m.grupoId === grupoId &&
          ((m.equipeAId === a && m.equipeBId === b) || (m.equipeAId === b && m.equipeBId === a)) &&
          (m.status === "FINALIZADA" || m.status === "WO")
      );
      if (!match) return null;
      return resolveWinner(match);
    };

    const byGrupo = new Map<string, { grupoId: string; grupoNome: string; equipes: any[] }>();
    for (const g of gruposRows) byGrupo.set(g.id, { grupoId: g.id, grupoNome: g.nome, equipes: [] });

    const equipeIds = Array.from(new Set(equipesRows.map((e) => e.equipeId)));
    const nomesEquipes = await equipesDisplayService.mapNomesEquipes(equipeIds, { categoriaId });

    for (const e of equipesRows) {
      const games = gamesPorEquipe.get(`${e.grupoId}:${e.equipeId}`) ?? { pro: 0, contra: 0, setsPro: 0 };
      byGrupo.get(e.grupoId)?.equipes.push({
        equipeId: e.equipeId,
        equipeNome: nomesEquipes.get(e.equipeId) ?? e.equipeId,
        pontos: e.pontos ?? 0,
        jogosJogados: e.jogosJogados ?? 0,
        jogosAnulados: anuladosPorEquipe.get(`${e.grupoId}:${e.equipeId}`) ?? 0,
        jogosVencidos: e.jogosVencidos ?? 0,
        jogosPerdidos: e.jogosPerdidos ?? 0,
        saldoGames: e.saldoGames ?? 0,
        gamesPro: games.pro,
        gamesContra: games.contra,
        setsPro: games.setsPro,
        cabecaChave: Boolean(e.cabecaChave),
      });
    }

    for (const g of byGrupo.values()) {
      g.equipes = ordenarEquipesPorCriterios({
        equipes: g.equipes as TeamClassificacao[],
        criterios: desempate,
        grupoId: g.grupoId,
        headToHeadWinner,
      });
    }

    return Array.from(byGrupo.values());
  }
}

export const classificacaoCategoriaService = new ClassificacaoCategoriaService();
