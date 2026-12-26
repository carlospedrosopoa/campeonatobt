import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { categorias, inscricaoPagamentos, inscricoes, partidas, torneios } from "@/db/schema";
import { prazoDaVaga } from "@/lib/vaga-prazo";

/**
 * Vagas com prazo para pagar. Vale so no torneio com `vagaPrazoHoras` e cobranca do Play Na Quadra:
 * PENDENTE = vaga reservada ate `vagaPrazo`; APROVADA = vaga garantida; FILA_ESPERA = sem vaga;
 * RECUSADA com `vagaPerdidaEm` = nao pagou no prazo e a vaga foi para a lista de espera.
 * Vencido o prazo, a PENDENTE so perde a vaga quando a categoria esta cheia e ha dupla esperando (vagas-rotina).
 */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type StatusInscricao = "PENDENTE" | "APROVADA" | "RECUSADA" | "FILA_ESPERA";

export class ErroVaga extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export const OCUPAM_VAGA: StatusInscricao[] = ["APROVADA", "PENDENTE"];

export type RegraVaga = { categoriaId: string; vagas: number | null; horas: number };

/** Nulo quando o torneio nao usa prazo. */
export async function regraDaCategoria(categoriaId: string, executor: Pick<typeof db, "select"> = db): Promise<RegraVaga | null> {
  const [c] = await executor
    .select({ vagas: categorias.vagasMaximas, horas: torneios.vagaPrazoHoras, por: torneios.cobrancaPor })
    .from(categorias)
    .innerJoin(torneios, eq(torneios.id, categorias.torneioId))
    .where(eq(categorias.id, categoriaId))
    .limit(1);
  return c?.horas && c.por === "PLAY" ? { categoriaId, vagas: c.vagas || null, horas: c.horas } : null;
}

/** Uma mudanca de vaga por vez na categoria: duas duplas nao pegam a ultima. */
export async function travarVagas(tx: Tx, categoriaId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`vagas:${categoriaId}`}))`);
}

export async function vagasLivres(tx: Tx, r: RegraVaga) {
  if (!r.vagas) return Infinity;
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(inscricoes)
    .where(and(eq(inscricoes.categoriaId, r.categoriaId), inArray(inscricoes.status, OCUPAM_VAGA)));
  return r.vagas - n;
}

export function filaDaCategoria(tx: Pick<typeof db, "select">, categoriaId: string) {
  return tx
    .select({ id: inscricoes.id, equipeId: inscricoes.equipeId, filaEm: inscricoes.filaEm })
    .from(inscricoes)
    .where(and(eq(inscricoes.categoriaId, categoriaId), eq(inscricoes.status, "FILA_ESPERA")))
    .orderBy(sql`${inscricoes.filaEm} asc nulls last`, asc(inscricoes.dataInscricao), asc(inscricoes.id));
}

export async function temJogos(tx: Pick<typeof db, "select">, categoriaId: string) {
  const [j] = await tx.select({ id: partidas.id }).from(partidas).where(eq(partidas.categoriaId, categoriaId)).limit(1);
  return Boolean(j);
}

/** Colunas da inscricao ao mudar de situacao; sem regra, so o status. */
export function camposDaVaga(status: StatusInscricao, regra: RegraVaga | null, agora = new Date()) {
  return {
    status,
    vagaPrazo: regra && status === "PENDENTE" ? prazoDaVaga(agora, regra.horas) : null,
    vagaLembreteEm: null,
    vagaPerdidaEm: null,
    filaEm: status === "FILA_ESPERA" ? agora : null,
  };
}

/** Situacao de quem se inscreve sozinho: reserva a vaga ou entra na lista de espera. Chamar com a categoria travada. */
export async function situacaoDaNovaInscricao(tx: Tx, regra: RegraVaga, totalDevido: number): Promise<StatusInscricao> {
  // quem ja espera tem preferencia sobre quem chega
  const [espera] = await filaDaCategoria(tx, regra.categoriaId).limit(1);
  if (espera || (await vagasLivres(tx, regra)) <= 0) return "FILA_ESPERA";
  return totalDevido > 0 ? "PENDENTE" : "APROVADA";
}

/** Pagou uma parte da dupla: garante a vaga. Falso = o dinheiro chegou sem vaga (a devolver). */
export async function garantirAoPagar(tx: Tx, inscricaoId: string): Promise<boolean> {
  const ler = () =>
    tx
      .select({ categoriaId: inscricoes.categoriaId, status: inscricoes.status, perdida: inscricoes.vagaPerdidaEm })
      .from(inscricoes)
      .where(eq(inscricoes.id, inscricaoId))
      .limit(1);
  let [i] = await ler();
  if (!i) return false;
  const regra = await regraDaCategoria(i.categoriaId, tx);
  if (!regra) return i.status !== "RECUSADA";
  await travarVagas(tx, i.categoriaId);
  [i] = await ler();
  if (!i) return false;
  if (i.status === "APROVADA") return true;
  if (i.status !== "PENDENTE") {
    if (i.status === "RECUSADA" && !i.perdida) return false;
    const [primeira] = await filaDaCategoria(tx, i.categoriaId).limit(1);
    if ((primeira && primeira.id !== inscricaoId) || (await vagasLivres(tx, regra)) <= 0 || (await temJogos(tx, i.categoriaId))) return false;
  }
  await tx.update(inscricoes).set(camposDaVaga("APROVADA", regra)).where(eq(inscricoes.id, inscricaoId));
  return true;
}

/** Devolucao: sem ninguem da dupla pago, a vaga volta a ter prazo. */
export async function reabrirPrazo(tx: Tx, inscricaoId: string) {
  const [i] = await tx.select({ categoriaId: inscricoes.categoriaId }).from(inscricoes).where(eq(inscricoes.id, inscricaoId)).limit(1);
  const regra = i && (await regraDaCategoria(i.categoriaId, tx));
  if (!regra) return;
  await travarVagas(tx, i.categoriaId);
  if (await temJogos(tx, i.categoriaId)) return;
  await tx
    .update(inscricoes)
    .set(camposDaVaga("PENDENTE", regra))
    .where(
      and(
        eq(inscricoes.id, inscricaoId),
        eq(inscricoes.status, "APROVADA"),
        sql`not exists (select 1 from ${inscricaoPagamentos} p where p.inscricao_id = ${inscricaoId} and p.pago)`
      )
    );
}

export type AcaoVaga = "GARANTIR" | "PRAZO" | "PRIMEIRO_DA_FILA";

/** Decisoes do organizador: garantir sem pagamento, dar (mais) prazo ou passar na frente da fila. */
export async function ajustarVaga(torneioId: string, inscricaoId: string, acao: unknown) {
  return db.transaction(async (tx) => {
    const ler = () => tx.select().from(inscricoes).where(and(eq(inscricoes.id, inscricaoId), eq(inscricoes.torneioId, torneioId))).limit(1);
    let [i] = await ler();
    if (!i) throw new ErroVaga("Inscrição não encontrada", 404);
    const regra = await regraDaCategoria(i.categoriaId, tx);
    if (!regra) throw new ErroVaga("Este torneio não usa prazo para pagar");
    await travarVagas(tx, i.categoriaId);
    [i] = await ler();
    if (!i) throw new ErroVaga("Inscrição não encontrada", 404);

    if (acao === "PRIMEIRO_DA_FILA") {
      if (i.status !== "FILA_ESPERA") throw new ErroVaga("Esta dupla não está na lista de espera", 409);
      const [primeira] = await filaDaCategoria(tx, i.categoriaId).limit(1);
      const antes = new Date((primeira?.filaEm ?? new Date()).getTime() - 1000);
      if (primeira?.id !== i.id) await tx.update(inscricoes).set({ filaEm: antes }).where(eq(inscricoes.id, i.id));
      return { categoriaId: i.categoriaId, status: i.status };
    }
    if (acao !== "GARANTIR" && acao !== "PRAZO") throw new ErroVaga("Ação inválida");
    if (acao === "PRAZO" && i.status === "APROVADA") throw new ErroVaga("Esta vaga já está garantida", 409);
    if (!OCUPAM_VAGA.includes(i.status) && (await vagasLivres(tx, regra)) <= 0) {
      throw new ErroVaga("A categoria está cheia. Exclua uma inscrição ou aumente o limite de vagas.", 409);
    }
    const status = acao === "GARANTIR" ? "APROVADA" : "PENDENTE";
    await tx.update(inscricoes).set(camposDaVaga(status, regra)).where(eq(inscricoes.id, i.id));
    return { categoriaId: i.categoriaId, status };
  });
}

/** Impede sortear grupos deixando de fora quem ainda pode pagar. */
export async function exigirVagasDefinidas(categoriaId: string) {
  if (!(await regraDaCategoria(categoriaId))) return;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(inscricoes)
    .where(and(eq(inscricoes.categoriaId, categoriaId), eq(inscricoes.status, "PENDENTE"), sql`${inscricoes.vagaPrazo} is not null`));
  if (n > 0) {
    throw new Error(`${n === 1 ? "Uma dupla ainda não pagou" : `${n} duplas ainda não pagaram`} a inscrição. Garanta a vaga ou exclua a inscrição antes de montar os grupos.`);
  }
}

/** Posicao na lista de espera de cada inscricao pedida. */
export async function posicoesNaFila(categoriaIds: string[]) {
  const mapa = new Map<string, number>();
  for (const id of new Set(categoriaIds)) (await filaDaCategoria(db, id)).forEach((l, n) => mapa.set(l.id, n + 1));
  return mapa;
}
