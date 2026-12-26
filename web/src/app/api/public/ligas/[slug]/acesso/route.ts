import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth-request";
import { registrarAcesso } from "@/services/liga-acessos.service";

/** Body: { tipo, etapaId?, link?, veioDe? }. Responde sempre 204: quem visita nao precisa saber o resultado. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const ok = new NextResponse(null, { status: 204 });
  try {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin") return ok;
    // visita de quem administra nao conta
    const usuario = await getUserFromRequest(request).catch(() => null);
    if (usuario && usuario.perfil !== "ATLETA") return ok;
    const texto = await request.text();
    if (texto.length > 3000) return ok;
    const corpo = JSON.parse(texto);
    await registrarAcesso((await params).slug, corpo ?? {}, {
      ip: request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "",
      navegador: request.headers.get("user-agent") ?? "",
    });
  } catch (e) {
    if (!(e instanceof SyntaxError)) console.error("Erro ao contar acesso da liga:", e);
  }
  return ok;
}
