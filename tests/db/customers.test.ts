import { asUser, createValentine, createWorld, errorOf, pool, sql, uuid, type World } from './helpers'

let w: World
let valentine: string // Rp2.000/ml
let botol: string // Rp5.000/botol

async function sale(
  user: string,
  items: { product_id: string; quantity: string; discount_amount?: string }[],
  opts: { customer?: string | null; redeem?: boolean; received?: string | null; discount?: string; method?: string } = {},
) {
  const [{ r }] = await asUser(
    user,
    `select public.create_sale(p_outlet_id => $1, p_items => $2::jsonb, p_payment_method => $3::public.payment_method,
       p_amount_received => $4, p_idempotency_key => $5, p_discount_amount => $6,
       p_customer_id => $7, p_redeem_reward => $8) as r`,
    [w.tkl, JSON.stringify(items), opts.method ?? 'cash', opts.received ?? '1000000', uuid(), opts.discount ?? '0', opts.customer ?? null, opts.redeem ?? false],
  )
  return r
}

async function save(user: string, phone: string, name: string, consent = true, outlet = w.tkl) {
  const [{ r }] = await asUser(user, `select public.save_customer($1, $2, $3, $4) as r`, [outlet, phone, name, consent])
  return r
}

async function card(phone: string, user = w.kasirTkl) {
  const [{ r }] = await asUser(user, `select public.find_customer($1, $2) as r`, [w.tkl, phone])
  return r
}

/** Geser tanggal transaksi (simulasi pembelian di masa lalu). */
async function backdate(trxId: string, daysAgo: number) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query(`select set_config('app.trx_write', 'on', true)`)
    await c.query(
      `update public.transactions set business_date = (now() at time zone 'Asia/Makassar')::date - $2::int,
              created_at = now() - make_interval(days => $2::int) where id = $1`,
      [trxId, daysAgo],
    )
    await c.query('commit')
  } finally {
    c.release()
  }
}

beforeEach(async () => {
  w = await createWorld()
  valentine = await createValentine(w, w.tkl, '5000')
  const [{ p }] = await asUser(w.owner, `select public.create_product($1, 'Botol 30 ml', 'BOTOL', 5000, 5000, 100) as p`, [w.tkl])
  botol = p.id
})

describe('Data pelanggan', () => {
  it('kasir mendaftarkan pelanggan; nomor dinormalkan ke 62…; dicari dengan format apa pun', async () => {
    expect(await card('0812 3456 7890')).toBeNull()
    const c = await save(w.kasirTkl, '0812-3456-7890', '  Andi  ')
    expect(c).toMatchObject({ phone: '6281234567890', name: 'Andi', wa_consent: true, stamps: 0, reward: null, purchase_count: 0 })
    expect((await card('+62 812 3456 7890')).id).toBe(c.id)
    expect((await card('81234567890')).id).toBe(c.id)
  })

  it('nomor tidak valid, nama kosong, dan nomor ganda ditolak', async () => {
    expect(await errorOf(save(w.kasirTkl, '12345', 'X'))).toMatch(/Nomor WA tidak valid/)
    expect(await errorOf(save(w.kasirTkl, '081234567890', ' '))).toMatch(/Nama pelanggan wajib/)
    await save(w.kasirTkl, '081234567890', 'Andi')
    expect(await errorOf(save(w.kasirTkl, '6281234567890', 'Budi'))).toMatch(/sudah terdaftar atas nama Andi/)
  })

  it('pelanggan per outlet: kasir MKS tidak melihat pelanggan TKL; orang luar ditolak', async () => {
    await save(w.kasirTkl, '081234567890', 'Andi')
    const [{ r }] = await asUser(w.kasirMks, `select public.find_customer($1, $2) as r`, [w.mks, '081234567890'])
    expect(r).toBeNull()
    expect(await errorOf(asUser(w.kasirMks, `select public.find_customer($1, $2)`, [w.tkl, '081234567890']))).toMatch(/Akses ditolak/)
    expect(await errorOf(asUser(w.outsider, `select public.find_customer($1, $2)`, [w.tkl, '081234567890']))).toMatch(/Akses ditolak/)
  })

  it('daftar, ubah, dan hapus pelanggan butuh customers.manage (bawaan: owner)', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi', false)
    expect(await errorOf(asUser(w.kasirTkl, `select public.list_customers($1)`, [w.tkl]))).toMatch(/customers.manage/)
    expect(await errorOf(asUser(w.adminTkl, `select public.list_customers($1)`, [w.tkl]))).toMatch(/customers.manage/)
    expect(
      await errorOf(asUser(w.kasirTkl, `select public.save_customer($1, $2, 'Andi B', true, null, $3)`, [w.tkl, '081234567890', c.id])),
    ).toMatch(/customers.manage/)

    const [{ r: upd }] = await asUser(w.owner, `select public.save_customer($1, $2, 'Andi B', true, 'suka manis', $3) as r`, [w.tkl, '081234567890', c.id])
    expect(upd).toMatchObject({ name: 'Andi B', wa_consent: true, notes: 'suka manis' })
    const [{ r: list }] = await asUser(w.owner, `select public.list_customers($1, '0812') as r`, [w.tkl])
    expect(list).toHaveLength(1)

    // owner dapat mendelegasikan ke admin
    await asUser(w.owner, `update public.outlet_users set permissions = '{customers.manage}' where user_id = $1`, [w.adminTkl])
    await asUser(w.adminTkl, `select public.set_customer_active($1, false)`, [c.id])
    expect(await card('081234567890')).toBeNull()
    // didaftarkan lagi → data lama aktif kembali (riwayat tetap)
    const again = await save(w.kasirTkl, '081234567890', 'Andi', true)
    expect(again.id).toBe(c.id)
  })

  it('tabel pelanggan tidak dapat dibaca atau ditulis langsung oleh klien', async () => {
    expect(await errorOf(asUser(w.owner, `select * from public.customers`))).toMatch(/permission denied/)
    expect(await errorOf(asUser(w.owner, `insert into public.customer_contacts (outlet_id, customer_id, kind) values ($1, $1, 'promo')`, [w.tkl]))).toMatch(
      /permission denied/,
    )
  })
})

describe('Kartu stempel: beli 5x, ke-6 parfum gratis (botol tetap bayar)', () => {
  it('stempel per transaksi berparfum; botol tidak ikut nilai; hanya-botol tidak dapat stempel', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    // nilai parfum: 60.000, 20.000, 30.000, 40.000, 50.000 → rata-rata 40.000
    const s1 = await sale(w.kasirTkl, [{ product_id: valentine, quantity: '30' }, { product_id: botol, quantity: '1' }], { customer: c.id })
    expect(s1).toMatchObject({ total: 65000, loyalty_stamp: true, stamps: 1, customer_name: 'Andi' })
    const only = await sale(w.kasirTkl, [{ product_id: botol, quantity: '1' }], { customer: c.id })
    expect(only).toMatchObject({ loyalty_stamp: false, stamps: 1 })
    for (const ml of ['10', '15', '20', '25']) await sale(w.kasirTkl, [{ product_id: valentine, quantity: ml }], { customer: c.id })
    expect(await card('081234567890')).toMatchObject({ stamps: 5, reward: 40000, purchase_count: 6 })
  })

  it('diskon item mengurangi nilai parfum yang dirata-rata', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10', discount_amount: '5000' }], { customer: c.id }) // 15.000
    for (let i = 0; i < 4; i++) await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id }) // 20.000
    expect((await card('081234567890')).reward).toBe(19000)
  })

  it('pembelian ke-6 memakai hadiah: parfum gratis sampai rata-rata, botol dibayar, tidak dapat stempel, kartu mulai lagi', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    for (let i = 0; i < 5; i++) await sale(w.kasirTkl, [{ product_id: valentine, quantity: '15' }], { customer: c.id }) // 30.000
    expect(await card('081234567890')).toMatchObject({ stamps: 5, reward: 30000 })

    // 20 ml (40.000) + botol: gratis 30.000 → bayar 10.000 + 5.000
    const r = await sale(w.kasirTkl, [{ product_id: valentine, quantity: '20' }, { product_id: botol, quantity: '1' }], {
      customer: c.id,
      redeem: true,
      received: '15000',
    })
    expect(r).toMatchObject({ total: 15000, discount_amount: 30000, loyalty_reward: 30000, loyalty_stamp: false, stamps: 0 })
    const [t] = await sql(`select subtotal, discount_amount, total, loyalty_reward from public.transactions where id = $1`, [r.id])
    expect(t).toEqual({ subtotal: '45000.00', discount_amount: '30000.00', total: '15000.00', loyalty_reward: '30000.00' })
    expect(await card('081234567890')).toMatchObject({ stamps: 0, reward: null })
  })

  it('hadiah tidak melebihi nilai parfum di keranjang (sisa hangus); hanya botol ditolak', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    for (let i = 0; i < 5; i++) await sale(w.kasirTkl, [{ product_id: valentine, quantity: '30' }], { customer: c.id }) // 60.000
    expect(await errorOf(sale(w.kasirTkl, [{ product_id: botol, quantity: '1' }], { customer: c.id, redeem: true }))).toMatch(/hanya untuk parfum/)
    const r = await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }, { product_id: botol, quantity: '1' }], {
      customer: c.id,
      redeem: true,
      received: '5000',
    })
    expect(r).toMatchObject({ total: 5000, loyalty_reward: 20000 })
  })

  it('stempel belum cukup, tanpa pelanggan, atau pelanggan outlet lain ditolak', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id })
    expect(await errorOf(sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id, redeem: true }))).toMatch(/belum cukup \(1\/5\)/)
    expect(await errorOf(sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { redeem: true }))).toMatch(/Pilih pelanggan/)
    const [{ r: m }] = await asUser(w.kasirMks, `select public.save_customer($1, '081299999999', 'Mks', false) as r`, [w.mks])
    expect(await errorOf(sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: m.id }))).toMatch(/Pelanggan tidak ditemukan/)
  })

  it('pembatalan: stempel dari transaksi batal hilang; hadiah yang dibatalkan mengembalikan 5 stempel', async () => {
    const c = await save(w.kasirTkl, '081234567890', 'Andi')
    const ids: string[] = []
    for (let i = 0; i < 5; i++) ids.push((await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id })).id)
    await asUser(w.owner, `select public.void_transaction($1, 'salah input')`, [ids[4]])
    expect(await card('081234567890')).toMatchObject({ stamps: 4, reward: null })
    await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id })
    const red = await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id, redeem: true, received: '0' })
    expect(red.total).toBe(0)
    expect((await card('081234567890')).stamps).toBe(0)
    await asUser(w.owner, `select public.void_transaction($1, 'batal')`, [red.id])
    expect(await card('081234567890')).toMatchObject({ stamps: 5, reward: 20000 })
  })

  it('panggilan lama create_sale (tanpa pelanggan) tetap berjalan', async () => {
    const [{ r }] = await asUser(
      w.kasirTkl,
      `select public.create_sale($1, $2::jsonb, 'qris', null, $3, 0, 'ref', 'Tamu', 'catatan') as r`,
      [w.tkl, JSON.stringify([{ product_id: valentine, quantity: '5' }]), uuid()],
    )
    expect(r).toMatchObject({ total: 10000, customer_id: null, customer_name: 'Tamu', loyalty_stamp: false, stamps: null })
  })
})

describe('Pengingat beli ulang & promo WA', () => {
  it('pelanggan yang lewat jarak beli biasanya muncul; yang belum setuju WA disembunyikan (dihitung)', async () => {
    const rutin = await save(w.kasirTkl, '081200000001', 'Rutin') // beli tiap ~30 hari, terakhir 35 hari lalu
    const baru = await save(w.kasirTkl, '081200000002', 'Baru') // 1x beli, 31 hari lalu → pakai 30 hari
    const aman = await save(w.kasirTkl, '081200000003', 'Aman') // beli 5 hari lalu
    const diam = await save(w.kasirTkl, '081200000004', 'Diam', false) // lewat jadwal, tanpa izin WA
    const buy = async (cid: string, daysAgo: number) =>
      backdate((await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: cid })).id, daysAgo)
    await buy(rutin.id, 95)
    await buy(rutin.id, 65)
    await buy(rutin.id, 35)
    await buy(baru.id, 31)
    await buy(aman.id, 5)
    await buy(diam.id, 40)

    const [{ r }] = await asUser(w.owner, `select public.get_repeat_reminders($1) as r`, [w.tkl])
    expect(r.hidden_no_consent).toBe(1)
    expect(r.items.map((i: any) => i.name)).toEqual(['Rutin', 'Baru'])
    expect(r.items[0]).toMatchObject({ interval_days: 30, interval_estimated: false, days_overdue: 5, favorite_product: 'VALENTINE / SCANDALOUS', reminded_at: null })
    expect(r.items[1]).toMatchObject({ interval_days: 30, interval_estimated: true, days_overdue: 1 })

    await asUser(w.owner, `select public.log_customer_contact($1, 'reminder', 'Halo')`, [rutin.id])
    const [{ r: r2 }] = await asUser(w.owner, `select public.get_repeat_reminders($1) as r`, [w.tkl])
    expect(r2.items[0].reminded_at).not.toBeNull()
    expect(await errorOf(asUser(w.owner, `select public.log_customer_contact($1, 'promo')`, [diam.id]))).toMatch(/belum setuju/)
    expect(await errorOf(asUser(w.kasirTkl, `select public.get_repeat_reminders($1)`, [w.tkl]))).toMatch(/customers.manage/)
  })

  it('jarak beli minimal 7 hari (dua kali beli berdekatan tidak membuat pengingat tiap hari)', async () => {
    const c = await save(w.kasirTkl, '081200000001', 'Cepat')
    for (const d of [4, 3]) await backdate((await sale(w.kasirTkl, [{ product_id: valentine, quantity: '5' }], { customer: c.id })).id, d)
    const [{ r }] = await asUser(w.owner, `select public.get_repeat_reminders($1) as r`, [w.tkl])
    expect(r.items).toEqual([])
  })

  it('filter promo: aroma, lama tidak belanja, minimal pembelian; hanya yang setuju WA', async () => {
    const [{ p: other }] = await asUser(w.owner, `select public.create_product($1, 'Vanilla Ice', 'ML', 2000, 839, 500) as p`, [w.tkl])
    const a = await save(w.kasirTkl, '081200000001', 'A')
    const b = await save(w.kasirTkl, '081200000002', 'B')
    const c = await save(w.kasirTkl, '081200000003', 'C', false)
    await save(w.kasirTkl, '081200000004', 'D') // belum pernah belanja
    await backdate((await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: a.id })).id, 70)
    await backdate((await sale(w.kasirTkl, [{ product_id: other.id, quantity: '10' }], { customer: b.id })).id, 3)
    await sale(w.kasirTkl, [{ product_id: valentine, quantity: '10' }], { customer: c.id })

    const q = async (args: string, params: unknown[] = []) => (await asUser(w.owner, `select public.list_promo_targets($1${args}) as r`, [w.tkl, ...params]))[0].r
    expect((await q('')).items.map((i: any) => i.name).sort()).toEqual(['A', 'B', 'D'])
    const byScent = await q(', p_product_id => $2', [valentine])
    expect(byScent.items.map((i: any) => i.name)).toEqual(['A'])
    expect(byScent.hidden_no_consent).toBe(1)
    expect((await q(', p_min_days_since => 60')).items.map((i: any) => i.name)).toEqual(['A'])
    expect((await q(', p_max_days_since => 7, p_min_purchases => 1')).items.map((i: any) => i.name)).toEqual(['B'])
  })
})
