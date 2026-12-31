import { calcularResultadoPartida, isRegrasVoleiSets, type RegrasPartidaConfig, type RegrasPartidaSets } from "@/lib/regras-partida";

/** Playpites: palpites gratuitos nos jogos. Regras de pontuacao, sem banco (services/playpites.service.ts usa). */

export const PONTOS_PLAYPITES = { vencedor: 10, placar: 10, zebra: 5 } as const;

/** Zebra: a dupla vencedora teve menos de 30% dos palpites, num jogo com pelo menos 5 palpites. */
const ZEBRA_ABAIXO_DE = 0.3;
const ZEBRA_MIN_PALPITES = 5;

export type SituacaoPalpite = "ABERTO" | "AGUARDANDO" | "ACERTOU" | "ERROU" | "ANULADO";

export type JogoPlaypites = {
  status: string;
  equipeAId: string;
  equipeBId: string;
  vencedorId: string | null;
  placarA: number | null;
  placarB: number | null;
  detalhesPlacar: { a: number; b: number }[] | null;
  chamadoEm: Date | null;
  iniciadoEm: Date | null;
};

export type PalpiteGuardado = {
  equipeVencedoraId: string;
  equipePerdedoraId: string;
  placarVencedora: number | null;
  placarPerdedora: number | null;
};

/** O jogo ainda recebe palpites: ninguem foi chamado para a quadra nem existe resultado. */
export function jogoAberto(jogo: JogoPlaypites) {
  return jogo.status === "AGENDADA" && !jogo.chamadoEm && !jogo.iniciadoEm && !jogo.vencedorId;
}

/** O palpite vale para o confronto atual (se uma dupla foi trocada depois, nao vale mais). */
export function palpiteDoConfronto(palpite: PalpiteGuardado, jogo: Pick<JogoPlaypites, "equipeAId" | "equipeBId">) {
  const { equipeVencedoraId: v, equipePerdedoraId: p } = palpite;
  return (v === jogo.equipeAId && p === jogo.equipeBId) || (v === jogo.equipeBId && p === jogo.equipeAId);
}

/** Placar final do lado do vencedor: games no jogo de 1 set, sets nos jogos de mais sets. */
export function placarFinal(jogo: JogoPlaypites): { vencedora: number; perdedora: number } | null {
  if (!jogo.vencedorId) return null;
  const detalhes = Array.isArray(jogo.detalhesPlacar) ? jogo.detalhesPlacar : [];
  const [a, b] = detalhes.length === 1 ? [detalhes[0].a, detalhes[0].b] : [jogo.placarA ?? 0, jogo.placarB ?? 0];
  return jogo.vencedorId === jogo.equipeAId ? { vencedora: a, perdedora: b } : { vencedora: b, perdedora: a };
}

export type Avaliacao = { situacao: SituacaoPalpite; pontos: number; placarExato: boolean; zebra: boolean };

/**
 * Pontos de um palpite. Sempre recalculado a partir do jogo: placar corrigido ou cancelado muda os pontos sozinho.
 * `torcida`: palpites validos do jogo por dupla.
 */
export function avaliarPalpite(palpite: PalpiteGuardado, jogo: JogoPlaypites, torcida: Map<string, number>): Avaliacao {
  const sem = (situacao: SituacaoPalpite): Avaliacao => ({ situacao, pontos: 0, placarExato: false, zebra: false });
  if (!palpiteDoConfronto(palpite, jogo) || jogo.status === "CANCELADA" || jogo.status === "WO") return sem("ANULADO");
  if (jogoAberto(jogo)) return sem("ABERTO");
  if (jogo.status !== "FINALIZADA" || !jogo.vencedorId) return sem("AGUARDANDO");
  // placar lancado sem o jogo passar pela chamada: o palpite nao fechou na hora certa, entao nao vale
  if (!jogo.chamadoEm && !jogo.iniciadoEm) return sem("ANULADO");
  if (palpite.equipeVencedoraId !== jogo.vencedorId) return sem("ERROU");

  const final = placarFinal(jogo)!;
  const placarExato = palpite.placarVencedora === final.vencedora && palpite.placarPerdedora === final.perdedora;
  const total = Array.from(torcida.values()).reduce((s, n) => s + n, 0);
  const zebra = total >= ZEBRA_MIN_PALPITES && (torcida.get(jogo.vencedorId) ?? 0) / total < ZEBRA_ABAIXO_DE;
  return {
    situacao: "ACERTOU",
    pontos: PONTOS_PLAYPITES.vencedor + (placarExato ? PONTOS_PLAYPITES.placar : 0) + (zebra ? PONTOS_PLAYPITES.zebra : 0),
    placarExato,
    zebra,
  };
}

export type OpcoesPlacar = { unidade: "games" | "sets"; opcoes: { vencedora: number; perdedora: number }[] };

/** Placares possiveis pela regra do jogo, da vitoria mais facil para a mais apertada. Vazio = so o vencedor. */
export function opcoesDePlacar(regras: RegrasPartidaConfig | RegrasPartidaSets): OpcoesPlacar {
  if (regras.melhorDe > 1) {
    const sets = Math.ceil(regras.melhorDe / 2);
    return { unidade: "sets", opcoes: Array.from({ length: sets }, (_, perdedora) => ({ vencedora: sets, perdedora })) };
  }
  // volei de set unico: placares demais para escolher
  if (isRegrasVoleiSets(regras)) return { unidade: "games", opcoes: [] };

  const opcoes: OpcoesPlacar["opcoes"] = [];
  const maximo = Math.max(8, regras.somaGames ?? 0);
  for (let vencedora = 1; vencedora <= maximo; vencedora++) {
    for (let perdedora = 0; perdedora < vencedora; perdedora++) {
      try {
        const r = calcularResultadoPartida({
          regras,
          equipeAId: "A",
          equipeBId: "B",
          detalhesPlacar: [{ set: 1, a: vencedora, b: perdedora, tbA: 99, tbB: 0 }],
        });
        const [s] = r.detalhesPlacar;
        if (r.vencedorId === "A" && s.a === vencedora && s.b === perdedora) opcoes.push({ vencedora, perdedora });
      } catch {
        // placar que a regra nao aceita
      }
    }
  }
  return { unidade: "games", opcoes: opcoes.sort((x, y) => y.vencedora - y.perdedora - (x.vencedora - x.perdedora)) };
}

export type LinhaRanking = {
  posicao: number;
  usuarioId: string;
  pontos: number;
  acertos: number;
  placares: number;
  zebras: number;
  /** palpites em jogos ja encerrados e validos */
  avaliados: number;
};

/** Ranking por pontos; empate: mais placares exatos, depois mais acertos. Tudo igual divide a posicao. */
export function montarRanking(avaliacoes: { usuarioId: string; avaliacao: Avaliacao }[]): LinhaRanking[] {
  const porUsuario = new Map<string, LinhaRanking>();
  for (const { usuarioId, avaliacao: a } of avaliacoes) {
    if (a.situacao !== "ACERTOU" && a.situacao !== "ERROU") continue;
    const l = porUsuario.get(usuarioId) ?? { posicao: 0, usuarioId, pontos: 0, acertos: 0, placares: 0, zebras: 0, avaliados: 0 };
    l.avaliados += 1;
    l.pontos += a.pontos;
    if (a.situacao === "ACERTOU") l.acertos += 1;
    if (a.placarExato) l.placares += 1;
    if (a.zebra) l.zebras += 1;
    porUsuario.set(usuarioId, l);
  }
  const comparar = (a: LinhaRanking, b: LinhaRanking) => b.pontos - a.pontos || b.placares - a.placares || b.acertos - a.acertos;
  const linhas = Array.from(porUsuario.values()).sort(comparar);
  linhas.forEach((l, i) => {
    l.posicao = i > 0 && comparar(linhas[i - 1], l) === 0 ? linhas[i - 1].posicao : i + 1;
  });
  return linhas;
}
