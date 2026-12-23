import { NextRequest, NextResponse } from "next/server";
import { respostaErroCobranca, semCache } from "@/lib/resposta-cobranca";
import { acompanharCobranca, quemPagaPeloLink } from "@/services/cobranca-online.service";

/** Situacao do pagamento feito pelo link. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ codigo: string; id: string }> }) {
  try {
    const { codigo, id } = await params;
    const { torneioId, usuarioId } = quemPagaPeloLink(codigo);
    return NextResponse.json(await acompanharCobranca(id, usuarioId, torneioId), semCache);
  } catch (e) {
    return respostaErroCobranca(e);
  }
}
