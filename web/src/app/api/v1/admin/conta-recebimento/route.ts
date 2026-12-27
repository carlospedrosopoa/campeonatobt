import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { semCache } from "@/lib/resposta-cobranca";
import { isTournamentOperator } from "@/lib/torneio-admin-auth";
import { ErroConta, removerConta, salvarConta, verConta } from "@/services/contas-recebimento.service";

/** Cada organizador so ve e muda a propria conta. */
async function responder(acao: (usuarioId: string) => Promise<unknown>) {
  const user = (await getSession())?.user as { id: string; perfil: string } | undefined;
  if (!user || !isTournamentOperator(user.perfil)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  try {
    return NextResponse.json(await acao(user.id), semCache);
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json({ error: e.message }, { status: e.status, ...semCache });
    console.error("Conta de recebimento:", (e as Error).message);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

export const GET = () => responder(verConta);
export const DELETE = () => responder(removerConta);
export async function PUT(request: NextRequest) {
  const d = await request.json().catch(() => null);
  return responder((id) => salvarConta(id, d ?? {}));
}
