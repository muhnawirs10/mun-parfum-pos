import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_PROMO, DEFAULT_REMINDER, fillTemplate, loadTemplate, saveTemplate } from './messages'

afterEach(() => localStorage.clear())

describe('template pesan WA', () => {
  it('mengisi nama, aroma, dan stempel', () => {
    const t = fillTemplate(DEFAULT_REMINDER, { name: ' Rina ', favorite: 'Valentine', stamps: 3, stampsRequired: 5 })
    expect(t).toContain('Halo Kak Rina,')
    expect(t).toContain('Parfum Valentine Kakak')
    expect(t).toContain('3/5')
    expect(t).toContain('Balas STOP')
  })
  it('aroma kosong diganti kata umum', () => {
    expect(fillTemplate('{aroma}', { name: 'A', favorite: null, stamps: 0, stampsRequired: 5 })).toBe('favorit Kakak')
  })
  it('template disimpan di perangkat', () => {
    expect(loadTemplate('promo')).toBe(DEFAULT_PROMO)
    saveTemplate('promo', 'Diskon {nama}')
    expect(loadTemplate('promo')).toBe('Diskon {nama}')
    expect(loadTemplate('reminder')).toBe(DEFAULT_REMINDER)
  })
})
