import { NextRequest, NextResponse } from "next/server";
import { negarCriadorSmart, requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { recalcularValoresInscricao } from "@/services/recalculo-valores-inscricao.service";

/** POST { aplicar?: boolean } — sem aplicar, so devolve a previa das mudancas. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const acesso = await requireTournamentAdminBySlug(slug);
    if ("response" in acesso) return acesso.response;
    const negado = negarCriadorSmart(acesso);
    if (negado) return negado;
    const body = (await request.json().catch(() => null)) as { aplicar?: boolean } | null;
    const resultado = await recalcularValoresInscricao(acesso.torneio.id, body?.aplicar === true);
    return NextResponse.json(resultado);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha ao recalcular valores" }, { status: 400 });
  }
}
