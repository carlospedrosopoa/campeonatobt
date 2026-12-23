"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

function numeroWhatsapp(telefone: string | null) {
  const n = (telefone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (n.length < 10) return null;
  return n.length >= 12 ? n : `55${n}`;
}

/** Link para o atleta pagar a inscricao sem login. O WhatsApp abre com o texto pronto; quem envia e a pessoa. */
export function LinkPagamento(p: { caminho: string; valor: number; nome: string; telefone: string | null; torneio: string }) {
  const [copiado, setCopiado] = useState(false);
  const url = () => `${window.location.origin}${p.caminho}`;
  const numero = numeroWhatsapp(p.telefone);
  const classe = "inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50";

  function whatsapp() {
    const valor = p.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const texto = `Olá, ${p.nome.trim().split(/\s+/)[0]}! Sua inscrição em ${p.torneio} está registrada e falta o pagamento de ${valor}. Pague por este link, sem precisar de login:\n${url()}`;
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url());
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt("Copie o link de pagamento:", url());
    }
  }

  return (
    <>
      {numero && (
        <button type="button" onClick={whatsapp} className={classe}>
          <MessageCircle className="h-4 w-4 text-emerald-600" aria-hidden />
          Cobrar no WhatsApp
        </button>
      )}
      <button type="button" onClick={() => void copiar()} className={classe}>
        {copiado ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {copiado ? "Link copiado" : "Copiar link de pagamento"}
      </button>
    </>
  );
}
