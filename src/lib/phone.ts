/**
 * Nomor WhatsApp Indonesia. HARUS sama dengan private.normalize_phone di database:
 * buang selain angka; awalan 0 → 62; awalan 8 → 628…; hasil 62 + 8–13 digit.
 */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^62\d{8,13}$/.test(d) ? d : null
}

/** 6281234567890 → 0812-3456-7890 (tampilan) */
export function formatPhone(phone: string): string {
  const local = phone.startsWith('62') ? '0' + phone.slice(2) : phone
  return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3')
}

/** Tautan chat WhatsApp dengan pesan siap kirim (dikirim manual oleh pengguna). */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}
