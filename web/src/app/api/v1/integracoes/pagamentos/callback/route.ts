import { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { chaveDoHub } from "@/lib/hub-pagamentos";
import { naoAutorizado, respostaJson } from "@/lib/integracao-carlaobtonline";
import { receberAviso } from "@/services/cobranca-online.service";

// o hub espera no maximo 5 s e tenta de novo
export const maxDuration = 30;

const resumo = (v: string) => createHash("sha256").update(v).digest();

/** Aviso do hub de pagamentos: { transaction_id, status }. O status do corpo nao e usado, so o consultado. */
export async function POST(request: NextRequest) {
  const segredo = chaveDoHub();
  const chave = request.headers.get("x-api-key") || "";
  if (!segredo || !chave || !timingSafeEqual(resumo(segredo), resumo(chave))) return naoAutorizado();
  const body = await request.json().catch(() => null);
  const id = typeof body?.transaction_id === "string" ? body.transaction_id.trim() : "";
  if (!id) return respostaJson({ error: "transaction_id é obrigatório" }, 400);
  try {
    // 400 com "desconhecida" faz o hub tentar de novo: o aviso pode chegar antes de gravarmos a transacao
    if (!(await receberAviso(id))) return respostaJson({ error: "Transação desconhecida" }, 400);
    return respostaJson({ ok: true });
  } catch (e) {
    console.error("Aviso de pagamento:", id, e);
    return respostaJson({ error: "Falha ao conferir o pagamento" }, 500);
  }
}
