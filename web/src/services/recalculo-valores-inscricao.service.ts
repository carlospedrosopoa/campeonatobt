import { db } from "@/db";
import { categorias, inscricaoPagamentos, inscricoes, torneios, usuarios } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

export type AlteracaoValorInscricao = {
  pagamentoId: string;
  atletaNome: string;
  categoriaNome: string;
  ordem: number; // 1 = primeira inscricao do atleta no torneio
  valorAtual: string | null;
  valorNovo: string | null;
};

function emCentavos(v: string | number | null | undefined) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/**
 * Recalcula o valor devido das inscricoes NAO pagas com os valores atuais do torneio:
 * a 1a inscricao do atleta (pela data) usa o valor da primeira inscricao e as demais o valor adicional,
 * caindo no valor da categoria quando o torneio nao define. Pagamentos ja pagos nunca mudam.
 */
export async function recalcularValoresInscricao(torneioId: string, aplicar: boolean) {
  const [torneio] = await db
    .select({ valorPrimeira: torneios.valorPrimeiraInscricao, valorAdicional: torneios.valorInscricaoAdicional })
    .from(torneios)
    .where(eq(torneios.id, torneioId))
    .limit(1);
  if (!torneio) throw new Error("Torneio não encontrado");

  const linhas = await db
    .select({
      pagamentoId: inscricaoPagamentos.id,
      usuarioId: inscricaoPagamentos.usuarioId,
      pago: inscricaoPagamentos.pago,
      valorDevido: inscricaoPagamentos.valorDevido,
      inscricaoId: inscricoes.id,
      dataInscricao: inscricoes.dataInscricao,
      status: inscricoes.status,
      categoriaNome: categorias.nome,
      valorCategoria: categorias.valorInscricao,
      atletaNome: usuarios.nome,
    })
    .from(inscricaoPagamentos)
    .innerJoin(inscricoes, eq(inscricaoPagamentos.inscricaoId, inscricoes.id))
    .innerJoin(categorias, eq(inscricoes.categoriaId, categorias.id))
    .innerJoin(usuarios, eq(inscricaoPagamentos.usuarioId, usuarios.id))
    .where(and(eq(inscricoes.torneioId, torneioId), inArray(inscricoes.status, ["PENDENTE", "APROVADA", "FILA_ESPERA"])));

  const porAtleta = new Map<string, typeof linhas>();
  for (const l of linhas) {
    const lista = porAtleta.get(l.usuarioId) ?? [];
    lista.push(l);
    porAtleta.set(l.usuarioId, lista);
  }

  const alteracoes: AlteracaoValorInscricao[] = [];
  for (const lista of porAtleta.values()) {
    lista.sort((a, b) => a.dataInscricao.getTime() - b.dataInscricao.getTime() || a.inscricaoId.localeCompare(b.inscricaoId));
    lista.forEach((l, idx) => {
      if (l.pago) return;
      const novo = idx === 0 ? torneio.valorPrimeira ?? l.valorCategoria : torneio.valorAdicional ?? l.valorCategoria;
      if (emCentavos(novo) === emCentavos(l.valorDevido)) return;
      alteracoes.push({
        pagamentoId: l.pagamentoId,
        atletaNome: l.atletaNome,
        categoriaNome: l.categoriaNome,
        ordem: idx + 1,
        valorAtual: l.valorDevido,
        valorNovo: novo ?? null,
      });
    });
  }
  alteracoes.sort((a, b) => a.atletaNome.localeCompare(b.atletaNome, "pt-BR") || a.ordem - b.ordem);

  if (aplicar && alteracoes.length > 0) {
    await db.transaction(async (tx) => {
      for (const a of alteracoes) {
        await tx
          .update(inscricaoPagamentos)
          .set({ valorDevido: a.valorNovo })
          .where(and(eq(inscricaoPagamentos.id, a.pagamentoId), eq(inscricaoPagamentos.pago, false)));
      }
    });
  }

  return { alteracoes, aplicado: aplicar };
}
