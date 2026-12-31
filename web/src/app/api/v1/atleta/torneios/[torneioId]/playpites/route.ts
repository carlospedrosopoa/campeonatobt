import { NextRequest, NextResponse } from "next/server";
import { validate as uuidValido } from "uuid";
import { requireUser } from "@/lib/auth-request";
import { ErroPlaypites, painelPlaypites } from "@/services/playpites.service";

/** Playpites do torneio: jogos abertos, meus palpites e ranking. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ torneioId: string }> }) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  const { torneioId } = await params;
  if (!uuidValido(torneioId)) return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
  try {
    const dados = await painelPlaypites({ torneioId, usuarioId: auth.user.id });
    return NextResponse.json(dados, { headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
  } catch (error) {
    if (error instanceof ErroPlaypites) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Erro no Playpites:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
