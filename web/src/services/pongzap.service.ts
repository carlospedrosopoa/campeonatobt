import { randomUUID } from "node:crypto";

/**
 * WhatsApp pelo PongZap (sucessor do Gzappy). A chave e da organizacao e o numero e uma instancia dela:
 * PONGZAP_API_KEY e PONGZAP_INSTANCE_ID, os mesmos do carlaobtonline.
 */
export function pongzapConfig() {
  const apiKey = (process.env.PONGZAP_API_KEY || "").trim();
  const instanceId = (process.env.PONGZAP_INSTANCE_ID || "").trim();
  return apiKey && instanceId ? { apiKey, instanceId } : null;
}

const TENTATIVAS = 4;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `telefone` so com digitos e com o 55. ok = aceito pelo PongZap (a entrega acontece depois). */
export async function enviarTextoPongzap(d: { apiKey: string; instanceId: string; telefone: string; texto: string }) {
  const base = (process.env.PONGZAP_API_URL || "https://api.pongzap.com").trim().replace(/\/+$/, "");
  // a mesma chave em todas as tentativas: a mensagem nao sai duas vezes
  const idempotencia = randomUUID();
  let falha: { status?: number; erro: string } = { erro: "sem resposta do PongZap" };

  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa += 1) {
    let espera = 1000 * 2 ** (tentativa - 1);
    try {
      const res = await fetch(`${base}/v1/instances/${encodeURIComponent(d.instanceId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${d.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencia },
        body: JSON.stringify({ type: "text", to: `+${d.telefone}`, text: d.texto }),
        signal: AbortSignal.timeout(15_000),
      });
      const corpo = await res.json().catch(() => null);
      if (res.ok) return { ok: true as const, data: corpo };
      falha = { status: res.status, erro: String(corpo?.detail || corpo?.code || "recusado pelo PongZap") };
      if (res.status !== 429 && res.status < 500) break;
      const pedida = Number(res.headers.get("retry-after"));
      if (pedida > 0) espera = Math.min(pedida * 1000, 10_000);
    } catch {
      falha = { erro: "sem resposta do PongZap" };
    }
    if (tentativa < TENTATIVAS) await esperar(espera);
  }
  console.error("[pongzap] envio recusado", falha);
  return { ok: false as const, ...falha };
}
