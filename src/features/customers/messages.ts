/**
 * Template pesan WhatsApp. Dikirim satu per satu oleh pengguna lewat wa.me
 * (bukan broadcast otomatis). Kata kunci: {nama}, {aroma}, {stempel}.
 */
export const DEFAULT_REMINDER =
  'Halo Kak {nama}, ini dari Mun Parfum. Parfum {aroma} Kakak mungkin sudah mulai habis. Kalau mau isi ulang, kami siap bantu ya. Stempel Kakak saat ini {stempel}.\n\nBalas STOP kalau tidak ingin dikabari lagi.'

export const DEFAULT_PROMO =
  'Halo Kak {nama}, ada promo spesial di Mun Parfum minggu ini. Mampir ya, aroma {aroma} juga ready.\n\nBalas STOP kalau tidak ingin dikabari lagi.'

export interface MessageVars {
  name: string
  favorite: string | null
  stamps: number
  stampsRequired: number
}

export function fillTemplate(template: string, v: MessageVars): string {
  return template
    .split('{nama}')
    .join(v.name.trim())
    .split('{aroma}')
    .join(v.favorite?.trim() || 'favorit Kakak')
    .split('{stempel}')
    .join(`${v.stamps}/${v.stampsRequired}`)
}

const KEY = (kind: 'reminder' | 'promo') => `mun-pos:wa-template:${kind}`

/** Template tersimpan di perangkat ini (localStorage). */
export function loadTemplate(kind: 'reminder' | 'promo'): string {
  try {
    return localStorage.getItem(KEY(kind)) || (kind === 'reminder' ? DEFAULT_REMINDER : DEFAULT_PROMO)
  } catch {
    return kind === 'reminder' ? DEFAULT_REMINDER : DEFAULT_PROMO
  }
}

export function saveTemplate(kind: 'reminder' | 'promo', text: string) {
  try {
    localStorage.setItem(KEY(kind), text)
  } catch {
    /* penyimpanan perangkat tidak tersedia: abaikan */
  }
}
