// Fundo e cards da Liga: marca da Liga + arena sede. Sem depender do navegador, como match-card-desenho.ts.
import {
  CARD_H,
  CARD_W,
  MARGEM_TOPO,
  caminhoArredondado,
  desenharBloco,
  textoCabendo,
  type FontesCard,
  type ImagemCard,
} from "@/lib/match-card-desenho";

export const LARANJA_LIGA = "#f27a1e";

export type DadosFundoLiga = {
  /** escudo da liga para fundo escuro */
  logoLiga: ImagemCard | null;
  logoArena: ImagemCard | null;
  arena: string;
  etapa: number;
  nivel: string | null;
  /** AAAA-MM-DD */
  data: string;
  site: string;
};

export type DadosDivulgacao = {
  categorias: { nome: string; dataHorario: string | null }[];
  valor: number | null;
  vagas: number | null;
  linkInscricao: string;
};

const dataBR = (d: string) => d.split("-").reverse().join("/");

/** Tela de alambrado do logo, bem clara, no fundo inteiro. */
function desenharTela(ctx: CanvasRenderingContext2D) {
  const p = 120;
  const h = 138;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.fillStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 9;
  const n = Math.ceil(CARD_H / h) + 1;
  for (let x = -p * n; x <= CARD_W + p * n; x += p) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + p * n, h * n);
    ctx.moveTo(x, 0);
    ctx.lineTo(x - p * n, h * n);
    ctx.stroke();
  }
  ctx.restore();
}

/** Fundo 1080x1920; os outros cards escrevem entre MARGEM_TOPO e MARGEM_BASE. */
export function desenharFundoLiga(ctx: CanvasRenderingContext2D, d: DadosFundoLiga, fontes: FontesCard) {
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_H);
  grad.addColorStop(0, "#143a5e");
  grad.addColorStop(0.45, "#0c2340");
  grad.addColorStop(1, "#071627");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  desenharTela(ctx);
  // haste laranja do P
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillRect(0, 0, 26, CARD_H);

  // escudo e arena lado a lado, com o mesmo peso
  const topo = 84;
  const alt = 330;
  const centro = CARD_W / 2 + 13;
  if (d.logoLiga) ctx.drawImage(d.logoLiga, centro - 40 - alt, topo, alt, alt);
  const lado = 270;
  const ax = centro + 60;
  const ay = topo + (alt - lado) / 2;
  ctx.save();
  caminhoArredondado(ctx, ax, ay, lado, lado, 36);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();
  if (d.logoArena) {
    const e = Math.max(lado / d.logoArena.width, lado / d.logoArena.height);
    const w = d.logoArena.width * e;
    const h = d.logoArena.height * e;
    ctx.drawImage(d.logoArena, ax + (lado - w) / 2, ay + (lado - h) / 2, w, h);
  } else {
    ctx.fillStyle = "#0c2340";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(textoCabendo(ctx, d.arena, (px) => `700 ${px}px ${fontes.titulo}`, 44, 24, lado - 30), ax + lado / 2, ay + lado / 2);
  }
  ctx.restore();
  caminhoArredondado(ctx, ax, ay, lado, lado, 36);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  const linha = [`${d.etapa}ª ETAPA`, d.nivel && `CATEGORIA ${d.nivel}`].filter(Boolean).join("  ·  ");
  ctx.fillText(textoCabendo(ctx, linha, (px) => `700 ${px}px ${fontes.titulo}`, 82, 48, CARD_W - 180), centro, 510);

  // rodape
  ctx.fillStyle = LARANJA_LIGA;
  ctx.fillRect(centro - 60, 1700, 120, 8);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, d.arena, (px) => `700 ${px}px ${fontes.titulo}`, 58, 34, CARD_W - 180), centro, 1762);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText(textoCabendo(ctx, `${dataBR(d.data)}  ·  ${d.site}`, (px) => `800 ${px}px ${fontes.texto}`, 32, 22, CARD_W - 180), centro, 1826);
}

/** Chamada da etapa: data, categorias com horario, valor e onde se inscrever. */
export function desenharDivulgacaoEtapa(ctx: CanvasRenderingContext2D, fundo: DadosFundoLiga, d: DadosDivulgacao, fontes: FontesCard) {
  desenharFundoLiga(ctx, fundo, fontes);
  const centro = CARD_W / 2 + 13;
  const [ano, mes, dia] = fundo.data.split("-").map(Number);
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  const semana = dt.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }).toUpperCase();
  const mesNome = dt.toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" }).toUpperCase();

  let y = MARGEM_TOPO + 20;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = LARANJA_LIGA;
  ctx.font = `700 50px ${fontes.titulo}`;
  ctx.fillText(semana, centro, y + 25);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, `${dia} DE ${mesNome}`, (px) => `700 ${px}px ${fontes.titulo}`, 150, 90, CARD_W - 180), centro, y + 125);
  y += 230;

  const x = 103;
  const w = CARD_W - 180;
  const alt = 118;
  for (const c of d.categorias.slice(0, 4)) {
    desenharBloco(ctx, x, y, w, alt);
    const hora = c.dataHorario
      ? new Date(c.dataHorario).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })
      : "";
    ctx.textAlign = "right";
    ctx.fillStyle = LARANJA_LIGA;
    ctx.font = `700 64px ${fontes.titulo}`;
    ctx.fillText(hora, x + w - 40, y + alt / 2 + 3);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(textoCabendo(ctx, c.nome, (px) => `700 ${px}px ${fontes.titulo}`, 64, 36, w - 290), x + 40, y + alt / 2 + 3);
    y += alt + 20;
  }

  y += 24;
  ctx.textAlign = "center";
  if (d.valor) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 92px ${fontes.titulo}`;
    ctx.fillText(d.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: d.valor % 1 ? 2 : 0 }), centro, y + 46);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = `800 34px ${fontes.texto}`;
    ctx.fillText(["por atleta, em cada modalidade", d.vagas && `até ${d.vagas} duplas`].filter(Boolean).join("  ·  "), centro, y + 122);
    y += 172;
  }
  caminhoArredondado(ctx, x, y, w, 108, 54);
  ctx.fillStyle = "#c2410c";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(textoCabendo(ctx, `Inscreva-se: ${d.linkInscricao}`, (px) => `700 ${px}px ${fontes.titulo}`, 48, 30, w - 80), centro, y + 57);
}
