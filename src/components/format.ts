const nf = (digits: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits });

export function hours(h: number | null) {
  if (h === null) return "–";
  if (h < 1 / 60) return "menos de 1 min";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${nf(h < 10 ? 1 : 0).format(h)} h`;
  return `${nf(1).format(h / 24)} dias`;
}
/** Sem arredondar para dias decimais: "2 d 3 h 15 min". */
export function exact(h: number) {
  const total = Math.floor(h * 60);
  if (total < 1) return "menos de 1 min";
  const [d, hh, min] = [Math.floor(total / 1440), Math.floor(total / 60) % 24, total % 60];
  return [d && `${d} d`, hh && `${hh} h`, min && `${min} min`].filter(Boolean).join(" ");
}
export const percent = (v: number | null) => (v === null ? "–" : `${nf(0).format(v)}%`);
export const decimal = (v: number | null) => (v === null ? "–" : nf(2).format(v));
export const signed = (v: number, digits = 0) => `${v > 0 ? "+" : ""}${nf(digits).format(v)}`;
export const since = (iso: string, now: number) => hours(Math.max(0, (now - Date.parse(iso)) / 3_600_000));
/** No fuso do navegador. */
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
/** Data civil: não passa por fuso. */
export const day = (iso: string) => iso.split("-").reverse().join("/");
