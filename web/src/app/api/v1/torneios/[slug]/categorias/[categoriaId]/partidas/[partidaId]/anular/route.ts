import { NextRequest, NextResponse } from "next/server";
import { and, eq, not } from "drizzle-orm";
import { requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { categoriasService } from "@/services/categorias.service";
import { db } from "@/db";
import { partidas, placarSubmissoes } from "@/db/schema";

/**
 * Anula (ou reativa) um jogo da fase de grupos / rodadas.
 * Jogo anulado fica com status CANCELADA, sem placar e sem vencedor: ninguem pontua e ele nao entra
 * na classificacao, no historico de confrontos nem nas estatisticas (todas contam so FINALIZADA/WO).
 * Body: { anular: boolean } (false = reativar, volta para AGENDADA).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; categoriaId: string; partidaId: string }> }
) {
  try {
    const { slug, categoriaId, partidaId } = await params;
    const acesso = await requireTournamentAdminBySlug(slug);
    if ("response" in acesso) return acesso.response;
    const { torneio } = acesso;

    const categoria = await categoriasService.buscarPorId(categoriaId);
    if (!categoria || categoria.torneioId !== torneio.id) {
      return NextResponse.json({ error: "Categoria não encontrada" }, { status: 404 });
    }

    const [partida] = await db
      .select({ id: partidas.id, fase: partidas.fase, status: partidas.status })
      .from(partidas)
      .where(and(eq(partidas.id, partidaId), eq(partidas.torneioId, torneio.id), eq(partidas.categoriaId, categoriaId)))
      .limit(1);
    if (!partida) return NextResponse.json({ error: "Partida não encontrada" }, { status: 404 });

    const body = await request.json().catch(() => null);
    const anular = body?.anular !== false;

    if (partida.fase !== "GRUPOS") {
      return NextResponse.json(
        { error: "Jogo de mata-mata não pode ser anulado, porque ele define quem avança. Use W.O. ou lance o placar." },
        { status: 400 }
      );
    }

    const [mataMata] = await db
      .select({ id: partidas.id })
      .from(partidas)
      .where(and(eq(partidas.torneioId, torneio.id), eq(partidas.categoriaId, categoriaId), not(eq(partidas.fase, "GRUPOS"))))
      .limit(1);
    if (mataMata) {
      return NextResponse.json(
        { error: `Não é possível ${anular ? "anular" : "reativar"} jogos da classificação depois que o mata-mata foi gerado.` },
        { status: 400 }
      );
    }

    if (!anular) {
      if (partida.status !== "CANCELADA") return NextResponse.json({ error: "Este jogo não está anulado" }, { status: 400 });
      const [updated] = await db
        .update(partidas)
        .set({ status: "AGENDADA", atualizadoEm: new Date() })
        .where(eq(partidas.id, partidaId))
        .returning();
      return NextResponse.json({ partida: updated });
    }

    if (partida.status === "CANCELADA") return NextResponse.json({ error: "Este jogo já está anulado" }, { status: 400 });

    const agora = new Date();
    const updated = await db.transaction(async (tx) => {
      const [p] = await tx
        .update(partidas)
        .set({
          status: "CANCELADA",
          vencedorId: null,
          placarA: 0,
          placarB: 0,
          detalhesPlacar: null as any,
          finalizadoEm: null,
          atualizadoEm: agora,
        })
        .where(eq(partidas.id, partidaId))
        .returning();
      await tx
        .update(placarSubmissoes)
        .set({ status: "CANCELADA", canceladoEm: agora, canceladoMotivo: "Jogo anulado pelo administrador", atualizadoEm: agora })
        .where(and(eq(placarSubmissoes.partidaId, partidaId), eq(placarSubmissoes.status, "PENDENTE")));
      return p;
    });

    return NextResponse.json({ partida: updated });
  } catch (error: any) {
    const msg = typeof error?.message === "string" ? error.message : "Erro interno do servidor";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
