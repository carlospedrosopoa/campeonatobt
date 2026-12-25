import { NextRequest, NextResponse } from "next/server";
import { gerarCapaDivulgacaoJpg } from "@/lib/card-servidor";
import { buscarLigaPublica } from "@/services/liga-publica.service";

export const runtime = "nodejs";

/** Imagem que aparece quando alguem manda o link da pagina da liga (WhatsApp, redes). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const liga = await buscarLigaPublica((await params).slug, request.nextUrl.searchParams.get("previa") ?? undefined);
    if (!liga) return NextResponse.json({ error: "Liga não encontrada" }, { status: 404 });
    return new NextResponse(new Uint8Array(await gerarCapaDivulgacaoJpg(liga)), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": liga.previa ? "private, no-store" : "public, max-age=300, s-maxage=3600" },
    });
  } catch (error) {
    console.error("Erro ao gerar capa da liga:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
