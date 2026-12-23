import { NextRequest, NextResponse } from "next/server";
import { respostaErroCobranca, semCache } from "@/lib/resposta-cobranca";
import { criarCobranca, opcoesDoLink, quemPagaPeloLink } from "@/services/cobranca-online.service";

type Ctx = { params: Promise<{ codigo: string }> };

/** Link de pagamento, sem login: o codigo assinado diz o torneio e o atleta. */
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    return NextResponse.json(await opcoesDoLink((await params).codigo), semCache);
  } catch (e) {
    return respostaErroCobranca(e);
  }
}

/** Mesmo corpo de POST /atleta/torneios/[id]/cobranca. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const body = await request.json().catch(() => ({}));
  try {
    const cobranca = await criarCobranca({
      ...quemPagaPeloLink((await params).codigo),
      metodo: body?.metodo,
      itens: body?.itens,
      cpf: body?.cpf,
      email: body?.email,
      cartao: body?.cartao,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip"),
    });
    return NextResponse.json(cobranca, { status: 201, ...semCache });
  } catch (e) {
    return respostaErroCobranca(e);
  }
}
