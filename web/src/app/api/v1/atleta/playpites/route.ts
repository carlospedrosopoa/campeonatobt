import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { salvarForaDoPlaypites, torneiosComPlaypites } from "@/services/playpites.service";

/** Torneios com o Playpites ligado (atalho da tela inicial do app). */
export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ torneios: await torneiosComPlaypites() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Erro ao listar torneios do Playpites:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

/** Preferencia do atleta. Body: { fora: boolean } (fora = os jogos dele nao recebem palpites). */
export async function PATCH(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  const body = await request.json().catch(() => null);
  if (typeof body?.fora !== "boolean") return NextResponse.json({ error: "Informe a preferência" }, { status: 400 });
  try {
    await salvarForaDoPlaypites({ usuarioId: auth.user.id, fora: body.fora });
    return NextResponse.json({ ok: true, fora: body.fora });
  } catch (error) {
    console.error("Erro ao salvar preferencia do Playpites:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
