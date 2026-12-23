import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { respostaErroCobranca, semCache } from "@/lib/resposta-cobranca";
import { criarCobranca, opcoesDePagamento } from "@/services/cobranca-online.service";

type Ctx = { params: Promise<{ torneioId: string }> };

/** Inscricoes do atleta no torneio (com a parte da dupla) e as formas de pagar online. */
export async function GET(request: NextRequest, { params }: Ctx) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json(await opcoesDePagamento((await params).torneioId, auth.user.id), semCache);
  } catch (e) {
    return respostaErroCobranca(e);
  }
}

/** POST { metodo: PIX|CARTAO, itens?: [{ inscricaoId, usuarioId }], cpf, email?, cartao?: { token, bandeira } } */
export async function POST(request: NextRequest, { params }: Ctx) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  const body = await request.json().catch(() => ({}));
  try {
    const cobranca = await criarCobranca({
      torneioId: (await params).torneioId,
      usuarioId: auth.user.id,
      metodo: body?.metodo,
      itens: body?.itens,
      cpf: body?.cpf,
      email: body?.email,
      cartao: body?.cartao,
      // o app chega pelo servidor dele: o IP seria o mesmo para todos e o limite de tentativas do hub travaria os outros atletas
      ip: null,
    });
    return NextResponse.json(cobranca, { status: 201, ...semCache });
  } catch (e) {
    return respostaErroCobranca(e);
  }
}
