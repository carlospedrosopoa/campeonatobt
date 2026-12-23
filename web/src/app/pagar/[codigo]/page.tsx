import { cache } from "react";
import type { Metadata } from "next";
import { PagarInscricao } from "@/components/publico/pagamento/pagar-inscricao";
import { ErroCobranca, opcoesDoLink } from "@/services/cobranca-online.service";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ codigo: string }> };

const buscar = cache(async (codigo: string) => {
  try {
    return await opcoesDoLink(codigo);
  } catch (e) {
    if (e instanceof ErroCobranca) return null;
    throw e;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const dados = await buscar((await params).codigo);
  const title = dados ? `Pagamento da inscrição | ${dados.torneio.nome}` : "Pagamento da inscrição";
  return {
    title,
    robots: { index: false, follow: false },
    openGraph: { title, description: "Pague sua inscrição online.", images: dados?.torneio.logoUrl ? [dados.torneio.logoUrl] : undefined },
  };
}

export default async function PagarPage({ params }: Props) {
  const { codigo } = await params;
  const dados = await buscar(codigo);
  if (!dados) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <h1 className="text-xl font-bold text-[#0c2340]">Link de pagamento inválido</h1>
          <p className="mt-2 text-slate-600">Confira se o endereço veio completo ou peça um novo link à organização.</p>
        </div>
      </div>
    );
  }
  return <PagarInscricao codigo={codigo} inicial={JSON.parse(JSON.stringify(dados))} />;
}
