/**
 * mulberry32. O estado fica em `holder.rng` (inteiro de 32 bits) para entrar no snapshot
 * e repetir exatamente a mesma geração depois de um rewind.
 */
export function nextRandom(holder) {
  let t = (holder.rng = (holder.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomBetween(holder, min, max) {
  return min + (max - min) * nextRandom(holder);
}
