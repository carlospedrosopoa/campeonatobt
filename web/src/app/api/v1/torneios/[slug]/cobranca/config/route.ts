import { NextRequest, NextResponse } from "next/server";
import { hubConfigurado } from "@/lib/hub-pagamentos";
import { respostaErroCobranca, semCache } from "@/lib/resposta-cobranca";
import { negarCriadorSmart, requireGlobalAdmin, requireTournamentAdminBySlug } from "@/lib/torneio-admin-auth";
import { definirCobranca, listarCobrancas } from "@/services/cobranca-online.service";

type Ctx = { params: Promise<{ slug: string }> };

/** Quem cobra as inscricoes e os pagamentos online do torneio. */
export async function GET(_request: NextRequest, { params }: Ctx) {
  const acesso = await requireTournamentAdminBySlug((await params).slug);
  if ("response" in acesso) return acesso.response;
  const negado = negarCriadorSmart(acesso);
  if (negado) return negado;
  try {
    const { torneio, user } = acesso;
    return NextResponse.json(
      {
        cobrancaPor: torneio.cobrancaPor,
        cobrancaFormas: torneio.cobrancaFormas,
        vagaPrazoHoras: torneio.vagaPrazoHoras,
        podeMudar: user.perfil === "ADMIN",
        onlineDisponivel: hubConfigurado(),
        pagamentos: await listarCobrancas(torneio.id),
      },
      semCache
    );
  } catch (e) {
    return respostaErroCobranca(e);
  }
}

/** So o administrador geral: define para qual conta vai o dinheiro. */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const admin = await requireGlobalAdmin();
  if ("response" in admin) return admin.response;
  const acesso = await requireTournamentAdminBySlug((await params).slug);
  if ("response" in acesso) return acesso.response;
  try {
    return NextResponse.json(await definirCobranca(acesso.torneio.id, await request.json().catch(() => ({}))), semCache);
  } catch (e) {
    return respostaErroCobranca(e);
  }
}
