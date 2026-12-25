import { and, asc, desc, eq, inArray, isNotNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { arenas, categorias, ligaEtapas, ligaTemporadas, ligas, torneios, type FaixaColocacao } from "@/db/schema";
import { FAIXA_LABEL } from "@/lib/faixas-colocacao";
import { diasDaEtapa, numerarEtapas, semDataDefinida } from "@/lib/etapas-liga";
import { classificar, contaNo, type Criterio } from "@/lib/ranking-classificacao";
import { arenasDoPlay } from "@/services/arenas-play.service";
import { detalharRanking } from "@/services/rankings.service";
import { torneioResultadosService } from "@/services/torneio-resultados.service";

export type SituacaoEtapa = "EM_BREVE" | "INSCRICOES" | "ACONTECENDO" | "ENCERRADA" | "CANCELADA";

export type EtapaPublica = {
  id: string;
  /** etapa da temporada: os torneios de cada nivel com o mesmo numero formam uma etapa */
  numero: number;
  nivel: string | null;
  data: string;
  /** dias com jogos, pelas categorias */
  dias: string[];
  /** a arena ainda nao definiu o dia: so o mes de `dias` vale */
  semData: boolean;
  arena: string;
  arenaLogoUrl: string | null;
  situacao: SituacaoEtapa;
  /** pagina do torneio; null enquanto ele nao pode ser aberto pelo publico */
  slug: string | null;
  modalidades: string[];
  podios: { categoria: string; campeao: string; vice: string }[];
};

export type LinhaRankingPublico = {
  posicao: number;
  nome: string;
  fotoUrl: string | null;
  pontos: number;
  etapas: number;
  historico: { titulo: string; colocacao: string | null; data: string; pontos: number }[];
};
export type CategoriaRankingPublico = {
  id: string;
  nome: string;
  temporadas: Record<string, LinhaRankingPublico[]>;
  entrada: LinhaRankingPublico[];
  permanente: LinhaRankingPublico[];
};
export type RankingPublico = {
  categorias: CategoriaRankingPublico[];
  temporadas: { id: string; nome: string }[];
  pontos: { faixa: string; pontos: number }[];
  janelaEtapas: number | null;
  janelaMeses: number;
};

const GENERO: Record<string, string> = { MASCULINO: "Masculino", FEMININO: "Feminino", MISTO: "Mista", LIVRE: "Livre" };
const ORDEM_GENERO = ["MASCULINO", "FEMININO", "MISTO", "LIVRE"];

/** Torneio oculto ou em rascunho aparece no calendario so como "em breve", sem link nem resultado. */
function situacaoEtapa(status: string, oculto: boolean): SituacaoEtapa {
  if (status === "CANCELADO") return "CANCELADA";
  if (oculto || status === "RASCUNHO") return "EM_BREVE";
  if (status === "ABERTO") return "INSCRICOES";
  return status === "FINALIZADO" ? "ENCERRADA" : "ACONTECENDO";
}

const torneioVisivel = and(eq(torneios.oculto, false), ne(torneios.status, "RASCUNHO"));

/** Ligas com a pagina publicada ou com pelo menos uma etapa visivel (antes disso, so pelo link de previa). */
export async function listarLigasPublicas() {
  return db
    .select({
      nome: ligas.nome,
      slug: ligas.slug,
      logoUrl: ligas.logoUrl,
    })
    .from(ligas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.ligaId, ligas.id))
    .innerJoin(ligaEtapas, eq(ligaEtapas.temporadaId, ligaTemporadas.id))
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(or(eq(ligas.publicada, true), torneioVisivel))
    .groupBy(ligas.id)
    .orderBy(asc(ligas.nome));
}

/** Liga em que o torneio e etapa (para o link na pagina do torneio). */
export async function ligaDoTorneio(torneioId: string) {
  const [l] = await db
    .select({ nome: ligas.nome, slug: ligas.slug })
    .from(ligaEtapas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId))
    .innerJoin(ligas, eq(ligas.id, ligaTemporadas.ligaId))
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(and(eq(ligaEtapas.torneioId, torneioId), torneioVisivel))
    .limit(1);
  return l ?? null;
}

/** Sem publicar a pagina e com todas as etapas ocultas ou em rascunho, so abre com a chave do link de previa (o id da liga). */
export async function buscarLigaPublica(slug: string, chavePrevia?: string) {
  const [liga] = await db.select().from(ligas).where(eq(ligas.slug, slug)).limit(1);
  if (!liga) return null;

  const linhas = await db
    .select({
      temporadaId: ligaTemporadas.id,
      temporada: ligaTemporadas.nome,
      id: ligaEtapas.id,
      nivel: ligaEtapas.nivel,
      torneioId: torneios.id,
      slug: torneios.slug,
      data: torneios.dataInicio,
      dataProvisoria: ligaEtapas.dataProvisoria,
      local: torneios.local,
      logoUrl: torneios.logoUrl,
      status: torneios.status,
      oculto: torneios.oculto,
      sede: torneios.pointIdSede,
      atletaInformaPlacar: torneios.capitaesGerenciamJogos,
      cobrancaPor: torneios.cobrancaPor,
      vagaPrazoHoras: torneios.vagaPrazoHoras,
    })
    .from(ligaTemporadas)
    .innerJoin(ligaEtapas, eq(ligaEtapas.temporadaId, ligaTemporadas.id))
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(eq(ligaTemporadas.ligaId, liga.id))
    .orderBy(asc(ligaTemporadas.ordem), asc(torneios.dataInicio), asc(torneios.nome));
  if (!linhas.length) return null;
  const previa = !liga.publicada && linhas.every((l) => l.oculto || l.status === "RASCUNHO");
  if (previa && chavePrevia !== liga.id) return null;

  const ids = linhas.map((l) => l.torneioId);
  const sedes = [...new Set(linhas.flatMap((l) => (l.sede ? [l.sede] : [])))];
  const encerrados = linhas.filter((l) => situacaoEtapa(l.status, l.oculto) === "ENCERRADA").map((l) => l.torneioId);
  const [cats, sedesArena, sedesPlay, podios, ranking] = await Promise.all([
    db
      .select({ torneioId: categorias.torneioId, genero: categorias.genero, vagas: categorias.vagasMaximas, dataHorario: categorias.dataHorario })
      .from(categorias)
      .where(inArray(categorias.torneioId, ids)),
    sedes.length
      ? db
          .select({ pointId: arenas.pointId, nome: arenas.nome, logoUrl: arenas.logoUrl })
          .from(arenas)
          .where(and(inArray(arenas.pointId, sedes), isNotNull(arenas.logoUrl)))
          .orderBy(desc(arenas.criadoEm))
      : [],
    sedes.length ? arenasDoPlay() : [],
    torneioResultadosService.listarPodiosPorTorneioIds(encerrados),
    liga.rankingId ? detalharRanking(liga.rankingId) : null,
  ]);

  const temporadas: { id: string; nome: string; torneioIds: string[]; etapas: Omit<EtapaPublica, "numero">[] }[] = [];
  for (const l of linhas) {
    let t = temporadas.find((x) => x.id === l.temporadaId);
    if (!t) temporadas.push((t = { id: l.temporadaId, nome: l.temporada, torneioIds: [], etapas: [] }));
    const situacao = situacaoEtapa(l.status, l.oculto);
    // cadastro atual no Play; se ele nao responder, a copia guardada nos torneios
    const sede = l.sede ? (sedesPlay.find((a) => a.id === l.sede) ?? sedesArena.find((a) => a.pointId === l.sede)) : undefined;
    const semData = semDataDefinida({ dataProvisoria: l.dataProvisoria, dataInicio: l.data });
    t.torneioIds.push(l.torneioId);
    t.etapas.push({
      id: l.id,
      nivel: l.nivel,
      data: l.data,
      semData,
      dias: semData
        ? [l.data]
        : diasDaEtapa(
            cats.filter((c) => c.torneioId === l.torneioId).map((c) => c.dataHorario),
            l.data
          ),
      arena: (sede?.nome ?? l.local).trim(),
      arenaLogoUrl: sede?.logoUrl ?? null,
      situacao,
      slug: l.oculto || l.status === "RASCUNHO" ? null : l.slug,
      modalidades: ORDEM_GENERO.filter((g) => cats.some((c) => c.torneioId === l.torneioId && c.genero === g)).map((g) => GENERO[g]),
      podios: (podios.get(l.torneioId) ?? []).map((p) => ({ categoria: p.categoriaNome, campeao: p.campeaoNome, vice: p.viceNome })),
    });
  }

  // regras que so aparecem se valerem para todas as etapas que ainda vao acontecer
  const futuras = linhas.filter((l) => l.status !== "FINALIZADO" && l.status !== "CANCELADO");
  const catsFuturas = cats.filter((c) => futuras.some((l) => l.torneioId === c.torneioId));
  const vagas = new Set(catsFuturas.map((c) => c.vagas));
  const [limite] = vagas;
  const prazos = new Set(futuras.flatMap((l) => (l.cobrancaPor === "PLAY" && l.vagaPrazoHoras ? [l.vagaPrazoHoras] : [])));
  const [prazo] = prazos;

  const r = liga.repasse;
  return {
    previa,
    nome: liga.nome,
    descricao: liga.descricao,
    logoUrl: liga.logoUrl,
    inscricao: r && r.arena + r.operacao + r.plataforma > 0 ? { ...r, total: r.arena + r.operacao + r.plataforma } : null,
    /** horas para pagar e garantir a vaga, nas etapas em que o Play Na Quadra cobra a inscricao */
    prazoVagaHoras: prazos.size === 1 ? prazo : null,
    limiteDuplas: vagas.size === 1 && limite ? limite : null,
    atletaInformaPlacar: futuras.length > 0 && futuras.every((l) => l.atletaInformaPlacar),
    temporadas: temporadas.map(({ id, nome, etapas }) => ({ id, nome, etapas: numerarEtapas(etapas) })),
    ranking: ranking ? rankingPublico(ranking, temporadas) : null,
  };
}

/** So o que o atleta pode ver: sem ids de usuario nem a observacao interna dos ajustes. */
function rankingPublico(
  dados: Awaited<ReturnType<typeof detalharRanking>>,
  temporadas: { id: string; nome: string; torneioIds: string[] }[]
): RankingPublico {
  const { ranking } = dados;
  const linhas = (c: (typeof dados.categorias)[number], criterio: Criterio, torneioIds: string[]): LinhaRankingPublico[] => {
    const etapas = new Set(torneioIds);
    return classificar(c, criterio, torneioIds, { soComPontos: true }).map((a) => ({
      posicao: a.posicao,
      nome: a.nome,
      fotoUrl: a.fotoUrl,
      pontos: a[criterio],
      etapas: a.d.etapas,
      historico: c.lancamentos
        .filter((l) => l.usuarioId === a.usuarioId && contaNo(criterio, l, c.inicioEntrada, etapas))
        .map((l) => ({
          titulo: l.tipo === "TORNEIO" ? (l.torneio ?? "Etapa") : l.tipo === "INICIAL" ? "Pontuação inicial" : "Ajuste de pontos",
          colocacao: l.colocacao ? FAIXA_LABEL[l.colocacao] : null,
          data: l.dataReferencia,
          pontos: l.pontos,
        })),
    }));
  };
  return {
    temporadas: temporadas.map(({ id, nome }) => ({ id, nome })),
    janelaEtapas: ranking.janelaEtapas,
    janelaMeses: ranking.janelaMeses,
    pontos: (Object.keys(FAIXA_LABEL) as FaixaColocacao[]).flatMap((f) => {
      const pontos = ranking.pontosColocacao?.[f];
      return pontos == null ? [] : [{ faixa: FAIXA_LABEL[f], pontos }];
    }),
    categorias: dados.categorias.map((c) => ({
      id: c.id,
      nome: c.nome,
      temporadas: Object.fromEntries(temporadas.map((t) => [t.id, linhas(c, "temporada", t.torneioIds)])),
      entrada: linhas(c, "entrada", []),
      permanente: linhas(c, "permanente", []),
    })),
  };
}

export type LigaPublica = NonNullable<Awaited<ReturnType<typeof buscarLigaPublica>>>;
