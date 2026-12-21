import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { categorias, ligaEtapas, ligaTemporadas, ligas, rankingAtletas, rankingCategorias, rankingLancamentos, rankings, torneios, usuarios, type FaixaColocacao } from "@/db/schema";
import { inscricoesService } from "@/services/inscricoes.service";
import { ErroColocacao, FAIXAS, FAIXA_LABEL, calcularColocacaoFinal } from "@/services/colocacao-final.service";

export class ErroRanking extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export type DadosRanking = {
  nome: string;
  descricao?: string | null;
  janelaMeses: unknown;
  janelaEtapas?: unknown;
  imagemUrl?: string | null;
  pontosColocacao?: Partial<Record<FaixaColocacao, unknown>> | null;
};
export type PontosColocacao = Partial<Record<FaixaColocacao, number>>;
export type GeneroRanking = "MASCULINO" | "FEMININO" | "MISTO" | "LIVRE";
export type AtletaPlay = { id: string; nome: string; email: string; telefone?: string | null; fotoUrl?: string | null };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const GENEROS: GeneroRanking[] = ["MASCULINO", "FEMININO", "MISTO", "LIVRE"];

function hojeSP() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** Primeiro dia que ainda conta no ranking de entrada (pontos dos ultimos `meses` meses). */
export function inicioJanelaEntrada(meses: number, hoje = hojeSP()) {
  const [a, m, d] = hoje.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 - meses, 1));
  // mesmo dia do mes (ou o ultimo, se o mes for mais curto), mais um dia: hoje-12m nao conta mais
  const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimoDia) + 1);
  return alvo.toISOString().slice(0, 10);
}

function validar(d: DadosRanking) {
  const nome = String(d.nome ?? "").trim();
  if (!nome) throw new ErroRanking("Informe o nome do ranking");
  const janelaMeses = Number(d.janelaMeses);
  if (!Number.isInteger(janelaMeses) || janelaMeses < 1 || janelaMeses > 120) throw new ErroRanking("A janela do ranking de entrada vai de 1 a 120 meses");
  return {
    nome,
    descricao: String(d.descricao ?? "").trim() || null,
    janelaMeses,
    janelaEtapas: validarJanelaEtapas(d.janelaEtapas),
    imagemUrl: String(d.imagemUrl ?? "").trim() || null,
    pontosColocacao: validarPontosColocacao(d.pontosColocacao),
  };
}

/** Vazio = entrada por meses; numero = ultimas N etapas de cada categoria. */
function validarJanelaEtapas(v: unknown) {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new ErroRanking("A janela por etapas vai de 1 a 50 etapas");
  return n;
}

/**
 * Data a partir da qual os pontos contam na entrada por etapas: a da etapa mais antiga entre as N
 * ultimas da categoria (etapa = torneio lancado). Com N etapas ou menos, conta tudo (null).
 */
export function inicioJanelaEtapas(lancamentos: { tipo: string; torneioId: string | null; dataReferencia: string }[], n: number) {
  const dataPorEtapa = new Map<string, string>();
  for (const l of lancamentos) {
    if (l.tipo !== "TORNEIO" || !l.torneioId) continue;
    const atual = dataPorEtapa.get(l.torneioId);
    if (!atual || l.dataReferencia > atual) dataPorEtapa.set(l.torneioId, l.dataReferencia);
  }
  const datas = [...dataPorEtapa.values()].sort().reverse();
  return datas.length > n ? datas[n - 1] : null;
}

/** Tabela de pontos por faixa: campo vazio fica fora; tudo vazio = ranking sem pontuacao automatica. */
function validarPontosColocacao(p: DadosRanking["pontosColocacao"]): PontosColocacao | null {
  if (!p || typeof p !== "object") return null;
  const tabela: PontosColocacao = {};
  for (const faixa of FAIXAS) {
    const v = p[faixa];
    if (v == null || String(v).trim() === "") continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new ErroRanking(`Pontos de ${FAIXA_LABEL[faixa]}: use um número inteiro, zero ou mais`);
    tabela[faixa] = n;
  }
  return Object.keys(tabela).length ? tabela : null;
}

function pontosValidos(p: unknown) {
  const n = Number(p);
  if (!Number.isInteger(n)) throw new ErroRanking("Pontos precisam ser um número inteiro");
  return n;
}

function dataValida(d: unknown) {
  const s = String(d ?? "").trim();
  if (!s) return hojeSP();
  if (!DATA.test(s)) throw new ErroRanking("Data de referência inválida");
  return s;
}

async function garantirRanking(id: string) {
  const [r] = await db.select({ id: rankings.id }).from(rankings).where(eq(rankings.id, id)).limit(1);
  if (!r) throw new ErroRanking("Ranking não encontrado", 404);
}

async function garantirCategoria(rankingId: string, categoriaId: string) {
  const [c] = await db
    .select({ id: rankingCategorias.id })
    .from(rankingCategorias)
    .where(and(eq(rankingCategorias.id, categoriaId), eq(rankingCategorias.rankingId, rankingId)))
    .limit(1);
  if (!c) throw new ErroRanking("Categoria não encontrada neste ranking", 404);
}

function dadosCategoria(nome: unknown, genero: unknown) {
  const n = String(nome ?? "").trim();
  if (!n) throw new ErroRanking("Informe o nome da categoria");
  const g = String(genero ?? "").trim();
  if (g && !GENEROS.includes(g as GeneroRanking)) throw new ErroRanking("Gênero inválido");
  return { nome: n, genero: (g || null) as GeneroRanking | null };
}

/** Violacao de unique: o drizzle embrulha o erro do postgres em `cause`. */
function nomeRepetido(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

export async function listarRankings() {
  return db
    .select({
      id: rankings.id,
      nome: rankings.nome,
      descricao: rankings.descricao,
      janelaMeses: rankings.janelaMeses,
      janelaEtapas: rankings.janelaEtapas,
      imagemUrl: rankings.imagemUrl,
      categorias: sql<number>`(select count(*)::int from ${rankingCategorias} where ${rankingCategorias.rankingId} = ${rankings.id})`,
      atletas: sql<number>`(select count(distinct ${rankingAtletas.usuarioId})::int from ${rankingAtletas} where ${rankingAtletas.rankingId} = ${rankings.id})`,
    })
    .from(rankings)
    .orderBy(asc(rankings.nome));
}

export async function criarRanking(dados: DadosRanking, criadoPorId: string | null) {
  const [r] = await db
    .insert(rankings)
    .values({ ...validar(dados), criadoPorId })
    .returning({ id: rankings.id });
  return r;
}

export async function atualizarRanking(id: string, dados: DadosRanking) {
  await garantirRanking(id);
  await db
    .update(rankings)
    .set({ ...validar(dados), atualizadoEm: new Date() })
    .where(eq(rankings.id, id));
}

export async function excluirRanking(id: string) {
  await garantirRanking(id);
  await db.delete(rankings).where(eq(rankings.id, id));
}

export async function criarCategoria(rankingId: string, nome: unknown, genero: unknown) {
  await garantirRanking(rankingId);
  const dados = dadosCategoria(nome, genero);
  const [{ proxima }] = await db
    .select({ proxima: sql<number>`coalesce(max(${rankingCategorias.ordem}), 0)::int + 1` })
    .from(rankingCategorias)
    .where(eq(rankingCategorias.rankingId, rankingId));
  try {
    const [c] = await db
      .insert(rankingCategorias)
      .values({ rankingId, ...dados, ordem: proxima })
      .returning({ id: rankingCategorias.id });
    return c;
  } catch (e) {
    if (nomeRepetido(e)) throw new ErroRanking("Já existe uma categoria com esse nome");
    throw e;
  }
}

export async function atualizarCategoria(rankingId: string, categoriaId: string, nome: unknown, genero: unknown) {
  await garantirCategoria(rankingId, categoriaId);
  try {
    await db.update(rankingCategorias).set(dadosCategoria(nome, genero)).where(eq(rankingCategorias.id, categoriaId));
  } catch (e) {
    if (nomeRepetido(e)) throw new ErroRanking("Já existe uma categoria com esse nome");
    throw e;
  }
}

/** Remove a categoria com os atletas e pontos dela. */
export async function excluirCategoria(rankingId: string, categoriaId: string) {
  await garantirCategoria(rankingId, categoriaId);
  await db.delete(rankingCategorias).where(eq(rankingCategorias.id, categoriaId));
}

/**
 * Ranking com as categorias. Cada atleta traz o permanente (todos os pontos) e a entrada
 * (pontos com data de referencia dentro da janela); a ordenacao fica com a tela.
 */
export async function detalharRanking(id: string) {
  const [ranking] = await db
    .select({
      id: rankings.id,
      nome: rankings.nome,
      descricao: rankings.descricao,
      janelaMeses: rankings.janelaMeses,
      janelaEtapas: rankings.janelaEtapas,
      imagemUrl: rankings.imagemUrl,
      pontosColocacao: rankings.pontosColocacao,
    })
    .from(rankings)
    .where(eq(rankings.id, id))
    .limit(1);
  if (!ranking) throw new ErroRanking("Ranking não encontrado", 404);

  const inicioMeses = inicioJanelaEntrada(ranking.janelaMeses);

  const categorias = await db
    .select({ id: rankingCategorias.id, nome: rankingCategorias.nome, genero: rankingCategorias.genero })
    .from(rankingCategorias)
    .where(eq(rankingCategorias.rankingId, id))
    .orderBy(asc(rankingCategorias.ordem), asc(rankingCategorias.nome));

  const atletas = await db
    .select({
      categoriaId: rankingAtletas.categoriaId,
      usuarioId: rankingAtletas.usuarioId,
      nome: usuarios.nome,
      fotoUrl: usuarios.fotoUrl,
    })
    .from(rankingAtletas)
    .innerJoin(usuarios, eq(usuarios.id, rankingAtletas.usuarioId))
    .where(eq(rankingAtletas.rankingId, id));

  const lancamentos = await db
    .select({
      id: rankingLancamentos.id,
      categoriaId: rankingLancamentos.categoriaId,
      usuarioId: rankingLancamentos.usuarioId,
      atleta: usuarios.nome,
      tipo: rankingLancamentos.tipo,
      pontos: rankingLancamentos.pontos,
      dataReferencia: rankingLancamentos.dataReferencia,
      observacao: rankingLancamentos.observacao,
      torneio: torneios.nome,
      torneioId: rankingLancamentos.torneioId,
      torneioCategoriaId: rankingLancamentos.torneioCategoriaId,
      colocacao: rankingLancamentos.colocacao,
      criadoEm: rankingLancamentos.criadoEm,
    })
    .from(rankingLancamentos)
    .innerJoin(usuarios, eq(usuarios.id, rankingLancamentos.usuarioId))
    .leftJoin(torneios, eq(torneios.id, rankingLancamentos.torneioId))
    .where(eq(rankingLancamentos.rankingId, id))
    .orderBy(desc(rankingLancamentos.dataReferencia), desc(rankingLancamentos.criadoEm));

  // temporadas das ligas que pontuam neste ranking: a tela soma os pontos das etapas de cada uma
  const etapas = await db
    .select({
      temporadaId: ligaTemporadas.id,
      temporada: ligaTemporadas.nome,
      ordem: ligaTemporadas.ordem,
      liga: ligas.nome,
      torneioId: ligaEtapas.torneioId,
    })
    .from(ligaTemporadas)
    .innerJoin(ligas, eq(ligas.id, ligaTemporadas.ligaId))
    .leftJoin(ligaEtapas, eq(ligaEtapas.temporadaId, ligaTemporadas.id))
    .where(eq(ligas.rankingId, id))
    .orderBy(asc(ligas.nome), asc(ligaTemporadas.ordem));
  const temporadas: { id: string; nome: string; liga: string; torneioIds: string[] }[] = [];
  for (const e of etapas) {
    let t = temporadas.find((x) => x.id === e.temporadaId);
    if (!t) temporadas.push((t = { id: e.temporadaId, nome: e.temporada, liga: e.liga, torneioIds: [] }));
    if (e.torneioId) t.torneioIds.push(e.torneioId);
  }

  return {
    ranking,
    temporadas,
    categorias: categorias.map((c) => {
      const doCategoria = lancamentos.filter((l) => l.categoriaId === c.id);
      const inicioEntrada = ranking.janelaEtapas ? inicioJanelaEtapas(doCategoria, ranking.janelaEtapas) : inicioMeses;
      return {
        ...c,
        inicioEntrada,
        atletas: atletas
          .filter((a) => a.categoriaId === c.id)
          .map((a) => {
            const meus = doCategoria.filter((l) => l.usuarioId === a.usuarioId);
            return {
              ...a,
              permanente: meus.reduce((s, l) => s + l.pontos, 0),
              entrada: meus.filter((l) => !inicioEntrada || l.dataReferencia >= inicioEntrada).reduce((s, l) => s + l.pontos, 0),
            };
          }),
        lancamentos: doCategoria,
      };
    }),
  };
}

/**
 * Inclui um atleta do Play na Quadra numa categoria do ranking. Pontuacao inicial (opcional)
 * vira um lancamento INICIAL, com observacao que a justifica e data de referencia.
 */
export async function adicionarAtleta(params: {
  rankingId: string;
  categoriaId: string;
  atleta: AtletaPlay;
  pontosIniciais?: unknown;
  observacao?: string | null;
  dataReferencia?: unknown;
  criadoPorId: string | null;
}) {
  await garantirCategoria(params.rankingId, params.categoriaId);
  const a = params.atleta;
  if (!a?.id || !a?.nome || !a?.email) throw new ErroRanking("Selecione o atleta pela busca do Play na Quadra");
  const pontos = params.pontosIniciais == null || String(params.pontosIniciais) === "" ? 0 : pontosValidos(params.pontosIniciais);
  const observacao = String(params.observacao ?? "").trim() || null;
  if (pontos !== 0 && !observacao) throw new ErroRanking("Explique a pontuação inicial na observação");
  const dataReferencia = dataValida(params.dataReferencia);

  const usuarioId = await inscricoesService.upsertAtleta({
    nome: a.nome,
    email: a.email,
    telefone: a.telefone ?? undefined,
    playnaquadraAtletaId: a.id,
    fotoUrl: a.fotoUrl ?? undefined,
  });

  await db.transaction(async (tx) => {
    const novo = await tx
      .insert(rankingAtletas)
      .values({ rankingId: params.rankingId, categoriaId: params.categoriaId, usuarioId })
      .onConflictDoNothing()
      .returning({ id: rankingAtletas.id });
    if (novo.length === 0) throw new ErroRanking("Atleta já está nesta categoria");
    if (pontos !== 0) {
      await tx.insert(rankingLancamentos).values({
        rankingId: params.rankingId,
        categoriaId: params.categoriaId,
        usuarioId,
        tipo: "INICIAL",
        pontos,
        dataReferencia,
        observacao,
        criadoPorId: params.criadoPorId,
      });
    }
  });
  return { usuarioId };
}

/** Tira o atleta da categoria junto com os lancamentos dele nela. */
export async function removerAtleta(rankingId: string, categoriaId: string, usuarioId: string) {
  await garantirCategoria(rankingId, categoriaId);
  await db.transaction(async (tx) => {
    await tx.delete(rankingLancamentos).where(and(eq(rankingLancamentos.categoriaId, categoriaId), eq(rankingLancamentos.usuarioId, usuarioId)));
    await tx.delete(rankingAtletas).where(and(eq(rankingAtletas.categoriaId, categoriaId), eq(rankingAtletas.usuarioId, usuarioId)));
  });
}

/** Ajuste manual (positivo ou negativo), sempre com observacao. */
export async function lancarPontos(params: {
  rankingId: string;
  categoriaId: string;
  usuarioId: string;
  pontos: unknown;
  observacao: string;
  dataReferencia?: unknown;
  criadoPorId: string | null;
}) {
  const pontos = pontosValidos(params.pontos);
  if (pontos === 0) throw new ErroRanking("Informe os pontos (podem ser negativos)");
  const observacao = String(params.observacao ?? "").trim();
  if (!observacao) throw new ErroRanking("Explique o lançamento na observação");
  const dataReferencia = dataValida(params.dataReferencia);
  const [participa] = await db
    .select({ id: rankingAtletas.id })
    .from(rankingAtletas)
    .where(
      and(
        eq(rankingAtletas.rankingId, params.rankingId),
        eq(rankingAtletas.categoriaId, params.categoriaId),
        eq(rankingAtletas.usuarioId, params.usuarioId)
      )
    )
    .limit(1);
  if (!participa) throw new ErroRanking("Atleta não faz parte desta categoria");
  await db.insert(rankingLancamentos).values({
    rankingId: params.rankingId,
    categoriaId: params.categoriaId,
    usuarioId: params.usuarioId,
    tipo: "MANUAL",
    pontos,
    dataReferencia,
    observacao,
    criadoPorId: params.criadoPorId,
  });
}

export async function excluirLancamento(rankingId: string, lancamentoId: string) {
  await db.delete(rankingLancamentos).where(and(eq(rankingLancamentos.rankingId, rankingId), eq(rankingLancamentos.id, lancamentoId)));
}

/** Torneios recentes com as categorias, marcando as que ja foram lancadas neste ranking. */
export async function listarTorneiosParaLancar(rankingId: string) {
  await garantirRanking(rankingId);
  const lista = await db
    .select({ id: torneios.id, nome: torneios.nome, dataInicio: torneios.dataInicio, status: torneios.status })
    .from(torneios)
    .where(and(eq(torneios.demo, false), ne(torneios.status, "CANCELADO")))
    .orderBy(desc(torneios.dataInicio))
    .limit(60);
  const ids = lista.map((t) => t.id);
  const cats = ids.length
    ? await db
        .select({ id: categorias.id, torneioId: categorias.torneioId, nome: categorias.nome, genero: categorias.genero })
        .from(categorias)
        .where(inArray(categorias.torneioId, ids))
        .orderBy(asc(categorias.nome))
    : [];
  const lancadas = await db
    .selectDistinct({ torneioCategoriaId: rankingLancamentos.torneioCategoriaId, categoria: rankingCategorias.nome })
    .from(rankingLancamentos)
    .innerJoin(rankingCategorias, eq(rankingCategorias.id, rankingLancamentos.categoriaId))
    .where(and(eq(rankingLancamentos.rankingId, rankingId), eq(rankingLancamentos.tipo, "TORNEIO")));
  const lancadaEm = new Map(lancadas.map((l) => [l.torneioCategoriaId, l.categoria]));
  return lista.map((t) => ({
    ...t,
    categorias: cats
      .filter((c) => c.torneioId === t.id)
      .map((c) => ({ id: c.id, nome: c.nome, genero: c.genero, lancadaEm: lancadaEm.get(c.id) ?? null })),
  }));
}

/**
 * Pontos que a categoria do torneio gera na categoria do ranking, pela colocacao final e pela tabela do ranking.
 * Cada atleta da dupla recebe os pontos da faixa; faixa sem valor na tabela vale 0 (fica registrada a participacao).
 */
export async function previaTorneio(rankingId: string, rankingCategoriaId: string, torneioCategoriaId: string) {
  await garantirCategoria(rankingId, rankingCategoriaId);
  const [r] = await db.select({ pontos: rankings.pontosColocacao }).from(rankings).where(eq(rankings.id, rankingId)).limit(1);
  const tabela = r?.pontos ?? null;
  if (!tabela) throw new ErroRanking("Defina a tabela de pontos por colocação no ranking (Editar) antes de lançar torneios");
  const [rankingCategoria] = await db
    .select({ nome: rankingCategorias.nome, genero: rankingCategorias.genero })
    .from(rankingCategorias)
    .where(eq(rankingCategorias.id, rankingCategoriaId))
    .limit(1);

  let colocacao;
  try {
    colocacao = await calcularColocacaoFinal(torneioCategoriaId);
  } catch (e) {
    if (e instanceof ErroColocacao) throw new ErroRanking(e.message);
    throw e;
  }

  const linhas = colocacao.equipes.flatMap((eq_) =>
    eq_.atletas.map((a) => ({ usuarioId: a.usuarioId, nome: a.nome, equipeId: eq_.equipeId, faixa: eq_.faixa, pontos: tabela[eq_.faixa] ?? 0 }))
  );

  const avisos: string[] = [];
  if (rankingCategoria?.genero && rankingCategoria.genero !== colocacao.genero) {
    avisos.push(`A categoria do torneio é ${colocacao.genero.toLowerCase()} e a do ranking é ${rankingCategoria.genero.toLowerCase()}.`);
  }
  const usuarioIds = linhas.map((l) => l.usuarioId);
  if (usuarioIds.length) {
    const outras = await db
      .select({ usuarioId: rankingAtletas.usuarioId, categoria: rankingCategorias.nome })
      .from(rankingAtletas)
      .innerJoin(rankingCategorias, eq(rankingCategorias.id, rankingAtletas.categoriaId))
      .where(
        and(
          eq(rankingAtletas.rankingId, rankingId),
          ne(rankingAtletas.categoriaId, rankingCategoriaId),
          inArray(rankingAtletas.usuarioId, usuarioIds)
        )
      );
    for (const o of outras) {
      const nome = linhas.find((l) => l.usuarioId === o.usuarioId)?.nome;
      avisos.push(`${nome} também está em ${o.categoria} neste ranking.`);
    }
  }

  const [anterior] = await db
    .select({ categoria: rankingCategorias.nome })
    .from(rankingLancamentos)
    .innerJoin(rankingCategorias, eq(rankingCategorias.id, rankingLancamentos.categoriaId))
    .where(and(eq(rankingLancamentos.rankingId, rankingId), eq(rankingLancamentos.torneioCategoriaId, torneioCategoriaId)))
    .limit(1);

  return {
    torneio: colocacao.torneioNome,
    categoria: colocacao.categoriaNome,
    dataReferencia: colocacao.dataTorneio,
    rankingCategoria: rankingCategoria?.nome ?? "",
    jaLancadoEm: anterior?.categoria ?? null,
    linhas,
    avisos,
  };
}

/**
 * Lanca (ou relanca) os pontos da categoria do torneio: apaga os lancamentos TORNEIO que ela ja gerou neste ranking
 * e grava os novos com a data do torneio. Atleta que ainda nao estava na categoria do ranking entra nela.
 */
export async function lancarTorneio(params: {
  rankingId: string;
  rankingCategoriaId: string;
  torneioCategoriaId: string;
  criadoPorId: string | null;
}) {
  const previa = await previaTorneio(params.rankingId, params.rankingCategoriaId, params.torneioCategoriaId);
  const [cat] = await db.select({ torneioId: categorias.torneioId }).from(categorias).where(eq(categorias.id, params.torneioCategoriaId)).limit(1);
  await db.transaction(async (tx) => {
    await tx
      .delete(rankingLancamentos)
      .where(
        and(
          eq(rankingLancamentos.rankingId, params.rankingId),
          eq(rankingLancamentos.torneioCategoriaId, params.torneioCategoriaId),
          eq(rankingLancamentos.tipo, "TORNEIO")
        )
      );
    if (previa.linhas.length === 0) return;
    await tx
      .insert(rankingAtletas)
      .values(previa.linhas.map((l) => ({ rankingId: params.rankingId, categoriaId: params.rankingCategoriaId, usuarioId: l.usuarioId })))
      .onConflictDoNothing();
    await tx.insert(rankingLancamentos).values(
      previa.linhas.map((l) => ({
        rankingId: params.rankingId,
        categoriaId: params.rankingCategoriaId,
        usuarioId: l.usuarioId,
        tipo: "TORNEIO" as const,
        pontos: l.pontos,
        dataReferencia: previa.dataReferencia,
        observacao: `${previa.torneio} · ${previa.categoria} · ${FAIXA_LABEL[l.faixa]}`,
        torneioId: cat?.torneioId ?? null,
        torneioCategoriaId: params.torneioCategoriaId,
        colocacao: l.faixa,
        criadoPorId: params.criadoPorId,
      }))
    );
  });
  return { lancados: previa.linhas.length };
}
