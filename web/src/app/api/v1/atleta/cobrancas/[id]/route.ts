import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { respostaErroCobranca, semCache } from "@/lib/resposta-cobranca";
import { acompanharCobranca } from "@/services/cobranca-online.service";

/** Situacao do pagamento, consultada pela tela enquanto o Pix nao cai. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json(await acompanharCobranca((await params).id, auth.user.id), semCache);
  } catch (e) {
    return respostaErroCobranca(e);
  }
}
