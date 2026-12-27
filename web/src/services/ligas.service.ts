import { and, asc, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  categorias,
  equipeIntegrantes,
  cobrancasOnline,
  inscricaoPagamentos,
  inscricoes,
  ligaEtapas,
  ligaTemporadas,
  ligas,
  rankingCategorias,
  rankingLancamentos,
  rankings,
  torneios,
  type RepasseLiga,
} from "@/db/schema";
import { contarEtapas, diasDaEtapa, numerarEtapas, semDataDefinida, textoDaNovaEtapa, ultimoDiaDoMes } from "@/lib/etapas-liga";
import { slugify } from "@/lib/utils";
import { arenasDoPlay } from "@/services/arenas-play.service";
import { torneiosService } from "@/services/torneios.service";

export class ErroLiga extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export type DadosLiga = { nome: unknown; descricao?: unknown; logoUrl?: unknown; rankingId?: unknown; repasse?: Partial<Record<keyof RepasseLiga, unknown>> | null };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DIA_MS = 24 * 60 * 60 * 1000;
const PARTES_REPASSE: { chave: keyof RepasseLiga; nome: string }[] = [
  { chave: "arena", nome: "arena sede" },
  { chave: "operacao", nome: "operação" },
  { chave: "plataforma", nome: "plataforma" },
];

/** Divisao do repasse: tudo vazio = sem repasse; senao cada parte em reais (vazio vale 0). */
function validarRepasse(r: DadosLiga["repasse"]): RepasseLiga | null {
  if (!r || typeof r !== "object") return null;
  if (PARTES_REPASSE.every((p) => r[p.chave] == null || String(r[p.chave]).trim() === "")) return null;
  const out = { arena: 0, operacao: 0, plataforma: 0 };
  for (const p of PARTES_REPASSE) {
    const bruto = String(r[p.chave] ?? "").trim().replace(",", ".");
    const n = bruto ? Number(bruto) : 0;
    if (!Number.isFinite(n) || n < 0) throw new ErroLiga(`Repasse da ${p.nome}: informe um valor em reais, zero ou mais`);
    out[p.chave] = Math.round(n * 100) / 100;
  }
  return out;
}

/** Violacao de unique: o drizzle embrulha o erro do postgres em `cause`. */
function repetido(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

async function dadosLiga(d: DadosLiga) {
  const nome = String(d.nome ?? "").trim();
  if (!nome) throw new ErroLiga("Informe o nome da liga");
  const rankingId = String(d.rankingId ?? "").trim() || null;
  if (rankingId) {
    const [r] = await db.select({ id: rankings.id }).from(rankings).where(eq(rankings.id, rankingId)).limit(1);
    if (!r) throw new ErroLiga("Ranking não encontrado");
  }
  return {
    nome,
    descricao: String(d.descricao ?? "").trim() || null,
    logoUrl: String(d.logoUrl ?? "").trim() || null,
    rankingId,
    repasse: validarRepasse(d.repasse),
  };
}

async function garantirLiga(id: string) {
  const [l] = await db.select({ id: ligas.id }).from(ligas).where(eq(ligas.id, id)).limit(1);
  if (!l) throw new ErroLiga("Liga não encontrada", 404);
}

async function garantirTemporada(ligaId: string, temporadaId: string) {
  const [t] = await db
    .select({ id: ligaTemporadas.id })
    .from(ligaTemporadas)
    .where(and(eq(ligaTemporadas.id, temporadaId), eq(ligaTemporadas.ligaId, ligaId)))
    .limit(1);
  if (!t) throw new ErroLiga("Temporada não encontrada nesta liga", 404);
}

async function garantirEtapa(ligaId: string, etapaId: string) {
  const [e] = await db
    .select({ id: ligaEtapas.id })
    .from(ligaEtapas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId))
    .where(and(eq(ligaEtapas.id, etapaId), eq(ligaTemporadas.ligaId, ligaId)))
    .limit(1);
  if (!e) throw new ErroLiga("Etapa não encontrada nesta liga", 404);
}

function nivelValido(v: unknown) {
  const n = String(v ?? "").trim().toUpperCase();
  if (n.length > 20) throw new ErroLiga("Nível muito longo");
  return n || null;
}

export async function listarLigas() {
  const lista = db
    .select({
      id: ligas.id,
      nome: ligas.nome,
      descricao: ligas.descricao,
      logoUrl: ligas.logoUrl,
      ranking: rankings.nome,
      temporadas: sql<number>`(select count(*)::int from ${ligaTemporadas} where ${ligaTemporadas.ligaId} = ${ligas.id})`,
    })
    .from(ligas)
    .leftJoin(rankings, eq(rankings.id, ligas.rankingId))
    .orderBy(asc(ligas.nome));
  const vinculos = db
    .select({ ligaId: ligaTemporadas.ligaId, temporadaId: ligaTemporadas.id, nivel: ligaEtapas.nivel })
    .from(ligaEtapas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId));
  const [linhas, torneiosDaLiga] = await Promise.all([lista, vinculos]);
  return linhas.map((l) => {
    const daLiga = torneiosDaLiga.filter((v) => v.ligaId === l.id);
    const temporadas = [...new Set(daLiga.map((v) => v.temporadaId))];
    return {
      ...l,
      etapas: temporadas.reduce((n, t) => n + contarEtapas(numerarEtapas(daLiga.filter((v) => v.temporadaId === t))), 0),
    };
  });
}

export async function criarLiga(d: DadosLiga) {
  const dados = await dadosLiga(d);
  const base = slugify(dados.nome) || "liga";
  for (let i = 0; i < 20; i++) {
    try {
      const [l] = await db
        .insert(ligas)
        .values({ ...dados, slug: i ? `${base}-${i + 1}` : base })
        .returning({ id: ligas.id });
      return l;
    } catch (e) {
      if (!repetido(e)) throw e;
    }
  }
  throw new ErroLiga("Não foi possível gerar o endereço da liga");
}

export async function atualizarLiga(id: string, d: DadosLiga) {
  await garantirLiga(id);
  await db
    .update(ligas)
    .set({ ...(await dadosLiga(d)), atualizadoEm: new Date() })
    .where(eq(ligas.id, id));
}

/** Abre ou fecha a pagina da liga; as etapas seguem com a visibilidade delas. */
export async function publicarLiga(id: string, publicada: boolean) {
  await garantirLiga(id);
  await db.update(ligas).set({ publicada, atualizadoEm: new Date() }).where(eq(ligas.id, id));
}

/** Remove a liga com temporadas e vinculos das etapas; torneios e ranking ficam. */
export async function excluirLiga(id: string) {
  await garantirLiga(id);
  await db.delete(ligas).where(eq(ligas.id, id));
}

/**
 * Liga com as temporadas e as etapas (ordem pela data do torneio). Cada categoria da etapa diz em
 * qual categoria do ranking da liga ela ja foi lancada.
 */
export async function detalharLiga(id: string) {
  const [liga] = await db
    .select({
      id: ligas.id,
      nome: ligas.nome,
      slug: ligas.slug,
      descricao: ligas.descricao,
      logoUrl: ligas.logoUrl,
      rankingId: ligas.rankingId,
      ranking: rankings.nome,
      repasse: ligas.repasse,
      publicada: ligas.publicada,
    })
    .from(ligas)
    .leftJoin(rankings, eq(rankings.id, ligas.rankingId))
    .where(eq(ligas.id, id))
    .limit(1);
  if (!liga) throw new ErroLiga("Liga não encontrada", 404);

  const temporadas = await db
    .select({ id: ligaTemporadas.id, nome: ligaTemporadas.nome, ordem: ligaTemporadas.ordem })
    .from(ligaTemporadas)
    .where(eq(ligaTemporadas.ligaId, id))
    .orderBy(asc(ligaTemporadas.ordem), asc(ligaTemporadas.criadoEm));

  const etapas = temporadas.length
    ? await db
        .select({
          id: ligaEtapas.id,
          temporadaId: ligaEtapas.temporadaId,
          nivel: ligaEtapas.nivel,
          torneioId: torneios.id,
          torneio: torneios.nome,
          slug: torneios.slug,
          dataInicio: torneios.dataInicio,
          dataProvisoria: ligaEtapas.dataProvisoria,
          local: torneios.local,
          status: torneios.status,
          oculto: torneios.oculto,
          sede: torneios.pointIdSede,
          cobrancaPor: torneios.cobrancaPor,
          repasseFeitoEm: ligaEtapas.repasseFeitoEm,
          repasseValor: ligaEtapas.repasseValor,
          repasseObs: ligaEtapas.repasseObs,
        })
        .from(ligaEtapas)
        .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
        .where(
          inArray(
            ligaEtapas.temporadaId,
            temporadas.map((t) => t.id)
          )
        )
        .orderBy(asc(torneios.dataInicio), asc(torneios.nome))
    : [];

  const torneioIds = etapas.map((e) => e.torneioId);
  const cats = torneioIds.length
    ? await db
        .select({ id: categorias.id, torneioId: categorias.torneioId, nome: categorias.nome, genero: categorias.genero, dataHorario: categorias.dataHorario })
        .from(categorias)
        .where(inArray(categorias.torneioId, torneioIds))
        .orderBy(asc(categorias.nome))
    : [];

  const lancadas =
    liga.rankingId && cats.length
      ? await db
          .selectDistinct({ torneioCategoriaId: rankingLancamentos.torneioCategoriaId, nome: rankingCategorias.nome })
          .from(rankingLancamentos)
          .innerJoin(rankingCategorias, eq(rankingCategorias.id, rankingLancamentos.categoriaId))
          .where(
            and(
              eq(rankingLancamentos.rankingId, liga.rankingId),
              eq(rankingLancamentos.tipo, "TORNEIO"),
              inArray(
                rankingLancamentos.torneioCategoriaId,
                cats.map((c) => c.id)
              )
            )
          )
      : [];

  const financeiro = await financeiroEtapas(torneioIds);

  return {
    liga,
    temporadas: temporadas.map((t) => ({
      ...t,
      etapas: numerarEtapas(etapas.filter((e) => e.temporadaId === t.id))
        .map((e) => ({
          ...e,
          semData: semDataDefinida(e),
          dias: semDataDefinida(e)
            ? [e.dataInicio]
            : diasDaEtapa(
                cats.filter((c) => c.torneioId === e.torneioId).map((c) => c.dataHorario),
                e.dataInicio
              ),
          repasseValor: Number(e.repasseValor ?? 0),
          financeiro: financeiro.get(e.torneioId) ?? { inscricoes: 0, pagas: 0, recebido: 0, aReceber: 0, taxa: 0 },
          categorias: cats
            .filter((c) => c.torneioId === e.torneioId)
            .map((c) => ({
              id: c.id,
              nome: c.nome,
              genero: c.genero,
              lancadaEm: lancadas.find((l) => l.torneioCategoriaId === c.id)?.nome ?? null,
            })),
        })),
    })),
  };
}

/**
 * Inscricoes por atleta de cada torneio (aprovadas ou pendentes; fila de espera e recusadas ficam fora):
 * quantas, quantas pagas, valor recebido e a receber. Sem linha de pagamento vale o valor da categoria.
 */
async function financeiroEtapas(torneioIds: string[]) {
  const mapa = new Map<string, { inscricoes: number; pagas: number; recebido: number; aReceber: number; taxa: number }>();
  if (!torneioIds.length) return mapa;
  const pago = sql`coalesce(${inscricaoPagamentos.pago}, false)`;
  const valor = sql`coalesce(${inscricaoPagamentos.valorDevido}, ${categorias.valorInscricao}, 0)`;
  const linhas = await db
    .select({
      torneioId: inscricoes.torneioId,
      inscricoes: sql<number>`count(*)::int`,
      pagas: sql<number>`(count(*) filter (where ${pago}))::int`,
      recebido: sql<string>`coalesce(sum(${valor}) filter (where ${pago}), 0)`,
      aReceber: sql<string>`coalesce(sum(${valor}) filter (where not ${pago}), 0)`,
    })
    .from(inscricoes)
    .innerJoin(categorias, eq(categorias.id, inscricoes.categoriaId))
    .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
    .leftJoin(
      inscricaoPagamentos,
      and(eq(inscricaoPagamentos.inscricaoId, inscricoes.id), eq(inscricaoPagamentos.usuarioId, equipeIntegrantes.usuarioId))
    )
    .where(and(inArray(inscricoes.torneioId, torneioIds), inArray(inscricoes.status, ["APROVADA", "PENDENTE"])))
    .groupBy(inscricoes.torneioId);
  // taxa do Mercado Pago nos pagamentos online (devolvidos ficam fora)
  const taxas = await db
    .select({ torneioId: cobrancasOnline.torneioId, taxa: sql<string>`coalesce(sum(${cobrancasOnline.taxa}), 0)` })
    .from(cobrancasOnline)
    .where(and(inArray(cobrancasOnline.torneioId, torneioIds), eq(cobrancasOnline.status, "PAGA")))
    .groupBy(cobrancasOnline.torneioId);
  for (const l of linhas) {
    const taxa = Number(taxas.find((t) => t.torneioId === l.torneioId)?.taxa ?? 0);
    mapa.set(l.torneioId, { taxa, inscricoes: l.inscricoes, pagas: l.pagas, recebido: Number(l.recebido), aReceber: Number(l.aReceber) });
  }
  return mapa;
}

/** Marca (data e total repassado) ou desfaz (data vazia) o repasse da etapa: a arena, ou dela para o Play Na Quadra quando a arena cobra. */
export async function registrarRepasse(ligaId: string, etapaId: string, feitoEm: unknown, valor: unknown, obs: unknown) {
  await garantirEtapa(ligaId, etapaId);
  const data = String(feitoEm ?? "").trim();
  if (data && !DATA.test(data)) throw new ErroLiga("Data do repasse inválida");
  const total = Number(valor);
  if (data && (!Number.isFinite(total) || total <= 0)) throw new ErroLiga("Informe o valor repassado");
  await db
    .update(ligaEtapas)
    .set({ repasseFeitoEm: data || null, repasseValor: data ? total.toFixed(2) : null, repasseObs: String(obs ?? "").trim() || null })
    .where(eq(ligaEtapas.id, etapaId));
}

/** Rankings para escolher o da liga. */
export async function opcoesRanking() {
  return db.select({ id: rankings.id, nome: rankings.nome }).from(rankings).orderBy(asc(rankings.nome));
}

/** Torneios que ainda nao sao etapa de nenhuma liga (inclusive rascunhos: as etapas sao planejadas antes). */
export async function torneiosDisponiveis() {
  const usados = db.select({ id: ligaEtapas.torneioId }).from(ligaEtapas);
  return db
    .select({ id: torneios.id, nome: torneios.nome, dataInicio: torneios.dataInicio, local: torneios.local, status: torneios.status })
    .from(torneios)
    .where(and(eq(torneios.demo, false), ne(torneios.status, "CANCELADO"), notInArray(torneios.id, usados)))
    .orderBy(desc(torneios.dataInicio))
    .limit(120);
}

export async function criarTemporada(ligaId: string, nome: unknown) {
  await garantirLiga(ligaId);
  const n = String(nome ?? "").trim();
  if (!n) throw new ErroLiga("Informe o nome da temporada");
  const [{ proxima }] = await db
    .select({ proxima: sql<number>`coalesce(max(${ligaTemporadas.ordem}), 0)::int + 1` })
    .from(ligaTemporadas)
    .where(eq(ligaTemporadas.ligaId, ligaId));
  try {
    const [t] = await db.insert(ligaTemporadas).values({ ligaId, nome: n, ordem: proxima }).returning({ id: ligaTemporadas.id });
    return t;
  } catch (e) {
    if (repetido(e)) throw new ErroLiga("Já existe uma temporada com esse nome");
    throw e;
  }
}

export async function renomearTemporada(ligaId: string, temporadaId: string, nome: unknown) {
  await garantirTemporada(ligaId, temporadaId);
  const n = String(nome ?? "").trim();
  if (!n) throw new ErroLiga("Informe o nome da temporada");
  try {
    await db.update(ligaTemporadas).set({ nome: n }).where(eq(ligaTemporadas.id, temporadaId));
  } catch (e) {
    if (repetido(e)) throw new ErroLiga("Já existe uma temporada com esse nome");
    throw e;
  }
}

/** Remove a temporada e os vinculos das etapas dela (torneios e pontos lancados ficam). */
export async function excluirTemporada(ligaId: string, temporadaId: string) {
  await garantirTemporada(ligaId, temporadaId);
  await db.delete(ligaTemporadas).where(eq(ligaTemporadas.id, temporadaId));
}

export async function adicionarEtapa(ligaId: string, temporadaId: string, torneioId: unknown, nivel: unknown) {
  await garantirTemporada(ligaId, temporadaId);
  const tid = String(torneioId ?? "");
  const [t] = await db.select({ id: torneios.id, conta: torneios.cobrancaContaId }).from(torneios).where(eq(torneios.id, tid)).limit(1);
  if (!t) throw new ErroLiga("Torneio não encontrado");
  if (t.conta) throw new ErroLiga("Este torneio recebe na conta do organizador. Na liga, quem cobra é a arena sede ou o Play Na Quadra: troque isso na cobrança do torneio.");
  try {
    const [e] = await db
      .insert(ligaEtapas)
      .values({ temporadaId, torneioId: tid, nivel: nivelValido(nivel) })
      .returning({ id: ligaEtapas.id });
    return e;
  } catch (e) {
    if (repetido(e)) throw new ErroLiga("Esse torneio já é etapa de uma liga");
    throw e;
  }
}

/**
 * Gera os torneios da proxima etapa copiando o ultimo torneio de cada nivel (categorias, regras, valores, Pix...),
 * sem inscricoes, em rascunho e oculto; muda so a arena sede e a data. Tudo ou nada.
 * Data so com o mes (AAAA-MM) = a arena ainda nao definiu o dia: fica no ultimo dia do mes ate definirDataEtapa.
 */
export async function gerarEtapa(ligaId: string, temporadaId: string, itens: unknown) {
  await garantirTemporada(ligaId, temporadaId);
  const lista = (Array.isArray(itens) ? itens : []).map((i) => ({
    modeloId: String(i?.modeloId ?? ""),
    arenaId: String(i?.arenaId ?? ""),
    data: String(i?.data ?? ""),
    semData: false,
  }));
  for (const i of lista) {
    if (MES.test(i.data)) Object.assign(i, { data: ultimoDiaDoMes(i.data), semData: true });
  }
  if (!lista.length) throw new ErroLiga("Informe a arena sede e a data de pelo menos uma categoria");
  if (lista.some((i) => !DATA.test(i.data) || Number.isNaN(Date.parse(i.data)))) throw new ErroLiga("Informe a data ou o mês previsto de cada torneio");

  const arenas = await arenasDoPlay();
  if (!arenas.length) throw new ErroLiga("Não foi possível carregar as arenas do Play Na Quadra. Tente de novo em instantes.", 502);

  return db.transaction(async (tx) => {
    // trava a temporada: dois cliques ao mesmo tempo nao geram a mesma etapa duas vezes
    await tx.select({ id: ligaTemporadas.id }).from(ligaTemporadas).where(eq(ligaTemporadas.id, temporadaId)).for("update");
    const daLiga = await tx
      .select({
        temporadaId: ligaEtapas.temporadaId,
        nivel: ligaEtapas.nivel,
        torneioId: torneios.id,
        nome: torneios.nome,
        descricao: torneios.descricao,
        data: torneios.dataInicio,
        local: torneios.local,
        sede: torneios.pointIdSede,
      })
      .from(ligaEtapas)
      .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId))
      .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
      .where(eq(ligaTemporadas.ligaId, ligaId))
      .orderBy(desc(torneios.dataInicio));

    const niveis = new Set<string | null>();
    const criados: { id: string; nome: string }[] = [];
    for (const item of lista) {
      const modelo = daLiga.find((t) => t.torneioId === item.modeloId);
      if (!modelo) throw new ErroLiga("O torneio usado como modelo não é desta liga");
      const rotulo = modelo.nivel ? `Categoria ${modelo.nivel}` : "Torneio";
      if (niveis.has(modelo.nivel)) throw new ErroLiga(`${rotulo}: só um torneio por etapa`);
      niveis.add(modelo.nivel);
      const arena = arenas.find((a) => a.id === item.arenaId);
      if (!arena) throw new ErroLiga(`${rotulo}: escolha a arena sede`);

      const doNivel = daLiga.filter((t) => t.temporadaId === temporadaId && t.nivel === modelo.nivel);
      if (doNivel[0] && item.data <= doNivel[0].data) {
        throw new ErroLiga(`${rotulo}: a data precisa ser depois da última etapa (${doNivel[0].data.split("-").reverse().join("/")})`);
      }
      const numero = doNivel.length + 1;
      // mesma arena, mesmo texto de local em toda a liga: o repasse soma por ele
      const local = daLiga.find((t) => t.sede === arena.id)?.local.trim() ?? arena.nome;
      const sedeAntiga = [modelo.local.trim(), arenas.find((a) => a.id === modelo.sede)?.nome ?? ""];
      const nome = textoDaNovaEtapa(modelo.nome, sedeAntiga, local, numero);
      const novo = await torneiosService.clonarSemInscricoes(
        {
          torneioOrigemId: modelo.torneioId,
          nome,
          ajustes: {
            descricao: modelo.descricao && textoDaNovaEtapa(modelo.descricao, sedeAntiga, local, numero),
            local,
            pointIdSede: arena.id,
            dataInicio: item.data,
          },
        },
        tx
      );
      await tx.insert(ligaEtapas).values({ temporadaId, torneioId: novo.id, nivel: modelo.nivel, dataProvisoria: item.semData ? item.data : null });
      criados.push({ id: novo.id, nome });
    }
    return { criados };
  });
}

/** A arena definiu a data: leva o torneio e as categorias da data provisoria para ela, mantendo os horarios. */
export async function definirDataEtapa(ligaId: string, etapaId: string, valor: unknown) {
  await garantirEtapa(ligaId, etapaId);
  const data = String(valor ?? "");
  if (!DATA.test(data) || Number.isNaN(Date.parse(data))) throw new ErroLiga("Informe a data da etapa");
  await db.transaction(async (tx) => {
    // a trava evita mover duas vezes com dois cliques
    const [e] = await tx
      .select({ torneioId: torneios.id, dataInicio: torneios.dataInicio, dataProvisoria: ligaEtapas.dataProvisoria })
      .from(ligaEtapas)
      .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
      .where(eq(ligaEtapas.id, etapaId))
      .for("update");
    if (!e || !semDataDefinida(e)) throw new ErroLiga("Esta etapa já tem data. Para mudar, edite o torneio.");
    const dias = Math.round((Date.parse(data) - Date.parse(e.dataInicio)) / DIA_MS);
    await tx
      .update(torneios)
      .set({ dataInicio: data, dataFim: sql`${torneios.dataFim} + ${dias}::int` })
      .where(eq(torneios.id, e.torneioId));
    await tx
      .update(categorias)
      .set({ dataHorario: sql`${categorias.dataHorario} + ${dias}::int * interval '1 day'` })
      .where(eq(categorias.torneioId, e.torneioId));
    await tx.update(ligaEtapas).set({ dataProvisoria: null }).where(eq(ligaEtapas.id, etapaId));
  });
}

/** Troca o nivel e/ou a temporada da etapa. */
export async function atualizarEtapa(ligaId: string, etapaId: string, d: { nivel?: unknown; temporadaId?: unknown }) {
  await garantirEtapa(ligaId, etapaId);
  const set: { nivel?: string | null; temporadaId?: string } = {};
  if (d.nivel !== undefined) set.nivel = nivelValido(d.nivel);
  if (d.temporadaId) {
    await garantirTemporada(ligaId, String(d.temporadaId));
    set.temporadaId = String(d.temporadaId);
  }
  if (Object.keys(set).length) await db.update(ligaEtapas).set(set).where(eq(ligaEtapas.id, etapaId));
}

export async function removerEtapa(ligaId: string, etapaId: string) {
  await garantirEtapa(ligaId, etapaId);
  await db.delete(ligaEtapas).where(eq(ligaEtapas.id, etapaId));
}
