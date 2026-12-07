// Plain data and helpers behind the New trip form.

export const MAX_DESTINATIONS = 8;
export const MAX_DESTINATION_LENGTH = 60;
export const MAX_NEW_NAME_LENGTH = 40;

/** Problems with the date window, or undefined when it is fine (both empty is fine: the server picks one). */
export function dateWindowError(from: string, to: string): { field: 'from' | 'to'; message: string } | undefined {
  if (from && !to) return { field: 'to', message: 'Add the last day too, or clear the first one.' };
  if (!from && to) return { field: 'from', message: 'Add the first day too, or clear the last one.' };
  if (from && to && to < from) return { field: 'to', message: 'The last day is before the first day.' };
  return undefined;
}

/** Splits "Tokyo, Kyoto" into places, without duplicates (case and accents ignored). */
export function addPlaces(current: readonly string[], text: string): string[] {
  const next = [...current];
  for (const raw of text.split(/[,;\n]/)) {
    const place = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_DESTINATION_LENGTH);
    if (!place || next.length >= MAX_DESTINATIONS) continue;
    if (next.some((existing) => samePlace(existing, place))) continue;
    next.push(place);
  }
  return next;
}

function samePlace(a: string, b: string): boolean {
  const fold = (text: string) =>
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  return fold(a) === fold(b);
}
