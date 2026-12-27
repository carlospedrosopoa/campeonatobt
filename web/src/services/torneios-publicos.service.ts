import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { categorias, esportes, inscricoes, ligaEtapas, partidas, torneios } from "@/db/schema";
import { diasDaEtapa, semDataDefinida } from "@/lib/etapas-liga";
import { logosDaLiga, urlFundoLiga } from "@/services/card-liga.service";
import { OCUPAM_VAGA } from "@/services/vagas.service";

export type SituacaoTorneio = "INSCRICOES" | "ANDAMENTO" | "EM_BREVE" | "ENCERRADO";

export type TorneioPublico = {
  id: string;
  nome: string;
  slug: string;
  dataInicio: string;
  dataFim: string;
  /** a arena ainda nao definiu o dia: so o mes de dataInicio vale */
  semData: boolean;
  /** etapa da Liga: dias com jogos, pelas categorias */
  dias: string[] | null;
  local: string;
  esporte: string | null;
  bannerUrl: string | null;
  situacao: SituacaoTorneio;
  cancelado: boolean;
  /** passou da data prevista e continua com jogos */
  prorrogado: boolean;
  categorias: number;
  /** vagas livres nas categorias com inscricao aberta; null quando alguma nao tem limite */
  vagas: number | null;
  /** lotado, ainda recebe inscricao na fila (so com cobranca pelo Play e prazo de vaga) */
  listaEspera: boolean;
  jogosDisputados: number;
};

/** Passada a data final, o torneio ainda conta como em andamento se teve jogo nos ultimos dias. */
const DIAS_SEM_JOGO = 10;

function dataSaoPaulo(d: Date) {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/**
 * Situacao para o publico. Parte do status, mas confere datas e jogos: muito torneio termina
 * sem que o organizador mude o status, e campeonatos longos passam da data final prevista.
 * Null: rascunho com data vencida, que nao tem o que mostrar.
 */
export function situacaoDoTorneio(t: {
  status: string;
  dataInicio: string;
  dataFim: string;
  categoriasAbertas: number;
  ultimoJogo: string | null;
  hoje: string;
  limiteSemJogo: string;
}): SituacaoTorneio | null {
  if (t.status === "FINALIZADO" || t.status === "CANCELADO") return "ENCERRADO";
  const noPrazo = t.dataFim >= t.hoje;
  if (t.status === "RASCUNHO") return noPrazo ? "EM_BREVE" : null;
  const ativo = noPrazo || (t.ultimoJogo !== null && t.ultimoJogo >= t.limiteSemJogo);
  if (!ativo) return "ENCERRADO";
  if (t.status === "EM_ANDAMENTO") return "ANDAMENTO";
  // ABERTO: a categoria recebe inscricao ate os jogos serem gerados, como no app do atleta
  if (noPrazo && t.categoriasAbertas > 0) return "INSCRICOES";
  return t.dataInicio > t.hoje ? "EM_BREVE" : "ANDAMENTO";
}

/** Todos os torneios visiveis, ja classificados e na ordem de exibicao de cada situacao. */
export async function listarTorneiosPublicos(): Promise<TorneioPublico[]> {
  const linhas = await db
    .select({
      id: torneios.id,
      nome: torneios.nome,
      slug: torneios.slug,
      dataInicio: torneios.dataInicio,
      dataFim: torneios.dataFim,
      local: torneios.local,
      status: torneios.status,
      bannerUrl: torneios.bannerUrl,
      esporte: esportes.nome,
      cobrancaPor: torneios.cobrancaPor,
      vagaPrazoHoras: torneios.vagaPrazoHoras,
      etapaId: ligaEtapas.id,
      dataProvisoria: ligaEtapas.dataProvisoria,
    })
    .from(torneios)
    .leftJoin(esportes, eq(torneios.esporteId, esportes.id))
    .leftJoin(ligaEtapas, eq(ligaEtapas.torneioId, torneios.id))
    .where(eq(torneios.oculto, false))
    .orderBy(desc(torneios.dataInicio), desc(torneios.criadoEm));
  if (!linhas.length) return [];

  const ids = linhas.map((l) => l.id);
  const [cats, jogos, inscritos, daLiga] = await Promise.all([
    db.select({ id: categorias.id, torneioId: categorias.torneioId, vagas: categorias.vagasMaximas, dataHorario: categorias.dataHorario }).from(categorias).where(inArray(categorias.torneioId, ids)),
    db
      .select({
        categoriaId: partidas.categoriaId,
        disputados: sql<number>`count(*) filter (where ${partidas.status} in ('FINALIZADA', 'WO'))::int`,
        ultimo: sql<string | null>`to_char(greatest(max(${partidas.dataHorario}), max(${partidas.finalizadoEm})), 'YYYY-MM-DD')`,
      })
      .from(partidas)
      .where(inArray(partidas.torneioId, ids))
      .groupBy(partidas.categoriaId),
    db
      .select({ categoriaId: inscricoes.categoriaId, total: sql<number>`count(*)::int` })
      .from(inscricoes)
      .where(and(inArray(inscricoes.torneioId, ids), inArray(inscricoes.status, OCUPAM_VAGA)))
      .groupBy(inscricoes.categoriaId),
    logosDaLiga(linhas.filter((l) => !l.bannerUrl).map((l) => l.id)),
  ]);

  const jogosPorCategoria = new Map(jogos.map((j) => [j.categoriaId, j]));
  const inscritosPorCategoria = new Map(inscritos.map((i) => [i.categoriaId, i.total]));
  const hoje = dataSaoPaulo(new Date());
  const limiteSemJogo = dataSaoPaulo(new Date(Date.now() - DIAS_SEM_JOGO * 86_400_000));

  const lista = linhas.flatMap((l): TorneioPublico[] => {
    const minhas = cats.filter((c) => c.torneioId === l.id);
    const abertas = minhas.filter((c) => !jogosPorCategoria.has(c.id));
    const meusJogos = minhas.flatMap((c) => jogosPorCategoria.get(c.id) ?? []);
    const ultimoJogo = meusJogos.reduce<string | null>((m, j) => (j.ultimo && (!m || j.ultimo > m) ? j.ultimo : m), null);
    const semData = semDataDefinida(l);
    const dias = l.etapaId && !semData ? diasDaEtapa(minhas.map((c) => c.dataHorario), l.dataInicio) : null;
    // no cadastro, o inicio pode estar depois do fim
    const datas = [...(dias ?? []), l.dataInicio, l.dataFim].sort();
    const [dataInicio, dataFim] = [datas[0], datas[datas.length - 1]];
    const situacao = situacaoDoTorneio({ ...l, dataInicio, dataFim, categoriasAbertas: abertas.length, ultimoJogo, hoje, limiteSemJogo });
    if (!situacao) return [];
    return [
      {
        id: l.id,
        nome: l.nome.trim(),
        slug: l.slug,
        dataInicio,
        dataFim,
        semData,
        dias,
        local: l.local.trim(),
        esporte: l.esporte,
        // etapa da Liga sem banner enviado: capa desenhada pelo sistema
        bannerUrl: l.bannerUrl || (daLiga.has(l.id) ? `${urlFundoLiga(l.slug)}?tipo=capa` : null),
        situacao,
        cancelado: l.status === "CANCELADO",
        prorrogado: situacao === "ANDAMENTO" && dataFim < hoje,
        categorias: minhas.length,
        vagas: abertas.some((c) => c.vagas === null)
          ? null
          : abertas.reduce((s, c) => s + Math.max(0, (c.vagas ?? 0) - (inscritosPorCategoria.get(c.id) ?? 0)), 0),
        listaEspera: l.cobrancaPor === "PLAY" && l.vagaPrazoHoras !== null,
        jogosDisputados: meusJogos.reduce((s, j) => s + j.disputados, 0),
      },
    ];
  });

  // o que vem pela frente: o mais proximo primeiro; o resto ja esta do mais recente para o mais antigo
  const futuros = lista
    .filter((t) => t.situacao === "INSCRICOES" || t.situacao === "EM_BREVE")
    .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
  return [...futuros, ...lista.filter((t) => t.situacao === "ANDAMENTO" || t.situacao === "ENCERRADO")];
}
