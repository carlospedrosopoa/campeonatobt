import { NextRequest, NextResponse } from "next/server";
import { processarVagas } from "@/services/vagas-rotina.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Chamado pela Vercel a cada 10 minutos (vercel.json). So aplica prazos ja vencidos e pode repetir sem efeito;
 * com CRON_SECRET cadastrado, exige a senha que a Vercel manda.
 */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (segredo && request.headers.get("authorization") !== `Bearer ${segredo}`) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  return NextResponse.json(await processarVagas(), { headers: { "Cache-Control": "no-store" } });
}
