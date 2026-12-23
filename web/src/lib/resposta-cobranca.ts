import { NextResponse } from "next/server";
import { ErroCobranca } from "@/services/cobranca-online.service";

export const semCache = { headers: { "Cache-Control": "no-store", Vary: "Authorization" } };

export function respostaErroCobranca(e: unknown) {
  if (e instanceof ErroCobranca) return NextResponse.json({ error: e.message }, { status: e.status, ...semCache });
  // id que nao e uuid
  if ((e as any)?.code === "22P02" || (e as any)?.cause?.code === "22P02") return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  console.error("Erro na cobrança online:", e);
  return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
}
