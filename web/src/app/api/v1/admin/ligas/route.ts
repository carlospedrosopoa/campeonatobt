import { NextRequest, NextResponse } from "next/server";
import { requireGlobalAdmin } from "@/lib/torneio-admin-auth";
import { ErroLiga, criarLiga, listarLigas, opcoesRanking } from "@/services/ligas.service";

export async function GET() {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  const [lista, rankings] = await Promise.all([listarLigas(), opcoesRanking()]);
  return NextResponse.json({ ligas: lista, rankings }, { headers: { "Cache-Control": "no-store" } });
}

/** Body: { nome, descricao?, logoUrl?, rankingId? } */
export async function POST(request: NextRequest) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    return NextResponse.json(await criarLiga((await request.json().catch(() => null)) ?? {}), { status: 201 });
  } catch (e) {
    if (e instanceof ErroLiga) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("Erro ao criar liga:", e);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
