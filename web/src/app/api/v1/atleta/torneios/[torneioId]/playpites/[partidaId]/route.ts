import { NextRequest, NextResponse } from "next/server";
import { validate as uuidValido } from "uuid";
import { requireUser } from "@/lib/auth-request";
import { ErroPlaypites, salvarPalpite } from "@/services/playpites.service";

/** Grava ou troca o palpite. Body: { equipeId, placar?: { vencedora, perdedora } } */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ torneioId: string; partidaId: string }> }) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  const { torneioId, partidaId } = await params;
  const body = await request.json().catch(() => null);
  if (![torneioId, partidaId, body?.equipeId].every((id) => uuidValido(id))) {
    return NextResponse.json({ error: "Palpite inválido" }, { status: 400 });
  }
  const placar = body.placar ? { vencedora: Number(body.placar.vencedora), perdedora: Number(body.placar.perdedora) } : null;
  try {
    await salvarPalpite({ torneioId, partidaId, usuarioId: auth.user.id, equipeId: body.equipeId, placar });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ErroPlaypites) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Erro ao salvar palpite:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
