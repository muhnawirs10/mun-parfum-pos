import { CartStore, cartTotals } from './cart-store'

const VAL = { productId: 'p-1', name: 'VALENTINE / SCANDALOUS', sku: 'TKL-0001', unit: 'ML' as const, price: '2000' }

describe('CartStore', () => {
  it('menambah, menggabungkan, mengubah, dan menghapus item', () => {
    const s = new CartStore()
    s.add('o', { ...VAL, qty: '10' })
    s.add('o', { ...VAL, qty: '2.5' })
    expect(s.get('o').lines).toHaveLength(1)
    expect(s.get('o').lines[0].qty).toBe('12.5')
    const key = s.get('o').lines[0].key
    s.step('o', key, -2.5)
    expect(s.get('o').lines[0].qty).toBe('10')
    s.step('o', key, -10)
    expect(s.get('o').lines).toHaveLength(0)
  })

  it('total keranjang 10 ml = Rp20.000; diskon dihitung seperti di database', () => {
    const s = new CartStore()
    s.add('o', { ...VAL, qty: '10' })
    expect(cartTotals(s.get('o')).result!.total.toString()).toBe('20000')
    s.updateLine('o', s.get('o').lines[0].key, { discount: '1000' })
    s.setMeta('o', { discount: '2000' })
    expect(cartTotals(s.get('o')).result!.total.toString()).toBe('17000')
    s.setMeta('o', { discount: '30000' })
    expect(cartTotals(s.get('o')).error).toBe('Diskon transaksi melebihi subtotal')
  })

  it('kunci checkout tetap selama keranjang tidak berubah, berganti saat berubah, dan setelah dikosongkan', () => {
    const s = new CartStore()
    s.add('o', { ...VAL, qty: '10' })
    const k1 = s.get('o').checkoutKey
    expect(s.get('o').checkoutKey).toBe(k1)
    s.setMeta('o', { customerName: 'Budi' }) // tidak mengubah isi penjualan
    expect(s.get('o').checkoutKey).toBe(k1)
    s.add('o', { ...VAL, qty: '1' })
    const k2 = s.get('o').checkoutKey
    expect(k2).not.toBe(k1)
    s.setMeta('o', { discount: '500' })
    expect(s.get('o').checkoutKey).not.toBe(k2)
    const k3 = s.get('o').checkoutKey
    s.clear('o')
    expect(s.get('o').lines).toHaveLength(0)
    expect(s.get('o').checkoutKey).not.toBe(k3)
  })

  it('item berdiskon menjadi baris tersendiri', () => {
    const s = new CartStore()
    s.add('o', { ...VAL, qty: '10' })
    s.add('o', { ...VAL, qty: '5', discount: '1000' })
    expect(s.get('o').lines.map((l) => [l.qty, l.discount])).toEqual([['10', '0'], ['5', '1000']])
  })

  it('keranjang terpisah per outlet', () => {
    const s = new CartStore()
    s.add('tkl', { ...VAL, qty: '10' })
    expect(s.get('mks').lines).toHaveLength(0)
  })
})

describe('Kartu stempel di keranjang', () => {
  const customer = { id: 'cu-1', name: 'Rina', phone: '6281234567890', stamps: 5, stampsRequired: 5, reward: '30000' }

  it('pelanggan dengan parfum mendapat stempel; botol saja tidak', () => {
    const s = new CartStore()
    s.add('o', { productId: 'b', name: 'Botol 30ml', sku: 'B', unit: 'PCS', price: '5000', qty: '1' })
    s.setCustomer('o', { ...customer, stamps: 2, reward: null })
    expect(cartTotals(s.get('o')).earnsStamp).toBe(false)
    s.add('o', { productId: 'v', name: 'Valentine', sku: 'V', unit: 'ML', price: '2000', qty: '30' })
    expect(cartTotals(s.get('o')).earnsStamp).toBe(true)
    expect(s.get('o').customerName).toBe('Rina')
  })

  it('hadiah memotong parfum saja (botol tetap dibayar), dibatasi nilai hadiah', () => {
    const s = new CartStore()
    s.add('o', { productId: 'v', name: 'Valentine', sku: 'V', unit: 'ML', price: '2000', qty: '30' }) // 60.000
    s.add('o', { productId: 'b', name: 'Botol 30ml', sku: 'B', unit: 'PCS', price: '5000', qty: '1' })
    s.setCustomer('o', customer)
    const key = s.get('o').checkoutKey
    s.setRedeem('o', true)
    expect(s.get('o').checkoutKey).not.toBe(key)
    let t = cartTotals(s.get('o'))
    expect(t.reward.toString()).toBe('30000')
    expect(t.earnsStamp).toBe(false)
    expect(t.result!.total.toString()).toBe('35000')

    // parfum lebih murah dari hadiah: gratis parfumnya saja, botol tetap Rp5.000
    s.updateLine('o', s.get('o').lines[0].key, { qty: '10' })
    t = cartTotals(s.get('o'))
    expect(t.reward.toString()).toBe('20000')
    expect(t.result!.total.toString()).toBe('5000')
  })

  it('hadiah tanpa parfum ditolak; lepas pelanggan mematikan hadiah', () => {
    const s = new CartStore()
    s.add('o', { productId: 'b', name: 'Botol 30ml', sku: 'B', unit: 'PCS', price: '5000', qty: '1' })
    s.setCustomer('o', customer)
    s.setRedeem('o', true)
    expect(cartTotals(s.get('o')).error).toMatch(/hanya untuk parfum/)
    s.setCustomer('o', null)
    expect(s.get('o').redeem).toBe(false)
    expect(cartTotals(s.get('o')).error).toBeNull()
    // belum 5 stempel: tidak bisa dipakai
    s.setCustomer('o', { ...customer, stamps: 3, reward: null })
    s.setRedeem('o', true)
    expect(s.get('o').redeem).toBe(false)
  })
})
