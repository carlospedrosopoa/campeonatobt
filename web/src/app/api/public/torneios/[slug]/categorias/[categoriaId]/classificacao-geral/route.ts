import { NextRequest, NextResponse } from "next/server";
import { torneiosService } from "@/services/torneios.service";
import { categoriasService } from "@/services/categorias.service";
import { mataMataService } from "@/services/mata-mata.service";

// classificacao geral dos classificados (mesma ordem de sementes do mata-mata), para os atletas conferirem a chave
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; categoriaId: string }> }
) {
  try {
    const { slug, categoriaId } = await params;
    const torneio = await torneiosService.buscarPorSlug(slug);
    if (!torneio || torneio.oculto) return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });

    const categoria = await categoriasService.buscarPorId(categoriaId);
    if (!categoria || categoria.torneioId !== torneio.id) {
      return NextResponse.json({ error: "Categoria não encontrada" }, { status: 404 });
    }

    const geral = await mataMataService.classificacaoGeral({ torneioId: torneio.id, categoriaId });
    return NextResponse.json(geral, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Erro ao obter classificação geral pública:", error);
    return NextResponse.json(null, { headers: { "Cache-Control": "no-store" } });
  }
}
