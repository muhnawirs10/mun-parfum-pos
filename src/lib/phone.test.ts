import { describe, expect, it } from 'vitest'
import { formatPhone, normalizePhone, waLink } from './phone'

describe('nomor WA', () => {
  it('menormalkan ke 62…', () => {
    expect(normalizePhone('0812 3456 7890')).toBe('6281234567890')
    expect(normalizePhone('+62 812-3456-7890')).toBe('6281234567890')
    expect(normalizePhone('81234567890')).toBe('6281234567890')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('')).toBeNull()
  })
  it('menampilkan dan membuat tautan wa.me', () => {
    expect(formatPhone('6281234567890')).toBe('0812-3456-7890')
    expect(waLink('6281234567890', 'Halo Kak & salam')).toBe('https://wa.me/6281234567890?text=Halo%20Kak%20%26%20salam')
  })
})
