import { useSyncExternalStore } from 'react'
import { Decimal } from '@/lib/decimal'
import type { StockUnit } from '@/lib/format'
import { calcSale, type SaleResult } from '@/lib/sale-calc'

export interface CartLine {
  key: string
  productId: string
  name: string
  sku: string
  unit: StockUnit
  /** harga per satuan, string numerik dari DB (snapshot sementara untuk pratinjau) */
  price: string
  qty: string
  discount: string
}

/** Pelanggan terdaftar yang dipilih di keranjang (kartu stempel digital). */
export interface CartCustomer {
  id: string
  name: string
  phone: string
  stamps: number
  stampsRequired: number
  /** nilai maksimal hadiah (rata-rata parfum 5 pembelian), null jika belum 5 stempel */
  reward: string | null
}

export interface CartState {
  lines: CartLine[]
  discount: string
  customerName: string
  note: string
  customer: CartCustomer | null
  /** pakai hadiah 5 stempel di transaksi ini */
  redeem: boolean
  /**
   * Kunci idempotensi checkout. Tetap sama selama isi keranjang tidak berubah,
   * sehingga "coba lagi" setelah gangguan jaringan mengembalikan transaksi yang
   * sama (bukan membuat transaksi kedua). Diganti setiap kali keranjang berubah.
   */
  checkoutKey: string
}

const empty = (): CartState => ({
  lines: [],
  discount: '0',
  customerName: '',
  note: '',
  customer: null,
  redeem: false,
  checkoutKey: crypto.randomUUID(),
})

/** Satu keranjang per outlet, disimpan di memori selama aplikasi terbuka. */
export class CartStore {
  private states = new Map<string, CartState>()
  private listeners = new Set<() => void>()

  get(outletId: string): CartState {
    let s = this.states.get(outletId)
    if (!s) {
      s = empty()
      this.states.set(outletId, s)
    }
    return s
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private set(outletId: string, patch: Partial<CartState>, keepKey = false) {
    const prev = this.get(outletId)
    this.states.set(outletId, { ...prev, ...patch, checkoutKey: keepKey ? prev.checkoutKey : crypto.randomUUID() })
    this.listeners.forEach((l) => l())
  }

  /**
   * Tambah produk. Tanpa diskon: digabung dengan baris produk yang sama (yang
   * juga tanpa diskon). Dengan diskon: selalu baris baru.
   */
  add(outletId: string, p: Omit<CartLine, 'key' | 'discount'> & { discount?: string }) {
    const s = this.get(outletId)
    const discount = p.discount ?? '0'
    const existing = Decimal.from(discount).isZero()
      ? s.lines.find((l) => l.productId === p.productId && Decimal.from(l.discount).isZero())
      : undefined
    if (existing) {
      this.updateLine(outletId, existing.key, { qty: Decimal.from(existing.qty).add(p.qty).toString() })
    } else {
      this.set(outletId, { lines: [...s.lines, { ...p, key: crypto.randomUUID(), discount }] })
    }
  }

  updateLine(outletId: string, key: string, patch: Partial<Pick<CartLine, 'qty' | 'discount'>>) {
    const s = this.get(outletId)
    this.set(outletId, { lines: s.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) })
  }

  /** Ubah jumlah sebesar `step` (bisa negatif). Baris dihapus jika jumlah ≤ 0. */
  step(outletId: string, key: string, step: number) {
    const line = this.get(outletId).lines.find((l) => l.key === key)
    if (!line) return
    const next = Decimal.from(line.qty).add(step)
    if (next.lte(0)) this.remove(outletId, key)
    else this.updateLine(outletId, key, { qty: next.toString() })
  }

  remove(outletId: string, key: string) {
    const s = this.get(outletId)
    this.set(outletId, { lines: s.lines.filter((l) => l.key !== key) })
  }

  setMeta(outletId: string, patch: Partial<Pick<CartState, 'discount' | 'customerName' | 'note'>>) {
    this.set(outletId, patch, !('discount' in patch))
  }

  /** Pilih/lepas pelanggan. Mengubah isi transaksi, jadi kunci checkout diganti. */
  setCustomer(outletId: string, customer: CartCustomer | null) {
    this.set(outletId, { customer, redeem: false, customerName: customer ? customer.name : this.get(outletId).customerName })
  }

  setRedeem(outletId: string, redeem: boolean) {
    const c = this.get(outletId).customer
    this.set(outletId, { redeem: redeem && !!c && c.stamps >= c.stampsRequired && c.reward != null })
  }

  clear(outletId: string) {
    this.states.set(outletId, empty())
    this.listeners.forEach((l) => l())
  }
}

export const cartStore = new CartStore()

export function useCart(outletId: string): CartState {
  return useSyncExternalStore(cartStore.subscribe, () => cartStore.get(outletId))
}

export interface CartTotals {
  result: SaleResult | null
  error: string | null
  /** potongan hadiah stempel (sudah termasuk di result.transactionDiscount) */
  reward: Decimal
  /** transaksi ini akan menambah 1 stempel */
  earnsStamp: boolean
}

/**
 * Pratinjau total dengan aturan yang sama dengan RPC create_sale.
 * Hadiah stempel = min(hadiah kartu, nilai parfum (satuan ml) setelah diskon item,
 * subtotal − diskon manual). Botol & barang lain tetap dibayar.
 */
export function cartTotals(state: CartState): CartTotals {
  const none = { reward: Decimal.zero, earnsStamp: false }
  if (state.lines.length === 0) return { result: null, error: null, ...none }
  try {
    const lines = state.lines.map((l) => ({ price: l.price, cost: 0, qty: l.qty, discount: l.discount }))
    const manual = Decimal.from(state.discount || '0')
    const base = calcSale(lines, manual)
    const perfume = Decimal.sum(base.lines.filter((_, i) => state.lines[i].unit === 'ML').map((r) => r.total))
    const c = state.customer
    if (state.redeem && c && c.reward != null) {
      const reward = Decimal.min(Decimal.min(c.reward, perfume), base.subtotal.sub(manual))
      if (!reward.gt(0)) {
        return { result: base, error: 'Hadiah stempel hanya untuk parfum (ml). Tambahkan parfum ke keranjang.', ...none }
      }
      return { result: calcSale(lines, manual.add(reward)), error: null, reward, earnsStamp: false }
    }
    return { result: base, error: null, reward: Decimal.zero, earnsStamp: !!c && perfume.gt(0) }
  } catch (e) {
    return { result: null, error: (e as Error).message, ...none }
  }
}
