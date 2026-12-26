"use client";

import { useEffect } from "react";

/**
 * Conta a visita e os toques nos botoes marcados com data-acesso.
 * O link de divulgacao (?de=story) sai do endereco depois de contado, para quem compartilhar a pagina nao levar a marca junto.
 */
export function ContarAcessos({ slug }: { slug: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    const link = url.searchParams.get("de") ?? url.searchParams.get("utm_source");
    const veioDe = document.referrer;
    const enviar = (tipo: string, etapaId?: string) => {
      const corpo = JSON.stringify({ tipo, etapaId, link, veioDe });
      const destino = `/api/public/ligas/${slug}/acesso`;
      // sendBeacon termina o envio mesmo com a pagina mudando de endereco
      if (!navigator.sendBeacon?.(destino, corpo)) void fetch(destino, { method: "POST", body: corpo, keepalive: true }).catch(() => {});
    };

    // no modo de desenvolvimento o React monta duas vezes: o cancelamento evita contar em dobro
    const espera = setTimeout(() => {
      enviar("VISITA");
      if (url.searchParams.has("de")) {
        url.searchParams.delete("de");
        window.history.replaceState(window.history.state, "", url);
      }
    }, 0);
    const aoTocar = (e: MouseEvent) => {
      const alvo = (e.target as Element | null)?.closest<HTMLElement>("[data-acesso]");
      if (alvo?.dataset.acesso) enviar(alvo.dataset.acesso, alvo.dataset.etapa);
    };
    document.addEventListener("click", aoTocar);
    return () => {
      clearTimeout(espera);
      document.removeEventListener("click", aoTocar);
    };
  }, [slug]);

  return null;
}
