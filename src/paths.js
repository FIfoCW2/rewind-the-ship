const BASE = import.meta.env.BASE_URL || './';

/** Caminho de um arquivo de public/, relativo à base da publicação. */
export function assetUrl(relativePath) {
  return `${BASE}${relativePath.replace(/^\/+/, '')}`;
}
