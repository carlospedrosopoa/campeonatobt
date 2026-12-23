/** MercadoPago.js v2, carregado so quando o atleta escolhe cartao. */

export type CampoSeguro = {
  mount: (containerId: string) => CampoSeguro;
  unmount: () => void;
  on: (evento: string, callback: (dados: any) => void) => CampoSeguro;
};

export type MercadoPago = {
  fields: {
    create: (tipo: "cardNumber" | "expirationDate" | "securityCode", opcoes?: Record<string, unknown>) => CampoSeguro;
    createCardToken: (d: { cardholderName: string; identificationType: string; identificationNumber: string }) => Promise<{ id: string }>;
  };
  getPaymentMethods: (d: { bin: string }) => Promise<{ results?: { id: string; name?: string; payment_type_id?: string }[] }>;
};

type ComSdk = Window & { MercadoPago?: new (chave: string, opcoes?: { locale?: string }) => MercadoPago };

let carregando: Promise<void> | null = null;
let instancia: { chave: string; mp: MercadoPago } | null = null;

export async function obterMercadoPago(chave: string): Promise<MercadoPago> {
  const w = window as ComSdk;
  if (!w.MercadoPago) {
    carregando ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.mercadopago.com/js/v2";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        carregando = null;
        script.remove();
        reject(new Error("Não foi possível carregar o Mercado Pago. Confira sua conexão."));
      };
      document.body.appendChild(script);
    });
    await carregando;
  }
  if (!w.MercadoPago) throw new Error("Mercado Pago indisponível");
  if (instancia?.chave !== chave) instancia = { chave, mp: new w.MercadoPago(chave, { locale: "pt-BR" }) };
  return instancia!.mp;
}
