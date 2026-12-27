-- conta do Mercado Pago de cada organizador; as credenciais ficam criptografadas (lib/cofre.ts)
CREATE TABLE IF NOT EXISTS "contas_recebimento" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "usuario_id" uuid NOT NULL UNIQUE REFERENCES "usuarios"("id") ON DELETE CASCADE,
  "mp_conta_id" text,
  "mp_apelido" text,
  "public_key" text,
  "token_enc" text,
  "webhook_secret_enc" text,
  "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
  "atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
-- cobranca online: nulo = conta do Play Na Quadra. Sem ON DELETE: apagar a conta nunca desvia o dinheiro para o Play
ALTER TABLE "torneios" ADD COLUMN IF NOT EXISTS "cobranca_conta_id" uuid REFERENCES "contas_recebimento"("id");
