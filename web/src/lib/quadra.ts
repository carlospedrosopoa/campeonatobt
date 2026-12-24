/** A quadra vem como "1" do cadastro do jogo ou como "Quadra 1" da operacao ao vivo. */
export function rotuloQuadra(quadra?: string | null) {
  const q = (quadra ?? "").trim();
  if (!q) return null;
  return /^quadra\b/i.test(q) ? q : `Quadra ${q}`;
}
