import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categoriaConfiguracoes, categorias, equipeIntegrantes, partidas, torneios, usuarios, type FaixaColocacao } from "@/db/schema";
import { FAIXAS } from "@/lib/faixas-colocacao";

export { FAIXAS, FAIXA_LABEL } from "@/lib/faixas-colocacao";

// quem perde o jogo desta fase termina nesta faixa (o 3o lugar, se houver, fica todo na faixa da semi)
const FAIXA_DO_PERDEDOR: Record<string, FaixaColocacao> = {
  FINAL: "VICE",
  TERCEIRO_LUGAR: "SEMI",
  SEMI: "SEMI",
  QUARTAS: "QUARTAS",
  OITAVAS: "OITAVAS",
};

export class ErroColocacao extends Error {}

export type ColocacaoEquipe = {
  equipeId: string;
  faixa: FaixaColocacao;
  atletas: { usuarioId: string; nome: string }[];
};

export type ColocacaoFinal = {
  torneioId: string;
  torneioNome: string;
  categoriaId: string;
  categoriaNome: string;
  genero: string;
  dataTorneio: string;
  equipes: ColocacaoEquipe[];
};

/** Sem jogo de FINAL: diz se o formato nao tem final ou se a categoria ainda nao chegou la. */
async function motivoSemFinal(categoriaId: string, categoria: string, temJogos: boolean) {
  const [linha] = await db
    .select({ config: categoriaConfiguracoes.config })
    .from(categoriaConfiguracoes)
    .where(eq(categoriaConfiguracoes.categoriaId, categoriaId))
    .limit(1);
  const c = (linha?.config ?? {}) as { formato?: string; fase2?: { habilitada?: boolean; temFinal?: boolean } };
  const formato = c.formato ?? "GRUPOS";
  const temFinal = formato === "MATA_MATA" || (formato === "GRUPOS" && c.fase2?.habilitada !== false && c.fase2?.temFinal !== false);
  if (!temFinal) return `${categoria}: o formato desta categoria não tem final. A pontuação por colocação só vale para categorias com mata-mata até a final.`;
  if (!temJogos) return `${categoria}: os jogos ainda não foram gerados. Os pontos podem ser lançados depois que a final terminar.`;
  return `${categoria}: a final ainda não foi definida. Os pontos podem ser lançados depois que ela terminar.`;
}

/**
 * Colocacao final por faixa numa categoria de grupos + mata-mata: campeao e vice saem da final,
 * cada dupla eliminada no mata-mata fica na faixa da fase em que caiu e quem nao passou dos grupos fica em GRUPOS.
 * So vale com a final encerrada; amistosos nao contam.
 */
export async function calcularColocacaoFinal(categoriaId: string): Promise<ColocacaoFinal> {
  const [cat] = await db
    .select({
      id: categorias.id,
      nome: categorias.nome,
      genero: categorias.genero,
      torneioId: torneios.id,
      torneioNome: torneios.nome,
      dataInicio: torneios.dataInicio,
    })
    .from(categorias)
    .innerJoin(torneios, eq(torneios.id, categorias.torneioId))
    .where(eq(categorias.id, categoriaId))
    .limit(1);
  if (!cat) throw new ErroColocacao("Categoria do torneio não encontrada");

  const jogos = await db
    .select({
      fase: partidas.fase,
      status: partidas.status,
      equipeAId: partidas.equipeAId,
      equipeBId: partidas.equipeBId,
      vencedorId: partidas.vencedorId,
    })
    .from(partidas)
    .where(and(eq(partidas.categoriaId, categoriaId), eq(partidas.amistoso, false)))
    .orderBy(asc(partidas.criadoEm));

  const encerrado = (j: (typeof jogos)[number]) => (j.status === "FINALIZADA" || j.status === "WO") && !!j.vencedorId;
  const final = jogos.find((j) => j.fase === "FINAL");
  if (!final) throw new ErroColocacao(await motivoSemFinal(categoriaId, cat.nome, jogos.length > 0));
  if (!encerrado(final)) throw new ErroColocacao(`${cat.nome}: a final ainda não terminou. Os pontos podem ser lançados depois dela.`);

  const faixaPorEquipe = new Map<string, FaixaColocacao>();
  const ordem = (f: FaixaColocacao) => FAIXAS.indexOf(f);
  const marcar = (equipeId: string, faixa: FaixaColocacao) => {
    const atual = faixaPorEquipe.get(equipeId);
    if (!atual || ordem(faixa) < ordem(atual)) faixaPorEquipe.set(equipeId, faixa);
  };

  for (const j of jogos) {
    marcar(j.equipeAId, "GRUPOS");
    marcar(j.equipeBId, "GRUPOS");
    const faixaPerdedor = FAIXA_DO_PERDEDOR[j.fase];
    if (!faixaPerdedor || !encerrado(j)) continue;
    const perdedor = j.vencedorId === j.equipeAId ? j.equipeBId : j.equipeAId;
    marcar(perdedor, faixaPerdedor);
    if (j.fase === "FINAL") marcar(j.vencedorId!, "CAMPEAO");
  }

  const equipeIds = Array.from(faixaPorEquipe.keys());
  const integrantes = equipeIds.length
    ? await db
        .select({ equipeId: equipeIntegrantes.equipeId, usuarioId: usuarios.id, nome: usuarios.nome })
        .from(equipeIntegrantes)
        .innerJoin(usuarios, eq(usuarios.id, equipeIntegrantes.usuarioId))
        .where(inArray(equipeIntegrantes.equipeId, equipeIds))
    : [];

  const equipes = equipeIds
    .map((equipeId) => ({
      equipeId,
      faixa: faixaPorEquipe.get(equipeId)!,
      atletas: integrantes.filter((i) => i.equipeId === equipeId).map(({ usuarioId, nome }) => ({ usuarioId, nome })),
    }))
    .sort((a, b) => ordem(a.faixa) - ordem(b.faixa) || (a.atletas[0]?.nome ?? "").localeCompare(b.atletas[0]?.nome ?? "", "pt-BR"));

  return {
    torneioId: cat.torneioId,
    torneioNome: cat.torneioNome,
    categoriaId: cat.id,
    categoriaNome: cat.nome,
    genero: cat.genero,
    dataTorneio: String(cat.dataInicio).slice(0, 10),
    equipes,
  };
}
