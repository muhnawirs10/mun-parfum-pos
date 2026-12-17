import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cartStore } from '@/features/pos/cart-store'
import { renderRoute } from '@/test/render'
import { seedDb, USERS } from '@/test/fake-supabase'

const user = userEvent.setup()

function dbWithCustomers() {
  const db = seedDb()
  db.products.find((p) => p.id === 'p-4')!.current_stock = 10 // botol 30 ml
  db.customers.push(
    { id: 'cu-rina', outlet_id: 'o-tkl', phone: '6281111111111', name: 'Rina', wa_consent: true, is_active: true, created_at: '2026-11-01T00:00:00Z', stamp_values: [40000, 20000, 20000, 20000, 20000], last_date: '2026-10-01', avg_interval_days: 30, favorite_product: 'VALENTINE / SCANDALOUS', seed_purchases: 5 },
    { id: 'cu-budi', outlet_id: 'o-tkl', phone: '6282222222222', name: 'Budi', wa_consent: false, is_active: true, created_at: '2026-11-01T00:00:00Z', stamp_values: [10000], last_date: '2026-09-01', seed_purchases: 1 },
    { id: 'cu-sari', outlet_id: 'o-tkl', phone: '6283333333333', name: 'Sari', wa_consent: true, is_active: true, created_at: '2026-11-01T00:00:00Z', stamp_values: [], last_date: '2026-11-20', avg_interval_days: 30, seed_purchases: 2 },
  )
  return db
}

async function addMl(name: string, qty: string) {
  await user.click(screen.getByRole('button', { name: `Pilih ${name}` }))
  const dialog = await screen.findByRole('dialog', { name })
  await user.clear(within(dialog).getByLabelText(/Jumlah/))
  await user.type(within(dialog).getByLabelText(/Jumlah/), qty)
  await user.click(within(dialog).getByRole('button', { name: /Tambah ke keranjang/ }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name })).not.toBeInTheDocument())
}

async function payQris(total: string) {
  await user.click(screen.getByRole('button', { name: `Bayar ${total}` }))
  const dialog = await screen.findByRole('dialog', { name: 'Pembayaran' })
  await user.click(within(dialog).getByRole('radio', { name: 'QRIS' }))
  await user.click(within(dialog).getByRole('button', { name: `Bayar ${total}` }))
  await screen.findByRole('dialog', { name: 'Transaksi berhasil' })
}

describe('Pelanggan di kasir', () => {
  beforeEach(() => cartStore.clear('o-tkl'))

  it('kasir mendaftarkan pelanggan baru dari nomor WA, transaksi parfum menambah stempel', async () => {
    const { fake, db } = renderRoute('/kasir', USERS.kasir, dbWithCustomers())
    await screen.findByRole('button', { name: 'Pilih VALENTINE / SCANDALOUS' })
    await addMl('VALENTINE / SCANDALOUS', '10')
    await user.click(screen.getByRole('button', { name: /Pelanggan \(kartu stempel\)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Pelanggan' })
    await user.type(within(dialog).getByLabelText('Nomor WA pelanggan'), '0812 9999 0000')
    await user.click(within(dialog).getByRole('button', { name: 'Cari' }))
    await within(dialog).findByTestId('customer-new')
    await user.type(within(dialog).getByLabelText('Nama pelanggan'), 'Dewi')
    // izin WA wajib ditanyakan
    await user.click(within(dialog).getByRole('button', { name: 'Daftarkan & pilih' }))
    expect(within(dialog).getByText(/Tanyakan dulu/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Ya, boleh' }))
    await user.click(within(dialog).getByRole('button', { name: 'Daftarkan & pilih' }))

    const box = await screen.findByTestId('cart-customer')
    expect(box).toHaveTextContent('Dewi')
    expect(box).toHaveTextContent('0812-9999-0000')
    expect(box).toHaveTextContent('Transaksi ini menambah 1 stempel')
    await payQris('Rp20.000')

    const call = fake.calls.rpc.find((c) => c.fn === 'create_sale')!
    expect(call.args).toMatchObject({ p_customer_id: 'cu-4', p_redeem_reward: false, p_customer_name: 'Dewi' })
    expect(db.customers.find((c) => c.id === 'cu-4')).toMatchObject({ phone: '6281299990000', wa_consent: true, stamp_values: [20000] })
  })

  it('stempel penuh: parfum gratis senilai rata-rata 5 pembelian, botol tetap dibayar', async () => {
    const { fake, db } = renderRoute('/kasir', USERS.kasir, dbWithCustomers())
    await screen.findByRole('button', { name: 'Pilih VALENTINE / SCANDALOUS' })
    await addMl('VALENTINE / SCANDALOUS', '15') // Rp30.000
    await user.click(screen.getByRole('button', { name: 'Pilih BOTOL SPRAY 30ML' })) // Rp5.000
    await user.click(screen.getByRole('button', { name: /Pelanggan \(kartu stempel\)/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Pelanggan' })
    await user.type(within(dialog).getByLabelText('Nomor WA pelanggan'), '081111111111')
    await user.click(within(dialog).getByRole('button', { name: 'Cari' }))
    const found = await within(dialog).findByTestId('customer-found')
    expect(found).toHaveTextContent('Rina')
    expect(found).toHaveTextContent('parfum gratis senilai Rp24.000')
    await user.click(within(found).getByRole('button', { name: 'Pilih pelanggan' }))

    await user.click(await screen.findByRole('switch', { name: 'Pakai hadiah stempel' }))
    expect(screen.getByTestId('cart-reward')).toHaveTextContent('−Rp24.000')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('Rp11.000')
    await payQris('Rp11.000')

    const call = fake.calls.rpc.find((c) => c.fn === 'create_sale')!
    expect(call.args).toMatchObject({ p_customer_id: 'cu-rina', p_redeem_reward: true })
    expect(db.transactions[0]).toMatchObject({ total: 11000, loyalty_reward: 24000, loyalty_stamp: false })
    expect(db.customers.find((c) => c.id === 'cu-rina')!.stamp_values).toEqual([])
  })
})

describe('Halaman Pelanggan', () => {
  it('kasir tanpa izin tidak bisa membuka halaman pelanggan', async () => {
    renderRoute('/pelanggan', USERS.kasir, dbWithCustomers())
    expect(await screen.findByText('Akses ditolak')).toBeInTheDocument()
  })

  it('daftar, pengingat (hanya yang setuju WA), dan tombol WA mencatat kontak', async () => {
    const { db } = renderRoute('/pelanggan', USERS.owner, dbWithCustomers())
    const list = await screen.findByRole('list', { name: 'Daftar pelanggan' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getByText('Rina')).toBeInTheDocument()
    expect(list).toHaveTextContent('Gratis parfum Rp24.000 siap dipakai')

    await user.click(screen.getByRole('tab', { name: /Pengingat/ }))
    const reminders = await screen.findByRole('list', { name: 'Daftar pengingat' })
    const items = within(reminders).getAllByRole('listitem')
    expect(items).toHaveLength(1) // Rina; Budi tidak setuju WA, Sari belum jatuh tempo
    expect(items[0]).toHaveTextContent('Rina')
    expect(items[0]).toHaveTextContent('Lewat 21 hari')
    expect(screen.getByText(/1 pelanggan lain cocok, tetapi tidak setuju/)).toBeInTheDocument()

    const link = within(items[0]).getByRole('link', { name: 'Kirim WA ke Rina' })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/6281111111111\?text=Halo%20Kak%20Rina/)
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('Parfum VALENTINE / SCANDALOUS Kakak')
    link.addEventListener('click', (e) => e.preventDefault())
    await user.click(link)
    await waitFor(() => expect(db.contacts).toHaveLength(1))
    expect(db.contacts[0]).toMatchObject({ customer_id: 'cu-rina', kind: 'reminder' })
    expect(await within(reminders).findByText(/Sudah dichat/)).toBeInTheDocument()
  })

  it('promo hanya menampilkan pelanggan yang setuju WA dan memakai pesan yang diubah', async () => {
    renderRoute('/pelanggan', USERS.owner, dbWithCustomers())
    await user.click(await screen.findByRole('tab', { name: /Promo/ }))
    const promo = await screen.findByRole('list', { name: 'Daftar promo' })
    expect(within(promo).getAllByRole('listitem')).toHaveLength(2)
    expect(promo).not.toHaveTextContent('Budi')
    await user.click(screen.getByRole('button', { name: 'Ubah pesan' }))
    const box = screen.getByLabelText('Pesan promo')
    await user.clear(box)
    await user.type(box, 'Diskon akhir tahun untuk Kak {{nama}')
    const link = within(promo).getByRole('link', { name: 'Kirim WA ke Sari' })
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('Diskon akhir tahun untuk Kak Sari')
  })

  it('pemilik menambah pelanggan dari halaman', async () => {
    const { db } = renderRoute('/pelanggan', USERS.owner, dbWithCustomers())
    await user.click(await screen.findByRole('button', { name: 'Tambah pelanggan' }))
    const dialog = await screen.findByRole('dialog', { name: 'Tambah pelanggan' })
    await user.type(within(dialog).getByLabelText('Nomor WA'), '0811 1111 1111')
    await user.type(within(dialog).getByLabelText('Nama'), 'Rina Dua')
    await user.click(within(dialog).getByRole('radio', { name: 'Tidak' }))
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))
    expect(await within(dialog).findByText(/sudah terdaftar atas nama Rina/)).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Nomor WA'))
    await user.type(within(dialog).getByLabelText('Nomor WA'), '0814 4444 4444')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))
    await waitFor(() => expect(db.customers).toHaveLength(4))
    expect(db.customers[3]).toMatchObject({ phone: '6281444444444', name: 'Rina Dua', wa_consent: false })
  })
})
