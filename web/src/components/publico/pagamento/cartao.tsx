"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { obterMercadoPago, type CampoSeguro, type MercadoPago } from "@/lib/mercado-pago-sdk";

export type CartaoHandle = { gerar: (cpf: string) => Promise<{ token: string; bandeira: string }> };

const IDS = { numero: "mp-numero", validade: "mp-validade", cvv: "mp-cvv" };
const caixa = "h-12 w-full rounded-lg border border-slate-300 bg-white px-3";
const rotulo = "mb-1 block text-sm font-semibold text-slate-700";

/** Numero, validade e CVV ficam em campos do Mercado Pago: nao passam por este site. O token vale uma vez. */
export function Cartao({ chave, ref }: { chave: string; ref: Ref<CartaoHandle> }) {
  const mp = useRef<MercadoPago | null>(null);
  const bin = useRef("");
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [titular, setTitular] = useState("");
  const [bandeira, setBandeira] = useState<{ id: string; name?: string; payment_type_id?: string } | null>(null);

  useEffect(() => {
    let ativo = true;
    const campos: CampoSeguro[] = [];
    obterMercadoPago(chave)
      .then((sdk) => {
        if (!ativo) return;
        mp.current = sdk;
        const style = { fontSize: "16px", color: "#0f172a" };
        const numero = sdk.fields.create("cardNumber", { placeholder: "0000 0000 0000 0000", style }).mount(IDS.numero);
        campos.push(
          numero,
          sdk.fields.create("expirationDate", { placeholder: "MM/AA", style }).mount(IDS.validade),
          sdk.fields.create("securityCode", { placeholder: "123", style }).mount(IDS.cvv)
        );
        numero.on("binChange", async (d: { bin?: string | null }) => {
          const novo = d?.bin || "";
          if (novo === bin.current) return;
          bin.current = novo;
          setBandeira(null);
          if (!novo) return;
          try {
            const r = (await sdk.getPaymentMethods({ bin: novo })).results ?? [];
            if (ativo && bin.current === novo) setBandeira(r.find((m) => m.payment_type_id === "credit_card") ?? r[0] ?? null);
          } catch {
            // deixa tentar de novo ao mexer no numero
            if (bin.current === novo) bin.current = "";
          }
        });
        setPronto(true);
      })
      .catch((e) => ativo && setErro(e?.message || "Não foi possível carregar o Mercado Pago."));
    return () => {
      ativo = false;
      bin.current = "";
      mp.current = null;
      for (const c of campos) {
        try {
          c.unmount();
        } catch {}
      }
    };
  }, [chave]);

  useImperativeHandle(
    ref,
    () => ({
      async gerar(cpf) {
        if (!mp.current) throw new Error(erro ?? "Os campos do cartão ainda estão carregando.");
        if (titular.trim().length < 3) throw new Error("Informe o nome impresso no cartão.");
        if (!bandeira) throw new Error("Confira o número do cartão.");
        if (bandeira.payment_type_id && bandeira.payment_type_id !== "credit_card") throw new Error("Use um cartão de crédito.");
        const t = await mp.current.fields
          .createCardToken({ cardholderName: titular.trim(), identificationType: "CPF", identificationNumber: cpf.replace(/\D/g, "") })
          .catch(() => null);
        if (!t?.id) throw new Error("Confira o número, a validade e o código do cartão.");
        return { token: t.id, bandeira: bandeira.id };
      },
    }),
    [titular, bandeira, erro]
  );

  if (erro) return <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro} Recarregue a página ou pague com Pix.</p>;
  return (
    <div className="space-y-4">
      {!pronto && <p className="text-sm text-slate-600">Carregando os campos do cartão…</p>}
      <label className="block">
        <span className={rotulo}>Nome impresso no cartão</span>
        <input className={`${caixa} text-base`} value={titular} onChange={(e) => setTitular(e.target.value)} autoComplete="cc-name" />
      </label>
      <div>
        <span className={`${rotulo} flex justify-between`}>
          Número do cartão {bandeira?.name && <span className="font-normal text-slate-600">{bandeira.name}</span>}
        </span>
        <div id={IDS.numero} className={caixa} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={rotulo}>Validade</span>
          <div id={IDS.validade} className={caixa} />
        </div>
        <div>
          <span className={rotulo}>Código (CVV)</span>
          <div id={IDS.cvv} className={caixa} />
        </div>
      </div>
    </div>
  );
}
