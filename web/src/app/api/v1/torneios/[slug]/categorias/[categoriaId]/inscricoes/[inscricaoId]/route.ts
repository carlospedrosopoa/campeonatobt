import { NextRequest, NextResponse, after } from "next/server";
import { processarVagas } from "@/services/vagas-rotina.service";
import { requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { torneiosService } from "@/services/torneios.service";
import { categoriasService } from "@/services/categorias.service";
import { ErroExclusaoInscricao, inscricoesService } from "@/services/inscricoes.service";
import { categoriaConfigService } from "@/services/categoria-config.service";
import { gerarEmailAvulso } from "@/lib/atleta-avulso";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; categoriaId: string; inscricaoId: string }> }
) {
  try {
    const { slug, categoriaId, inscricaoId } = await params;
    const acesso = await requireTournamentAdminBySlug(slug);
    if ("response" in acesso) return acesso.response;
    const { torneio } = acesso;

    const categoria = await categoriasService.buscarPorId(categoriaId);
    if (!categoria || categoria.torneioId !== torneio.id) {
      return NextResponse.json({ error: "Categoria nÃ£o encontrada" }, { status: 404 });
    }

    let del;
    try {
      del = await inscricoesService.excluir(inscricaoId);
    } catch (e) {
      if (e instanceof ErroExclusaoInscricao) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
    if (!del) return NextResponse.json({ error: "InscriÃ§Ã£o nÃ£o encontrada" }, { status: 404 });

    after(() => processarVagas(categoriaId));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erro ao excluir inscriÃ§Ã£o:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; categoriaId: string; inscricaoId: string }> }
) {
  try {
    const { slug, categoriaId, inscricaoId } = await params;
    const acesso = await requireTournamentAdminBySlug(slug);
    if ("response" in acesso) return acesso.response;
    const { torneio } = acesso;

    const categoria = await categoriasService.buscarPorId(categoriaId);
    if (!categoria || categoria.torneioId !== torneio.id) {
      return NextResponse.json({ error: "Categoria nÃ£o encontrada" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const categoriaConfig = await categoriaConfigService.obterOuDefault(categoriaId);
    const exigeDupla = (categoriaConfig.tipoParticipacao ?? "DUPLAS") === "DUPLAS";
    const equipeNome = body?.equipeNome as string | null | undefined;
    const status = body?.status as "PENDENTE" | "APROVADA" | "RECUSADA" | "FILA_ESPERA" | undefined;
    const capitaoPosicao = body?.capitaoPosicao === "B" ? "B" : "A";

    const atletaA = body?.atletaA as {
      nome?: string;
      email?: string;
      telefone?: string;
      playnaquadraAtletaId?: string;
      fotoUrl?: string;
      camisetaOpcao?: string | null;
      genero?: string | null;
      avulso?: boolean;
    } | undefined;
    const atletaB = body?.atletaB as {
      nome?: string;
      email?: string;
      telefone?: string;
      playnaquadraAtletaId?: string;
      fotoUrl?: string;
      camisetaOpcao?: string | null;
      genero?: string | null;
      avulso?: boolean;
    } | undefined;

    // atleta avulso (sem cadastro no Play na Quadra): so o nome; o email interno e gerado aqui
    for (const atleta of [atletaA, atletaB]) {
      if (atleta?.avulso && !atleta.email?.trim()) atleta.email = gerarEmailAvulso();
    }

    if (!atletaA?.nome || !atletaA?.email) {
      return NextResponse.json({ error: "Dados do atleta são obrigatórios" }, { status: 400 });
    }
    if (exigeDupla && (!atletaB?.nome || !atletaB?.email)) {
      return NextResponse.json({ error: "Dados dos dois atletas são obrigatórios" }, { status: 400 });
    }

    await inscricoesService.atualizar(inscricaoId, {
      torneioId: torneio.id,
      categoriaId,
      equipeNome: equipeNome === undefined ? undefined : equipeNome,
      capitaoPosicao,
      status,
      atletaA: {
        nome: atletaA.nome,
        email: atletaA.email,
        telefone: atletaA.telefone,
        playnaquadraAtletaId: atletaA.playnaquadraAtletaId,
        fotoUrl: atletaA.fotoUrl,
        camisetaOpcao: atletaA.camisetaOpcao ?? null,
        genero: atletaA.genero ?? null,
      },
      atletaB:
        atletaB?.nome && atletaB?.email
          ? {
              nome: atletaB.nome || "",
              email: atletaB.email || "",
              telefone: atletaB.telefone,
              playnaquadraAtletaId: atletaB.playnaquadraAtletaId,
              fotoUrl: atletaB.fotoUrl,
              camisetaOpcao: atletaB.camisetaOpcao ?? null,
              genero: atletaB.genero ?? null,
            }
          : null,
    });

    after(() => processarVagas(categoriaId));
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: any) {
    const msg = typeof error?.message === "string" ? error.message : "Erro interno do servidor";
    const status = msg.includes("jÃ¡ estÃ¡ inscrito") || msg.includes("Atletas precisam ser diferentes") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
