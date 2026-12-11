/** Nombre corto de la medida de un disco: `98×18 A2` (diámetro × altura y color, en mm). */
export function formatSize(diameter: number, height: number, color: string) {
  return `${diameter}×${height} ${color}`;
}

const SIZE = /^(\d{1,3})\s*[x×]\s*(\d{1,3})\s*([a-z][a-z0-9.]{0,9})$/i;

/**
 * Lee las formas en que Camila escribe la medida (`98X18A2`, `98x18 a2`, `98×18 A2`).
 * Devuelve null si el texto no tiene esa forma: lo que no se entiende no se inventa.
 */
export function parseSize(text: string) {
  const match = SIZE.exec(text.trim());
  if (!match) return null;
  return {
    diameter: Number(match[1]),
    height: Number(match[2]),
    color: match[3].toUpperCase(),
  };
}
