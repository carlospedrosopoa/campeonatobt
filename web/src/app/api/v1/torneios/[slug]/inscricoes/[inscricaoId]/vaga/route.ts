import { NextRequest, NextResponse, after } from "next/server";
import { requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { ErroVaga, ajustarVaga } from "@/services/vagas.service";
import { processarVagas } from "@/services/vagas-rotina.service";

/** { acao: GARANTIR | PRAZO | PRIMEIRO_DA_FILA } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string; inscricaoId: string }> }) {
  const { slug, inscricaoId } = await params;
  const acesso = await requireTournamentAdminBySlug(slug);
  if ("response" in acesso) return acesso.response;
  const body = await request.json().catch(() => null);
  try {
    const r = await ajustarVaga(acesso.torneio.id, inscricaoId, body?.acao);
    after(() => processarVagas(r.categoriaId));
    return NextResponse.json({ ok: true, status: r.status }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ErroVaga) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("Erro ao ajustar vaga:", e);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
