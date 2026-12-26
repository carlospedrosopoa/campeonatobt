import { NextRequest, NextResponse } from "next/server";
import { requireGlobalAdmin } from "@/lib/torneio-admin-auth";
import { resumoAcessos } from "@/services/liga-acessos.service";

/** ?dias=1|7|30 (com hoje); sem dias, desde o inicio da contagem. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    const dias = Number(request.nextUrl.searchParams.get("dias"));
    const resumo = await resumoAcessos((await params).id, [1, 7, 30].includes(dias) ? dias : null);
    return NextResponse.json(resumo, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Erro nos acessos da liga:", e);
    return NextResponse.json({ error: "Não foi possível carregar os acessos" }, { status: 500 });
  }
}
