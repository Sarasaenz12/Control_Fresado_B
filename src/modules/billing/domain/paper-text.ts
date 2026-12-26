/** Pesos sin decimales, como los escribe el laboratorio: `$ 1.460.000`. */
export const money = (amount: number): string =>
  `$ ${String(amount).replace(/\B(?=(\d{3})+$)/g, '.')}`;

const WEEKDAYS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

/** `2026-12-28` → `28/12/2026`. */
export const shortDay = (day: string): string =>
  day.split('-').reverse().join('/');

/** `2026-12-28` → `Lunes 28/12/2026`. */
export const longDay = (day: string): string =>
  `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${shortDay(day)}`;

/** `D001`, y desde la segunda factura `D001 · versión 2`. */
export const invoiceTitle = (number: string, version: number): string =>
  version === 1 ? number : `${number} · versión ${version}`;

/** Lo que la letra del PDF sabe escribir: ASCII, Latin-1 y la puntuación de Windows-1252. */
const UNPRINTABLE = /[^\x20-\x7E\xA0-\xFF–—‘’“”•…€™]/gu;

/** Quita lo que el PDF escribiría como un garabato (estrellas, emojis). Los acentos se conservan. */
export const printable = (text: string): string =>
  text.normalize('NFC').replace(UNPRINTABLE, '').replace(/ {2,}/g, ' ').trim();
