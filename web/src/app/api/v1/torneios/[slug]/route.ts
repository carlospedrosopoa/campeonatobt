import { NextRequest, NextResponse } from "next/server";
import { torneiosService } from "@/services/torneios.service";
import { fundoLigaUrl } from "@/services/card-liga.service";
import { requireGlobalAdmin, requireTournamentAdminBySlug, negarCriadorSmart } from "@/lib/torneio-admin-auth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const torneio = await torneiosService.buscarPorSlug(slug);

    if (!torneio) {
      return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
    }

    return NextResponse.json({ ...torneio, fundoLigaUrl: await fundoLigaUrl(torneio) });
  } catch (error) {
    console.error("Erro ao buscar torneio:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const acesso = await requireTournamentAdminBySlug(slug);
    if ("response" in acesso) return acesso.response;
    const negadoCriador = negarCriadorSmart(acesso);
    if (negadoCriador) return negadoCriador;
    // quem cobra as inscricoes so muda em /cobranca/config, com as travas de la
    const { cobrancaPor: _por, cobrancaFormas: _formas, cobrancaContaId: _conta, vagaPrazoHoras: _prazo, ...body } = await request.json();

    const atualizado = await torneiosService.atualizarPorSlug(slug, body);
    if (!atualizado) {
      return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
    }

    return NextResponse.json(atualizado);
  } catch (error) {
    console.error("Erro ao atualizar torneio:", error);
    const msg = typeof (error as any)?.message === "string" ? (error as any).message : "Erro interno do servidor";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const acesso = await requireGlobalAdmin();
    if ("response" in acesso) return acesso.response;
    const negadoCriador = negarCriadorSmart(acesso);
    if (negadoCriador) return negadoCriador;

    const { slug } = await params;
    const excluido = await torneiosService.excluirPorSlug(slug);
    if (!excluido) {
      return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const msg = typeof error?.message === "string" ? error.message : "Erro interno do servidor";
    console.error("Erro ao excluir torneio:", error);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
