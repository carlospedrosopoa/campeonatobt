import { and, asc, eq, inArray, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { categorias, cobrancaOnlineItens, cobrancasOnline, equipeIntegrantes, inscricaoPagamentos, inscricoes, torneios } from "@/db/schema";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import { emSilencio, momentoDoLembrete, textoDoPrazo } from "@/lib/vaga-prazo";
import { conferirPagamentosDasInscricoes } from "@/services/cobranca-online.service";
import { torneioComunicacoesService } from "@/services/torneio-comunicacoes.service";
import { camposDaVaga, filaDaCategoria, regraDaCategoria, temJogos, travarVagas, vagasLivres } from "@/services/vagas.service";

const HORA_MS = 3_600_000;
// Mercado Pago fora do ar: a vaga vencida espera a conferencia por este tempo
const TOLERANCIA_SEM_CONFERIR_MS = 6 * HORA_MS;

type Evento = { tipo: "RESERVOU" | "FILA" | "SUBIU" | "LEMBRETE" | "CAIU"; inscricaoId: string; prazo: Date | null };

const semNinguemPago = sql`not exists (select 1 from inscricao_pagamentos p where p.inscricao_id = ${inscricoes.id} and p.pago)`;

/**
 * Chama a lista de espera, derruba as vagas vencidas que ela precisar e lembra quem esta perto do prazo.
 * Prazo vencido sem ninguem esperando nao derruba: a dupla segue inscrita e ainda pode pagar.
 * Pode rodar junto ou repetir: cada categoria e travada. De noite (22h as 9h) nada acontece.
 */
export async function processarVagas(categoriaId?: string, agora = new Date()) {
  if (emSilencio(agora)) return { categorias: 0, eventos: 0 };
  const lista = await db
    .selectDistinct({ id: categorias.id })
    .from(categorias)
    .innerJoin(torneios, eq(torneios.id, categorias.torneioId))
    .innerJoin(inscricoes, eq(inscricoes.categoriaId, categorias.id))
    .where(
      and(
        isNotNull(torneios.vagaPrazoHoras),
        eq(torneios.cobrancaPor, "PLAY"),
        notInArray(torneios.status, ["CANCELADO", "FINALIZADO"]),
        or(eq(inscricoes.status, "FILA_ESPERA"), and(eq(inscricoes.status, "PENDENTE"), isNotNull(inscricoes.vagaPrazo))),
        categoriaId ? eq(categorias.id, categoriaId) : undefined
      )
    );
  const eventos: Evento[] = [];
  for (const c of lista) {
    try {
      eventos.push(...(await processarCategoria(c.id, agora)));
    } catch (e) {
      console.error("[vagas] categoria", c.id, e);
    }
  }
  for (const e of eventos) await avisar(e);
  return { categorias: lista.length, eventos: eventos.length };
}

async function processarCategoria(categoriaId: string, agora: Date): Promise<Evento[]> {
  const vencidas = and(eq(inscricoes.categoriaId, categoriaId), eq(inscricoes.status, "PENDENTE"), lte(inscricoes.vagaPrazo, agora), semNinguemPago);
  // um pagamento pode ter caido sem o aviso chegar: confere no fim do prazo, mesmo sem ninguem esperando
  const candidatas = await db.select({ id: inscricoes.id }).from(inscricoes).where(vencidas);
  const semConferir = candidatas.length ? await conferirPagamentosDasInscricoes(candidatas.map((c) => c.id)) : new Set<string>();

  return db.transaction(async (tx) => {
    await travarVagas(tx, categoriaId);
    const regra = await regraDaCategoria(categoriaId, tx);
    if (!regra || (await temJogos(tx, categoriaId))) return [];
    const eventos: Evento[] = [];

    const fila = await filaDaCategoria(tx, categoriaId);
    const faltam = fila.length - (await vagasLivres(tx, regra));
    // sai primeiro quem venceu ha mais tempo
    const aDerrubar =
      faltam > 0
        ? await tx
            .select({ id: inscricoes.id, prazo: inscricoes.vagaPrazo })
            .from(inscricoes)
            .where(vencidas)
            .orderBy(asc(inscricoes.vagaPrazo), asc(inscricoes.dataInscricao), asc(inscricoes.id))
        : [];
    const emPagamento = aDerrubar.length ? await comPagamentoEmAndamento(tx, aDerrubar.map((a) => a.id), agora) : new Set<string>();
    const caem = aDerrubar
      .filter((a) => !emPagamento.has(a.id) && !(semConferir.has(a.id) && agora.getTime() - a.prazo!.getTime() < TOLERANCIA_SEM_CONFERIR_MS))
      .slice(0, Math.max(0, faltam));
    if (caem.length) {
      await tx
        .update(inscricoes)
        .set({ ...camposDaVaga("RECUSADA", regra), vagaPerdidaEm: agora })
        .where(inArray(inscricoes.id, caem.map((c) => c.id)));
      eventos.push(...caem.map((c) => ({ tipo: "CAIU" as const, inscricaoId: c.id, prazo: null })));
    }

    const livres = await vagasLivres(tx, regra);
    for (const f of fila.slice(0, livres === Infinity ? undefined : Math.max(0, livres))) {
      const [{ total }] = await tx
        .select({ total: sql<string>`coalesce(sum(coalesce(${inscricaoPagamentos.valorDevido}, ${categorias.valorInscricao}, 0)), 0)` })
        .from(equipeIntegrantes)
        .innerJoin(categorias, eq(categorias.id, categoriaId))
        .leftJoin(inscricaoPagamentos, and(eq(inscricaoPagamentos.inscricaoId, f.id), eq(inscricaoPagamentos.usuarioId, equipeIntegrantes.usuarioId)))
        .where(eq(equipeIntegrantes.equipeId, f.equipeId));
      const campos = camposDaVaga(Number(total) > 0 ? "PENDENTE" : "APROVADA", regra, agora);
      await tx.update(inscricoes).set(campos).where(eq(inscricoes.id, f.id));
      eventos.push({ tipo: "SUBIU", inscricaoId: f.id, prazo: campos.vagaPrazo });
    }

    const semLembrete = await tx
      .select({ id: inscricoes.id, prazo: inscricoes.vagaPrazo })
      .from(inscricoes)
      .where(
        and(
          eq(inscricoes.categoriaId, categoriaId),
          eq(inscricoes.status, "PENDENTE"),
          sql`${inscricoes.vagaPrazo} > ${agora.toISOString()}::timestamptz`,
          isNull(inscricoes.vagaLembreteEm),
          semNinguemPago
        )
      );
    for (const l of semLembrete) {
      const quando = momentoDoLembrete(l.prazo!, regra.horas);
      if (!quando || quando > agora) continue;
      await tx.update(inscricoes).set({ vagaLembreteEm: agora }).where(eq(inscricoes.id, l.id));
      eventos.push({ tipo: "LEMBRETE", inscricaoId: l.id, prazo: l.prazo });
    }
    return eventos;
  });
}

/** Cartao em analise e Pix gerado no fim do prazo seguram a vaga ate a resposta. */
async function comPagamentoEmAndamento(tx: Pick<typeof db, "select">, ids: string[], agora: Date) {
  const depoisDe = (ms: number) => sql`${cobrancasOnline.criadoEm} > ${new Date(agora.getTime() - ms).toISOString()}::timestamptz`;
  const linhas = await tx
    .select({ id: cobrancaOnlineItens.inscricaoId })
    .from(cobrancaOnlineItens)
    .innerJoin(cobrancasOnline, eq(cobrancasOnline.id, cobrancaOnlineItens.cobrancaId))
    .where(
      and(
        inArray(cobrancaOnlineItens.inscricaoId, ids),
        or(
          and(eq(cobrancasOnline.metodo, "PIX"), eq(cobrancasOnline.status, "PENDENTE"), sql`${cobrancasOnline.expiraEm} > ${agora.toISOString()}::timestamptz`),
          and(eq(cobrancasOnline.metodo, "CARTAO"), eq(cobrancasOnline.status, "PENDENTE"), or(isNotNull(cobrancasOnline.transacaoId), depoisDe(HORA_MS))),
          // sem resposta do Mercado Pago: da um dia para a organizacao conferir
          and(eq(cobrancasOnline.status, "INCERTA"), depoisDe(24 * HORA_MS))
        )
      )
    );
  return new Set(linhas.map((l) => l.id!));
}

/** Aviso de quem acabou de se inscrever (so no app: quem se inscreveu ja viu na tela, o parceiro nao). */
export async function avisarNovaInscricao(i: { id: string; status: string; vagaPrazo: Date | null }) {
  if (i.status === "PENDENTE" && i.vagaPrazo) await avisar({ tipo: "RESERVOU", inscricaoId: i.id, prazo: i.vagaPrazo });
  else if (i.status === "FILA_ESPERA") await avisar({ tipo: "FILA", inscricaoId: i.id, prazo: null });
}

async function avisar({ tipo, inscricaoId, prazo }: Evento) {
  try {
    const linhas = await db
      .select({
        torneioId: torneios.id,
        torneio: torneios.nome,
        organizadorId: torneios.organizadorId,
        categoriaId: categorias.id,
        categoria: categorias.nome,
        usuarioId: equipeIntegrantes.usuarioId,
      })
      .from(inscricoes)
      .innerJoin(torneios, eq(torneios.id, inscricoes.torneioId))
      .innerJoin(categorias, eq(categorias.id, inscricoes.categoriaId))
      .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, inscricoes.equipeId))
      .where(eq(inscricoes.id, inscricaoId));
    const t = linhas[0];
    if (!t) return;
    const app = getAppAtletaUrl();
    const pagar = `Basta um dos dois pagar para garantir a vaga: ${app}/app/atleta/torneios/${t.torneioId}/pagar`;
    const ate = prazo ? textoDoPrazo(prazo) : "";
    const depois = "Depois disso, vocês continuam inscritos, mas perdem a vaga se a categoria encher e outra dupla estiver esperando.";
    const [titulo, texto] = {
      RESERVOU: ["Vaga reservada", `Pague até ${ate} para garantir. ${depois}\n${pagar}`],
      FILA: ["Vocês estão na lista de espera", "A categoria está cheia. Se abrir uma vaga, avisamos vocês aqui. Não é preciso pagar nada agora."],
      SUBIU: prazo ? ["Abriu uma vaga para vocês!", `Pague até ${ate} para garantir. ${depois}\n${pagar}`] : ["Abriu uma vaga para vocês!", "A inscrição está confirmada."],
      LEMBRETE: ["Sua vaga ainda não está garantida", `O prazo para pagar termina ${ate}. ${depois}\n${pagar}`],
      CAIU: ["A vaga de vocês foi liberada", `O prazo para pagar terminou, a categoria encheu e a vaga passou para outra dupla. Se ainda quiserem jogar, façam uma nova inscrição para entrar na lista de espera: ${app}/app/atleta/torneios`],
    }[tipo];
    await torneioComunicacoesService.criarComunicacao({
      torneioId: t.torneioId,
      torneioNome: t.torneio,
      criadoPorId: t.organizadorId,
      categoriaId: t.categoriaId,
      titulo,
      mensagem: `${t.categoria}\n${texto}`,
      enviarWhatsapp: tipo === "SUBIU" || tipo === "LEMBRETE" || tipo === "CAIU",
      publicarNoApp: true,
      usuarioIds: linhas.map((l) => l.usuarioId),
    });
  } catch (e) {
    console.error("[vagas] aviso", tipo, inscricaoId, e);
  }
}
