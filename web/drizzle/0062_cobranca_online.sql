-- Cobranca online das inscricoes (hub de pagamentos / Mercado Pago).
-- cobranca_por: ARENA = a arena sede cobra pela comanda dela (como sempre foi) | PLAY = o Play Na Quadra cobra online.
-- cobranca_formas: PIX | PIX_CARTAO (so vale quando cobranca_por = PLAY).
ALTER TABLE "torneios" ADD COLUMN IF NOT EXISTS "cobranca_por" text DEFAULT 'ARENA' NOT NULL;
ALTER TABLE "torneios" ADD COLUMN IF NOT EXISTS "cobranca_formas" text DEFAULT 'PIX' NOT NULL;

-- Um pagamento online (pode quitar a inscricao de um atleta ou da dupla). E registro de dinheiro:
-- apagar torneio, inscricao ou atleta nao apaga o historico.
CREATE TABLE IF NOT EXISTS "cobrancas_online" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "torneio_id" uuid REFERENCES "torneios"("id") ON DELETE SET NULL,
  "pagador_usuario_id" uuid REFERENCES "usuarios"("id") ON DELETE SET NULL,
  "descricao" text NOT NULL,
  -- id da transacao no hub; nulo ate o hub responder
  "transacao_id" text UNIQUE,
  -- PIX | CARTAO
  "metodo" text NOT NULL,
  -- PENDENTE | PAGA | CANCELADA | DEVOLVIDA | INCERTA (o hub nao respondeu: conferir no Mercado Pago)
  "status" text DEFAULT 'PENDENTE' NOT NULL,
  "valor" numeric(10, 2) NOT NULL,
  "taxa" numeric(10, 2),
  "pix_copia_cola" text,
  "expira_em" timestamp with time zone,
  "pago_em" timestamp with time zone,
  "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
  "atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "cobrancas_online_torneio_idx" ON "cobrancas_online" ("torneio_id");

CREATE TABLE IF NOT EXISTS "cobranca_online_itens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "cobranca_id" uuid NOT NULL REFERENCES "cobrancas_online"("id") ON DELETE CASCADE,
  "inscricao_id" uuid REFERENCES "inscricoes"("id") ON DELETE SET NULL,
  "usuario_id" uuid REFERENCES "usuarios"("id") ON DELETE SET NULL,
  "atleta_nome" text NOT NULL,
  "valor" numeric(10, 2) NOT NULL,
  -- DUPLICADO (ja estava paga) | SEM_INSCRICAO (inscricao saiu ou trocou de atleta): dinheiro a devolver ou ajustar
  "problema" text
);
CREATE INDEX IF NOT EXISTS "cobranca_online_itens_cobranca_idx" ON "cobranca_online_itens" ("cobranca_id");
CREATE INDEX IF NOT EXISTS "cobranca_online_itens_inscricao_idx" ON "cobranca_online_itens" ("inscricao_id");
