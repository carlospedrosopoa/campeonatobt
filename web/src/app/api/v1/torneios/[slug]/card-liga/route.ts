import { NextRequest, NextResponse } from "next/server";
import { gerarCapaLigaWebp, gerarCardLigaPng, gerarFaixaArenasPng } from "@/lib/card-servidor";
import { requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { cardLigaDoTorneio, logosArenasDaTemporada } from "@/services/card-liga.service";
import { torneiosService } from "@/services/torneios.service";

export const runtime = "nodejs";

/** Imagem da etapa da Liga: o fundo dos cards; ?tipo=divulgacao, o card pronto; ?tipo=capa ou faixa, a capa do torneio; ?tipo=arenas, a tira com os logos das arenas. Etapa oculta: so quem administra. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const torneio = await torneiosService.buscarPorSlug(slug);
    if (!torneio) return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
    if (torneio.oculto) {
      const acesso = await requireTournamentAdminBySlug(slug);
      if ("response" in acesso) return acesso.response;
    }
    const liga = await cardLigaDoTorneio(torneio.id);
    if (!liga) return NextResponse.json({ error: "Este torneio não é etapa de uma liga" }, { status: 404 });

    const tipo = request.nextUrl.searchParams.get("tipo");
    if (tipo === "capa" || tipo === "faixa") {
      return new NextResponse(new Uint8Array(await gerarCapaLigaWebp(liga, tipo)), {
        headers: { "Content-Type": "image/webp", "Cache-Control": torneio.oculto ? "private, no-store" : "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
      });
    }
    const png =
      tipo === "arenas"
        ? await gerarFaixaArenasPng(await logosArenasDaTemporada(torneio.id))
        : await gerarCardLigaPng(liga, tipo === "divulgacao" ? "divulgacao" : "fundo");
    return new NextResponse(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": torneio.oculto ? "private, no-store" : "public, max-age=60" },
    });
  } catch (error) {
    console.error("Erro ao gerar card da liga:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
