import type { FaixaColocacao } from "@/db/schema";
import { FAIXAS } from "@/lib/faixas-colocacao";

// classificacao dos rankings: a mesma conta vale no admin e na pagina publica da liga

export type Criterio = "temporada" | "entrada" | "permanente";

export type LancamentoRanking = {
  usuarioId: string;
  tipo: "INICIAL" | "MANUAL" | "TORNEIO";
  pontos: number;
  dataReferencia: string;
  torneioId: string | null;
  colocacao: FaixaColocacao | null;
};
export type AtletaRanking = { usuarioId: string; nome: string; permanente: number; entrada: number };

/** Lancamento conta no criterio? Entrada: a partir do inicio da janela; temporada: so as etapas dela. */
export function contaNo(criterio: Criterio, l: LancamentoRanking, inicioEntrada: string | null, etapas: Set<string>) {
  if (criterio === "entrada") return !inicioEntrada || l.dataReferencia >= inicioEntrada;
  if (criterio === "temporada") return !!l.torneioId && etapas.has(l.torneioId);
  return true;
}

/** Desempate pelos torneios que contam no criterio: melhor colocacao, numero de etapas e etapa mais recente. */
function desempateTorneios(lancamentos: LancamentoRanking[], usuarioId: string, conta: (l: LancamentoRanking) => boolean) {
  const torneios = lancamentos.filter((l) => l.usuarioId === usuarioId && l.tipo === "TORNEIO" && l.colocacao && conta(l));
  return {
    melhor: Math.min(FAIXAS.length, ...torneios.map((l) => FAIXAS.indexOf(l.colocacao!))),
    etapas: torneios.length,
    ultima: torneios.reduce((m, l) => (l.dataReferencia > m ? l.dataReferencia : m), ""),
  };
}

/**
 * Ordena pelo criterio; empate: melhor colocacao em torneio, mais etapas, etapa mais recente, o outro criterio, nome.
 * Empate em tudo (menos o nome) divide a posicao. Na temporada so entra quem jogou alguma etapa dela;
 * com `soComPontos`, em qualquer criterio so entra quem tem lancamento contando.
 */
export function classificar<A extends AtletaRanking>(
  categoria: { atletas: A[]; lancamentos: LancamentoRanking[]; inicioEntrada: string | null },
  criterio: Criterio,
  torneioIds: string[],
  opcoes?: { soComPontos?: boolean }
) {
  const { lancamentos, inicioEntrada } = categoria;
  const etapas = new Set(torneioIds);
  const conta = (l: LancamentoRanking) => contaNo(criterio, l, inicioEntrada, etapas);
  const outro: Criterio = criterio === "permanente" ? "entrada" : "permanente";
  const linhas = categoria.atletas
    .filter(
      (a) => (criterio !== "temporada" && !opcoes?.soComPontos) || lancamentos.some((l) => l.usuarioId === a.usuarioId && conta(l))
    )
    .map((a) => ({
      ...a,
      temporada: lancamentos
        .filter((l) => l.usuarioId === a.usuarioId && contaNo("temporada", l, null, etapas))
        .reduce((s, l) => s + l.pontos, 0),
      d: desempateTorneios(lancamentos, a.usuarioId, conta),
    }));
  const comparar = (a: (typeof linhas)[number], b: (typeof linhas)[number]) =>
    b[criterio] - a[criterio] ||
    a.d.melhor - b.d.melhor ||
    b.d.etapas - a.d.etapas ||
    b.d.ultima.localeCompare(a.d.ultima) ||
    b[outro] - a[outro];
  const ordenados = linhas.sort((a, b) => comparar(a, b) || a.nome.localeCompare(b.nome, "pt-BR"));
  let posicao = 0;
  return ordenados.map((a, i) => {
    const ant = ordenados[i - 1];
    if (!ant || comparar(ant, a) !== 0) posicao = i + 1;
    return { ...a, posicao };
  });
}
