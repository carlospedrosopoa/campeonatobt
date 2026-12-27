import { logosDaLiga } from "@/services/card-liga.service";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  categorias,
  cobrancaOnlineItens,
  cobrancasOnline,
  equipeIntegrantes,
  inscricaoPagamentos,
  inscricoes,
  ligaEtapas,
  torneios,
  usuarios,
} from "@/db/schema";
import { ehEmailAvulso } from "@/lib/atleta-avulso";
import { lerCodigoPagamento } from "@/lib/link-pagamento";
import { PRAZOS_VAGA } from "@/lib/vaga-prazo";
import { garantirAoPagar, posicoesNaFila, reabrirPrazo } from "@/services/vagas.service";
import { contaDoOrganizador, recebedor } from "@/services/contas-recebimento.service";
import { ErroHub, contaDoPlay, consultarPagamentoHub, criarPagamentoHub, type SituacaoHub } from "@/lib/hub-pagamentos";

export class ErroCobranca extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message);
  }
}

export type Metodo = "PIX" | "CARTAO";
export type ItemCobranca = {
  inscricaoId: string;
  usuarioId: string;
  atleta: string;
  categoria: string;
  valor: number;
  pago: boolean;
  /** a vaga e da dupla ate esta hora (depois, pode ir para quem espera); nulo = garantida ou sem prazo */
  prazo: Date | null;
};

const MINUTO_MS = 60 * 1000;
const DIA_MS = 24 * 60 * MINUTO_MS;
const PIX_MINIMO_MIN = 30;
// um Pix gerado antes so e reaproveitado se ainda der tempo de pagar com folga
const FOLGA_PIX_MS = 30 * 60 * 1000;
// pagamento sem resposta: segura uma nova tentativa no cartao por este tempo
const ESPERA_INCERTA_MS = 30 * 60 * 1000;
// o link de pagamento abre sem login: teto de cobrancas geradas por atleta no torneio, por hora
const MAX_POR_HORA = 10;

const centavos = (v: number) => Math.round(v * 100);
const chaveItem = (i: { inscricaoId: string | null; usuarioId: string | null }) => `${i.inscricaoId}:${i.usuarioId}`;

export const metodosDoTorneio = (formas: string): Metodo[] => (formas === "PIX_CARTAO" ? ["PIX", "CARTAO"] : ["PIX"]);

function cpfValido(cpf: string) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    return ((soma * 10) % 11) % 10;
  };
  return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10]);
}

const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && !ehEmailAvulso(e) && !e.endsWith(".local") && !e.endsWith(".invalid");

/** Inscricoes do atleta no torneio (aprovadas ou pendentes) com a parte de cada integrante da dupla. */
export async function itensDoAtleta(torneioId: string, usuarioId: string, executor: Pick<typeof db, "select"> = db): Promise<ItemCobranca[]> {
  const minhas = executor.select({ id: equipeIntegrantes.equipeId }).from(equipeIntegrantes).where(eq(equipeIntegrantes.usuarioId, usuarioId));
  const linhas = await executor
    .select({
      inscricaoId: inscricoes.id,
      usuarioId: usuarios.id,
      atleta: usuarios.nome,
      categoria: categorias.nome,
      valorDevido: inscricaoPagamentos.valorDevido,
      valorCategoria: categorias.valorInscricao,
      pago: inscricaoPagamentos.pago,
      prazo: inscricoes.vagaPrazo,
    })
    .from(inscricoes)
    .innerJoin(categorias, eq(categorias.id, inscricoes.categoriaId))
    .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
    .innerJoin(usuarios, eq(usuarios.id, equipeIntegrantes.usuarioId))
    .leftJoin(inscricaoPagamentos, and(eq(inscricaoPagamentos.inscricaoId, inscricoes.id), eq(inscricaoPagamentos.usuarioId, usuarios.id)))
    .where(and(eq(inscricoes.torneioId, torneioId), inArray(inscricoes.status, ["APROVADA", "PENDENTE"]), inArray(inscricoes.equipeId, minhas)))
    .orderBy(asc(inscricoes.dataInscricao), asc(usuarios.nome));
  return linhas.map((l) => ({
    inscricaoId: l.inscricaoId,
    usuarioId: l.usuarioId,
    atleta: l.atleta,
    categoria: l.categoria,
    valor: Number(l.valorDevido ?? l.valorCategoria ?? 0),
    pago: Boolean(l.pago),
    prazo: l.prazo,
  }));
}

/** Inscricoes do atleta sem vaga: na lista de espera (com a posicao) ou que perderam o prazo. */
async function semVaga(torneioId: string, usuarioId: string) {
  const linhas = await db
    .select({ inscricaoId: inscricoes.id, categoriaId: inscricoes.categoriaId, categoria: categorias.nome, status: inscricoes.status })
    .from(inscricoes)
    .innerJoin(categorias, eq(categorias.id, inscricoes.categoriaId))
    .innerJoin(equipeIntegrantes, and(eq(equipeIntegrantes.equipeId, inscricoes.equipeId), eq(equipeIntegrantes.usuarioId, usuarioId)))
    .where(and(eq(inscricoes.torneioId, torneioId), or(eq(inscricoes.status, "FILA_ESPERA"), sql`${inscricoes.vagaPerdidaEm} is not null`)));
  const posicoes = await posicoesNaFila(linhas.filter((l) => l.status === "FILA_ESPERA").map((l) => l.categoriaId));
  return linhas.map((l) => ({ inscricaoId: l.inscricaoId, categoria: l.categoria, posicao: posicoes.get(l.inscricaoId) ?? null }));
}

async function torneioQueCobra(torneioId: string) {
  const [t] = await db
    .select({ id: torneios.id, nome: torneios.nome, status: torneios.status, logoUrl: torneios.logoUrl, cobrancaPor: torneios.cobrancaPor, cobrancaFormas: torneios.cobrancaFormas, cobrancaContaId: torneios.cobrancaContaId, organizadorId: torneios.organizadorId, vagaPrazoHoras: torneios.vagaPrazoHoras })
    .from(torneios)
    .where(eq(torneios.id, torneioId))
    .limit(1);
  if (!t) throw new ErroCobranca("Torneio não encontrado", 404);
  if (!t.logoUrl) t.logoUrl = (await logosDaLiga([t.id])).get(t.id) ?? null;
  return t;
}

/** O que o atleta tem a pagar e como pode pagar. */
export async function opcoesDePagamento(torneioId: string, usuarioId: string) {
  const t = await torneioQueCobra(torneioId);
  const [atleta] = await db.select({ nome: usuarios.nome, email: usuarios.email }).from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1);
  if (!atleta) throw new ErroCobranca("Atleta não encontrado", 404);
  const quem = t.cobrancaPor === "PLAY" ? await recebedor(t.cobrancaContaId) : null;
  const online = Boolean(quem?.conta) && t.status !== "CANCELADO";
  const metodos = online ? metodosDoTorneio(t.cobrancaFormas) : [];
  return {
    torneio: { id: t.id, nome: t.nome, logoUrl: t.logoUrl, cancelado: t.status === "CANCELADO" },
    atleta: atleta.nome,
    // sem expor o e-mail: a tela so sabe se precisa pedir um
    precisaEmail: !emailValido(atleta.email || ""),
    cobrancaPor: t.cobrancaPor,
    online,
    metodos,
    /** para quem o atleta paga */
    recebedor: quem?.nome ?? null,
    chavePublica: metodos.includes("CARTAO") ? (quem?.conta?.publicKey ?? null) : null,
    itens: (await itensDoAtleta(torneioId, usuarioId)).map((i) => ({ ...i, meu: i.usuarioId === usuarioId })),
    semVaga: online && t.vagaPrazoHoras ? await semVaga(torneioId, usuarioId) : [],
    aberta: online ? await cobrancaAberta(torneioId, usuarioId) : null,
  };
}

/** Pix ainda valido ou cartao em analise: a tela volta nele se o celular recarregar a pagina. */
async function cobrancaAberta(torneioId: string, usuarioId: string) {
  const [c] = await db
    .select({ id: cobrancasOnline.id })
    .from(cobrancasOnline)
    .where(
      and(
        eq(cobrancasOnline.torneioId, torneioId),
        eq(cobrancasOnline.pagadorUsuarioId, usuarioId),
        eq(cobrancasOnline.status, "PENDENTE"),
        sql`${cobrancasOnline.transacaoId} is not null`,
        or(eq(cobrancasOnline.metodo, "CARTAO"), and(sql`${cobrancasOnline.pixCopiaCola} is not null`, gt(cobrancasOnline.expiraEm, new Date()))),
        // se alguma parte ja foi paga de outro jeito, pagar de novo seria em dobro
        sql`not exists (select 1 from cobranca_online_itens i join inscricao_pagamentos p on p.inscricao_id = i.inscricao_id and p.usuario_id = i.usuario_id where i.cobranca_id = ${cobrancasOnline.id} and p.pago)`
      )
    )
    .orderBy(desc(cobrancasOnline.criadoEm))
    .limit(1);
  return c ? verCobranca(c.id) : null;
}

export function quemPagaPeloLink(codigo: string) {
  const r = lerCodigoPagamento(codigo);
  if (!r) throw new ErroCobranca("Link de pagamento inválido. Peça um novo à organização.", 404);
  return r;
}

export async function opcoesDoLink(codigo: string) {
  const { torneioId, usuarioId } = quemPagaPeloLink(codigo);
  return opcoesDePagamento(torneioId, usuarioId);
}

export type OpcoesPagamento = Awaited<ReturnType<typeof opcoesDePagamento>>;

export type PedidoCobranca = {
  torneioId: string;
  /** quem esta pagando: so paga inscricoes de duplas em que joga */
  usuarioId: string;
  metodo: unknown;
  /** vazio = so a parte de quem paga */
  itens?: unknown;
  /** so no cartao (CPF do titular); no Pix e ignorado */
  cpf?: unknown;
  /** para cadastro sem e-mail de verdade */
  email?: unknown;
  cartao?: { token?: unknown; bandeira?: unknown } | null;
  ip: string | null;
};

/** Gera o Pix ou cobra o cartao das inscricoes escolhidas. O valor vem sempre do banco. */
export async function criarCobranca(p: PedidoCobranca) {
  const t = await torneioQueCobra(p.torneioId);
  if (t.cobrancaPor !== "PLAY") throw new ErroCobranca("As inscrições deste torneio são cobradas pela arena");
  const { conta } = await recebedor(t.cobrancaContaId);
  if (!conta) throw new ErroCobranca("O pagamento online ainda não está disponível", 503);
  if (t.status === "CANCELADO") throw new ErroCobranca("Este torneio foi cancelado");
  const metodo = String(p.metodo ?? "").toUpperCase() as Metodo;
  if (metodo !== "PIX" && metodo !== "CARTAO") throw new ErroCobranca("Escolha Pix ou cartão");
  if (!metodosDoTorneio(t.cobrancaFormas).includes(metodo)) throw new ErroCobranca("Este torneio aceita só Pix");

  const cpf = metodo === "CARTAO" ? String(p.cpf ?? "").replace(/\D/g, "") : null;
  if (cpf !== null && !cpfValido(cpf)) throw new ErroCobranca("Informe um CPF válido");
  const cartao = metodo === "CARTAO" ? { token: String(p.cartao?.token ?? "").trim(), bandeira: String(p.cartao?.bandeira ?? "").trim() } : undefined;
  if (cartao && (!cartao.token || !cartao.bandeira)) throw new ErroCobranca("Preencha os dados do cartão");

  const [pagador] = await db.select({ nome: usuarios.nome, email: usuarios.email }).from(usuarios).where(eq(usuarios.id, p.usuarioId)).limit(1);
  if (!pagador) throw new ErroCobranca("Atleta não encontrado", 404);
  const email = [pagador.email, String(p.email ?? "")].map((e) => (e || "").trim()).find(emailValido);
  if (!email) throw new ErroCobranca("Informe um e-mail para o comprovante");

  const pedidos = Array.isArray(p.itens) ? new Set(p.itens.map((i: any) => chaveItem({ inscricaoId: String(i?.inscricaoId), usuarioId: String(i?.usuarioId) }))) : null;
  // uma cobranca de cartao em analise pode ter sido resolvida sem o aviso chegar
  await sincronizarPendentes(eq(cobrancasOnline.torneioId, t.id), "CARTAO");

  const preparo = await db.transaction(async (tx) => {
    // um pagamento por vez no torneio: dois cliques nao geram duas cobrancas
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`cobranca:${t.id}`}))`);
    const todos = await itensDoAtleta(t.id, p.usuarioId, tx);
    const escolhidos = todos.filter((i) => (pedidos ? pedidos.has(chaveItem(i)) : i.usuarioId === p.usuarioId && !i.pago));
    if (pedidos && escolhidos.length !== pedidos.size) throw new ErroCobranca("Uma das inscrições não foi encontrada");
    if (escolhidos.some((i) => i.pago)) throw new ErroCobranca("Uma das inscrições já está paga. Atualize a página.", 409);
    const itens = escolhidos.filter((i) => i.valor > 0);
    if (!itens.length) throw new ErroCobranca("Nenhuma inscrição a pagar");
    const total = itens.reduce((s, i) => s + centavos(i.valor), 0) / 100;
    // o Pix vence junto com a vaga; no fim do prazo e depois dele, vale o minimo do Mercado Pago (a rotina das vagas espera por ele)
    const prazo = Math.min(...itens.map((i) => i.prazo?.getTime() ?? Infinity));
    const pixMinutos = Math.max(PIX_MINIMO_MIN, Math.min(DIA_MS / MINUTO_MS, Math.floor((prazo - Date.now()) / MINUTO_MS)));

    const abertas = await tx
      .select({
        cobranca: cobrancasOnline,
        inscricaoId: cobrancaOnlineItens.inscricaoId,
        usuarioId: cobrancaOnlineItens.usuarioId,
        valor: cobrancaOnlineItens.valor,
      })
      .from(cobrancasOnline)
      .innerJoin(cobrancaOnlineItens, eq(cobrancaOnlineItens.cobrancaId, cobrancasOnline.id))
      .where(and(eq(cobrancasOnline.torneioId, t.id), inArray(cobrancasOnline.status, ["PENDENTE", "INCERTA"])));

    const chaves = new Set(itens.map(chaveItem));
    const agora = Date.now();
    const travada = abertas.find(
      (a) =>
        a.cobranca.metodo === "CARTAO" &&
        chaves.has(chaveItem(a)) &&
        ((a.cobranca.status === "PENDENTE" && a.cobranca.transacaoId) || agora - a.cobranca.criadoEm.getTime() < ESPERA_INCERTA_MS)
    );
    if (travada) throw new ErroCobranca("Há um pagamento no cartão em análise para esta inscrição. Aguarde a confirmação antes de pagar de novo.", 409);

    if (metodo === "PIX") {
      const porCobranca = new Map<string, typeof abertas>();
      for (const a of abertas) porCobranca.set(a.cobranca.id, [...(porCobranca.get(a.cobranca.id) ?? []), a]);
      for (const linhas of porCobranca.values()) {
        const c = linhas[0].cobranca;
        const igual =
          c.metodo === "PIX" &&
          c.status === "PENDENTE" &&
          c.pagadorUsuarioId === p.usuarioId &&
          Boolean(c.pixCopiaCola && c.expiraEm && c.expiraEm.getTime() > agora + FOLGA_PIX_MS) &&
          linhas.length === itens.length &&
          linhas.every((l) => itens.some((i) => chaveItem(i) === chaveItem(l) && centavos(i.valor) === centavos(Number(l.valor))));
        if (igual) return { existente: c.id };
      }
    }

    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(cobrancasOnline)
      .where(and(eq(cobrancasOnline.torneioId, t.id), eq(cobrancasOnline.pagadorUsuarioId, p.usuarioId), gt(cobrancasOnline.criadoEm, new Date(agora - 60 * 60 * 1000))));
    if (n >= MAX_POR_HORA) throw new ErroCobranca("Muitas tentativas de pagamento. Aguarde uma hora e tente de novo.", 429);

    const [nova] = await tx
      .insert(cobrancasOnline)
      .values({
        torneioId: t.id,
        pagadorUsuarioId: p.usuarioId,
        descricao: `${t.nome}: ${itens.map((i) => `${i.atleta} (${i.categoria})`).join(", ")}`,
        metodo,
        valor: total.toFixed(2),
        expiraEm: metodo === "PIX" ? new Date(agora + pixMinutos * MINUTO_MS) : null,
      })
      .returning({ id: cobrancasOnline.id, descricao: cobrancasOnline.descricao });
    await tx
      .insert(cobrancaOnlineItens)
      .values(itens.map((i) => ({ cobrancaId: nova.id, inscricaoId: i.inscricaoId, usuarioId: i.usuarioId, atletaNome: i.atleta, valor: i.valor.toFixed(2) })));
    return { nova, total, pixMinutos };
  });
  if (preparo.existente) return verCobranca(preparo.existente);
  const { nova, total, pixMinutos } = preparo as { nova: { id: string; descricao: string }; total: number; pixMinutos: number };

  try {
    const r = await criarPagamentoHub({
      conta,
      pedido: `INSC-${nova.id}`,
      valorCentavos: centavos(total),
      descricao: nova.descricao,
      cliente: { nome: pagador.nome, email, cpf },
      ip: p.ip,
      cartao,
      pixMinutos,
    });
    const expira = r.pixExpiraEm ? new Date(r.pixExpiraEm) : null;
    await db
      .update(cobrancasOnline)
      .set({
        transacaoId: r.transacaoId,
        pixCopiaCola: r.pixCopiaCola,
        ...(expira && !Number.isNaN(expira.getTime()) ? { expiraEm: expira } : {}),
        atualizadoEm: new Date(),
      })
      .where(eq(cobrancasOnline.id, nova.id));
    await aplicarSituacao(r);
  } catch (e) {
    if (!(e instanceof ErroHub)) throw e;
    console.error("Cobrança online:", nova.id, e.status, e.message);
    // no Pix nada foi pago ainda; no cartao sem resposta, pode ter sido
    const incerta = e.semResposta && metodo === "CARTAO";
    await db
      .update(cobrancasOnline)
      .set({ status: incerta ? "INCERTA" : "CANCELADA", atualizadoEm: new Date() })
      .where(and(eq(cobrancasOnline.id, nova.id), eq(cobrancasOnline.status, "PENDENTE")));
    if (incerta) throw new ErroCobranca("Não conseguimos confirmar o pagamento. Confira a fatura do cartão antes de tentar de novo e fale com a organização.", 502);
    if (e.codigo === "CARD_ATTEMPTS_EXCEEDED") throw new ErroCobranca("Muitas tentativas no cartão. Tente mais tarde ou pague com Pix.", 429);
    throw new ErroCobranca(metodo === "PIX" ? "Não foi possível gerar o Pix. Tente de novo em instantes." : "Não foi possível cobrar o cartão. Confira os dados ou use outro.", 502);
  }
  return verCobranca(nova.id);
}

/**
 * Grava a situacao vinda do hub e quita (ou reabre) as inscricoes. Pode repetir sem efeito:
 * aviso do hub, consulta da tela e conferencia do admin chegam aqui ao mesmo tempo.
 */
export async function aplicarSituacao(s: SituacaoHub) {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(cobrancasOnline).where(eq(cobrancasOnline.transacaoId, s.transacaoId)).for("update");
    if (!c) return null;
    const agora = new Date();
    const taxa = s.taxa != null ? { taxa: s.taxa.toFixed(2) } : {};
    const itens = await tx.select().from(cobrancaOnlineItens).where(eq(cobrancaOnlineItens.cobrancaId, c.id));

    if (s.status === "PAID" && c.status !== "PAGA" && c.status !== "DEVOLVIDA") {
      for (const i of itens) {
        const quitou = i.inscricaoId && i.usuarioId ? await quitar(tx, i.inscricaoId, i.usuarioId, i.valor) : "SEM_INSCRICAO";
        if (quitou !== "OK") await tx.update(cobrancaOnlineItens).set({ problema: quitou }).where(eq(cobrancaOnlineItens.id, i.id));
      }
      await tx.update(cobrancasOnline).set({ status: "PAGA", pagoEm: agora, atualizadoEm: agora, ...taxa }).where(eq(cobrancasOnline.id, c.id));
      return c.id;
    }

    if (s.status === "REFUNDED" && c.status !== "DEVOLVIDA") {
      await tx.update(cobrancasOnline).set({ status: "DEVOLVIDA", atualizadoEm: agora }).where(eq(cobrancasOnline.id, c.id));
      if (c.status !== "PAGA") return c.id;
      for (const i of itens) {
        if (i.problema || !i.inscricaoId || !i.usuarioId) continue;
        // pagou duas vezes e uma foi devolvida: a outra passa a valer
        const [outra] = await tx
          .select({ id: cobrancaOnlineItens.id })
          .from(cobrancaOnlineItens)
          .innerJoin(cobrancasOnline, eq(cobrancasOnline.id, cobrancaOnlineItens.cobrancaId))
          .where(
            and(
              eq(cobrancasOnline.status, "PAGA"),
              eq(cobrancaOnlineItens.inscricaoId, i.inscricaoId),
              eq(cobrancaOnlineItens.usuarioId, i.usuarioId),
              eq(cobrancaOnlineItens.problema, "DUPLICADO")
            )
          )
          .limit(1);
        if (outra) {
          await tx.update(cobrancaOnlineItens).set({ problema: null }).where(eq(cobrancaOnlineItens.id, outra.id));
          continue;
        }
        await tx
          .update(inscricaoPagamentos)
          .set({ pago: false, status: "PENDENTE" })
          .where(and(eq(inscricaoPagamentos.inscricaoId, i.inscricaoId), eq(inscricaoPagamentos.usuarioId, i.usuarioId)));
        await reabrirPrazo(tx, i.inscricaoId);
      }
      return c.id;
    }

    if (s.status === "CANCELED" && c.status === "PENDENTE") {
      await tx.update(cobrancasOnline).set({ status: "CANCELADA", atualizadoEm: agora }).where(eq(cobrancasOnline.id, c.id));
    } else if (s.status === "PAID" && c.taxa == null && s.taxa != null) {
      await tx.update(cobrancasOnline).set({ ...taxa, atualizadoEm: agora }).where(eq(cobrancasOnline.id, c.id));
    }
    return c.id;
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function quitar(tx: Tx, inscricaoId: string, usuarioId: string, valor: string): Promise<"OK" | "DUPLICADO" | "SEM_INSCRICAO" | "SEM_VAGA"> {
  const [naDupla] = await tx
    .select({ status: inscricoes.status, perdida: inscricoes.vagaPerdidaEm })
    .from(inscricoes)
    .innerJoin(equipeIntegrantes, and(eq(equipeIntegrantes.equipeId, inscricoes.equipeId), eq(equipeIntegrantes.usuarioId, usuarioId)))
    .where(eq(inscricoes.id, inscricaoId))
    .limit(1);
  if (!naDupla || (naDupla.status === "RECUSADA" && !naDupla.perdida)) return "SEM_INSCRICAO";
  if (!(await garantirAoPagar(tx, inscricaoId))) return "SEM_VAGA";
  // so quita se ainda nao estava paga (pela arena, na mao ou por outro Pix)
  const gravou = await tx
    .insert(inscricaoPagamentos)
    .values({ inscricaoId, usuarioId, pago: true, status: "PAGO", valorDevido: valor })
    .onConflictDoUpdate({
      target: [inscricaoPagamentos.inscricaoId, inscricaoPagamentos.usuarioId],
      set: { pago: true, status: "PAGO", valorDevido: valor },
      setWhere: eq(inscricaoPagamentos.pago, false),
    })
    .returning({ id: inscricaoPagamentos.id });
  return gravou.length ? "OK" : "DUPLICADO";
}

/** Aviso do hub: o corpo so diz qual transacao mudou; a situacao e sempre consultada. */
export async function receberAviso(transacaoId: string) {
  const [c] = await db.select({ id: cobrancasOnline.id }).from(cobrancasOnline).where(eq(cobrancasOnline.transacaoId, transacaoId)).limit(1);
  if (!c) return false;
  await aplicarSituacao(await consultarPagamentoHub(transacaoId));
  return true;
}

/** Antes de derrubar vagas: busca pagamentos cujo aviso nao chegou. Devolve as inscricoes que nao deu para conferir. */
export async function conferirPagamentosDasInscricoes(ids: string[]) {
  const linhas = await db
    .select({ inscricaoId: cobrancaOnlineItens.inscricaoId, transacaoId: cobrancasOnline.transacaoId })
    .from(cobrancaOnlineItens)
    .innerJoin(cobrancasOnline, eq(cobrancasOnline.id, cobrancaOnlineItens.cobrancaId))
    .where(and(inArray(cobrancaOnlineItens.inscricaoId, ids), eq(cobrancasOnline.status, "PENDENTE"), sql`${cobrancasOnline.transacaoId} is not null`));
  const falhou = new Set<string>();
  await Promise.all(
    [...new Set(linhas.map((l) => l.transacaoId!))].map(async (transacaoId) => {
      try {
        await aplicarSituacao(await consultarPagamentoHub(transacaoId));
      } catch (e) {
        console.error("Conferência antes de liberar a vaga:", transacaoId, (e as Error).message);
        for (const l of linhas) if (l.transacaoId === transacaoId) falhou.add(l.inscricaoId!);
      }
    })
  );
  return falhou;
}

/** Confere no hub o que ainda pode mudar; falha de consulta nao derruba a tela. */
async function sincronizarPendentes(filtro: ReturnType<typeof eq>, metodo?: Metodo) {
  const linhas = await db
    .select({ transacaoId: cobrancasOnline.transacaoId })
    .from(cobrancasOnline)
    .where(
      and(
        filtro,
        sql`${cobrancasOnline.transacaoId} is not null`,
        metodo ? eq(cobrancasOnline.metodo, metodo) : undefined,
        or(
          eq(cobrancasOnline.status, "PENDENTE"),
          and(eq(cobrancasOnline.status, "PAGA"), isNull(cobrancasOnline.taxa), gt(cobrancasOnline.pagoEm, new Date(Date.now() - 7 * DIA_MS)))
        )
      )
    )
    .orderBy(asc(cobrancasOnline.atualizadoEm))
    .limit(15);
  await Promise.all(
    linhas.map(async (l) => {
      try {
        const id = await aplicarSituacao(await consultarPagamentoHub(l.transacaoId!));
        // vai para o fim da fila da proxima conferencia
        if (id) await db.update(cobrancasOnline).set({ atualizadoEm: new Date() }).where(eq(cobrancasOnline.id, id));
      } catch (e) {
        console.error("Conferência de pagamento:", l.transacaoId, (e as Error).message);
      }
    })
  );
}

async function verCobranca(id: string) {
  const [c] = await db.select().from(cobrancasOnline).where(eq(cobrancasOnline.id, id)).limit(1);
  if (!c) throw new ErroCobranca("Pagamento não encontrado", 404);
  const itens = await db.select({ nome: cobrancaOnlineItens.atletaNome }).from(cobrancaOnlineItens).where(eq(cobrancaOnlineItens.cobrancaId, id));
  return {
    id: c.id,
    atletas: [...new Set(itens.map((i) => i.nome))],
    metodo: c.metodo,
    status: c.status,
    valor: Number(c.valor),
    pixCopiaCola: c.status === "PENDENTE" ? c.pixCopiaCola : null,
    expiraEm: c.expiraEm,
    pagoEm: c.pagoEm,
  };
}

/** Situacao para a tela de quem paga; enquanto pendente, confere no Mercado Pago. */
export async function acompanharCobranca(id: string, usuarioId: string, torneioId?: string) {
  const [c] = await db.select().from(cobrancasOnline).where(eq(cobrancasOnline.id, id)).limit(1);
  if (!c || c.pagadorUsuarioId !== usuarioId || (torneioId && c.torneioId !== torneioId)) throw new ErroCobranca("Pagamento não encontrado", 404);
  if (c.status === "PENDENTE") await sincronizarPendentes(eq(cobrancasOnline.id, id));
  return verCobranca(id);
}

export type QuemCobra = "ARENA" | "PLAY" | "ORGANIZADOR";
const quemCobra = (por: "ARENA" | "PLAY", contaId: string | null): QuemCobra => (por === "PLAY" && contaId ? "ORGANIZADOR" : por);

/** Configuracao da cobranca para a tela da organizacao. */
export async function verConfiguracao(torneioId: string) {
  const t = await torneioQueCobra(torneioId);
  const [org] = await db.select({ nome: usuarios.nome }).from(usuarios).where(eq(usuarios.id, t.organizadorId)).limit(1);
  const atual = t.cobrancaPor === "PLAY" ? await recebedor(t.cobrancaContaId) : null;
  return {
    cobrancaPor: quemCobra(t.cobrancaPor, t.cobrancaContaId),
    cobrancaFormas: t.cobrancaFormas,
    vagaPrazoHoras: t.vagaPrazoHoras,
    playDisponivel: Boolean(contaDoPlay()),
    organizador: { id: t.organizadorId, nome: org?.nome ?? "", temConta: Boolean(await contaDoOrganizador(t.organizadorId)) },
    /** dono da conta em uso; pode nao ser mais o organizador principal */
    recebedor: atual ? { nome: atual.nome, pronto: Boolean(atual.conta) } : null,
  };
}

/** Os links de pagamento do torneio funcionam agora. */
export async function cobrancaNoAr(t: { cobrancaPor: string; cobrancaContaId: string | null; status: string }) {
  return t.cobrancaPor === "PLAY" && t.status !== "CANCELADO" && Boolean((await recebedor(t.cobrancaContaId)).conta);
}

/** Pagamentos online do torneio para o organizador, com os que precisam de atencao. */
export async function listarCobrancas(torneioId: string) {
  await sincronizarPendentes(eq(cobrancasOnline.torneioId, torneioId));
  const linhas = await db
    .select({ c: cobrancasOnline, pagador: usuarios.nome })
    .from(cobrancasOnline)
    .leftJoin(usuarios, eq(usuarios.id, cobrancasOnline.pagadorUsuarioId))
    .where(eq(cobrancasOnline.torneioId, torneioId))
    .orderBy(desc(cobrancasOnline.criadoEm));
  const itens = linhas.length
    ? await db.select().from(cobrancaOnlineItens).where(inArray(cobrancaOnlineItens.cobrancaId, linhas.map((l) => l.c.id)))
    : [];
  return linhas.map(({ c, pagador }) => ({
    id: c.id,
    pagador,
    metodo: c.metodo,
    status: c.status,
    valor: Number(c.valor),
    taxa: c.taxa == null ? null : Number(c.taxa),
    criadoEm: c.criadoEm,
    pagoEm: c.pagoEm,
    itens: itens.filter((i) => i.cobrancaId === c.id).map((i) => ({ atleta: i.atletaNome, valor: Number(i.valor), problema: i.problema })),
  }));
}

/**
 * Troca quem cobra ou as formas aceitas. Quem cobra so muda antes do primeiro pagamento:
 * o repasse da etapa parte de um lado so. ORGANIZADOR e a cobranca online na conta dele:
 * no banco, PLAY com a conta preenchida.
 */
export async function definirCobranca(torneioId: string, d: { cobrancaPor?: unknown; cobrancaFormas?: unknown; vagaPrazoHoras?: unknown }) {
  const naContaDele = d.cobrancaPor === "ORGANIZADOR";
  const por = d.cobrancaPor === "PLAY" || naContaDele ? "PLAY" : "ARENA";
  const formas = d.cobrancaFormas === "PIX_CARTAO" ? "PIX_CARTAO" : "PIX";
  const t = await torneioQueCobra(torneioId);
  const contaId = naContaDele ? await contaDoOrganizador(t.organizadorId) : null;
  if (naContaDele && !contaId) throw new ErroCobranca("O organizador principal deste torneio ainda não cadastrou a conta do Mercado Pago dele em Recebimentos");
  if (contaId) {
    const [etapa] = await db.select({ id: ligaEtapas.id }).from(ligaEtapas).where(eq(ligaEtapas.torneioId, torneioId)).limit(1);
    if (etapa) throw new ErroCobranca("Etapa de liga divide o valor com a arena sede: escolha a arena ou o Play Na Quadra");
  }
  if (por !== t.cobrancaPor || contaId !== t.cobrancaContaId) {
    if (por === "PLAY" && !contaId && !contaDoPlay()) throw new ErroCobranca("Cadastre no servidor a conta do Mercado Pago do Play Na Quadra antes de usar a cobrança online");
    await sincronizarPendentes(eq(cobrancasOnline.torneioId, torneioId));
    const [paga] = await db
      .select({ id: inscricaoPagamentos.id })
      .from(inscricaoPagamentos)
      .innerJoin(inscricoes, eq(inscricoes.id, inscricaoPagamentos.inscricaoId))
      .where(and(eq(inscricoes.torneioId, torneioId), eq(inscricaoPagamentos.pago, true)))
      .limit(1);
    if (paga) throw new ErroCobranca("Já há inscrição paga neste torneio: não dá mais para trocar quem cobra");
    // sem transacao no hub (nao respondeu), so segura por um dia
    const aindaPodeReceber = or(
      eq(cobrancasOnline.status, "PAGA"),
      and(eq(cobrancasOnline.status, "PENDENTE"), sql`${cobrancasOnline.transacaoId} is not null`),
      and(inArray(cobrancasOnline.status, ["PENDENTE", "INCERTA"]), gt(cobrancasOnline.criadoEm, new Date(Date.now() - DIA_MS)))
    );
    const [aberta] = await db
      .select({ id: cobrancasOnline.id })
      .from(cobrancasOnline)
      .where(and(eq(cobrancasOnline.torneioId, torneioId), aindaPodeReceber))
      .limit(1);
    if (aberta) throw new ErroCobranca("Há pagamento online em aberto neste torneio (um Pix gerado vale por 24 horas): não dá para trocar quem cobra agora");
  }
  // sem a cobranca online nao da para saber na hora quem pagou
  const horas = por !== "PLAY" ? null : d.vagaPrazoHoras === undefined ? t.vagaPrazoHoras : d.vagaPrazoHoras === null ? null : Number(d.vagaPrazoHoras);
  if (horas !== null && !PRAZOS_VAGA.includes(horas as any)) throw new ErroCobranca("Escolha um prazo da lista");
  await db.transaction(async (tx) => {
    await tx.update(torneios).set({ cobrancaPor: por, cobrancaContaId: contaId, cobrancaFormas: formas, vagaPrazoHoras: horas, atualizadoEm: new Date() }).where(eq(torneios.id, torneioId));
    // sem prazo, quem tinha vaga reservada fica com ela
    if (horas === null && t.vagaPrazoHoras) {
      await tx
        .update(inscricoes)
        .set({ status: "APROVADA", vagaPrazo: null, vagaLembreteEm: null })
        .where(and(eq(inscricoes.torneioId, torneioId), eq(inscricoes.status, "PENDENTE"), sql`${inscricoes.vagaPrazo} is not null`));
    }
  });
  return { cobrancaPor: quemCobra(por, contaId), cobrancaFormas: formas, vagaPrazoHoras: horas };
}
