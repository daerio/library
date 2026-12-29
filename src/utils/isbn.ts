export function cleanIsbn(raw: string): string {
  return raw.replace(/[^0-9xX]/g, '').toUpperCase();
}

export function isValidIsbn10(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const val = s[i] === 'X' ? 10 : Number(s[i]);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(s[12]);
}

export function isValidBookIsbn(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (s.length === 13) return (s.startsWith('978') || s.startsWith('979')) && isValidIsbn13(s);
  if (s.length === 10) return isValidIsbn10(s);
  return false;
}

export function formatIsbn(raw: string): string {
  const s = cleanIsbn(raw);
  if (s.length === 13 && (s.startsWith('978') || s.startsWith('979'))) {
    return `${s.slice(0, 3)}-${s.slice(3, 5)}-${s.slice(5, 9)}-${s.slice(9, 12)}-${s.slice(12)}`;
  }
  return s;
}
