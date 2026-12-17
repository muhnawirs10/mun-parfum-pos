import type { SupabaseClient } from '@supabase/supabase-js'
import type { OutletAccess } from '@/features/auth/permissions'
import { PERMISSIONS } from '@/features/auth/permissions'
import { calcSale } from '@/lib/sale-calc'
import { handle as handleAdminUsers } from '../../supabase/functions/admin-users/handler'

export interface FakeUser {
  id: string
  email: string
  password: string
  full_name: string
  username?: string
  is_owner?: boolean
  access: OutletAccess[]
}

const TKL = { outlet_id: 'o-tkl', outlet_code: 'TKL', outlet_name: 'MUN Parfum Takalar' }
const MKS = { outlet_id: 'o-mks', outlet_code: 'MKS', outlet_name: 'MUN Parfum Makassar' }

export const USERS: Record<'owner' | 'admin' | 'kasir' | 'orphan', FakeUser> = {
  owner: {
    id: 'u-owner',
    email: 'owner@munparfum.id',
    password: 'rahasia123',
    full_name: 'Nawir',
    username: 'nawir08',
    is_owner: true,
    access: [
      { ...TKL, role: 'owner', permissions: [...PERMISSIONS] },
      { ...MKS, role: 'owner', permissions: [...PERMISSIONS] },
    ],
  },
  admin: {
    id: 'u-admin',
    email: 'admin@staff.munparfum.local',
    password: 'rahasia123',
    full_name: 'Admin TKL',
    username: 'admin',
    access: [
      {
        ...TKL,
        role: 'admin',
        permissions: ['pos.sell', 'transactions.view_all', 'transactions.void', 'products.manage', 'stock.manage', 'cost.view', 'reports.view', 'closing.perform'],
      },
    ],
  },
  kasir: {
    id: 'u-kasir',
    email: 'kasir1@staff.munparfum.local',
    password: 'rahasia123',
    full_name: 'Kasir Satu',
    username: 'kasir1',
    access: [{ ...TKL, role: 'kasir', permissions: ['pos.sell'] }],
  },
  orphan: { id: 'u-orphan', email: 'baru@munparfum.id', password: 'rahasia123', full_name: 'Baru', access: [] },
}

type Row = Record<string, unknown>

export interface FakeDb {
  products: Row[]
  categories: Row[]
  dashboard: Row | null
  uploads: string[]
  movements: Row[]
  /** Paksa RPC tertentu gagal (simulasi error server / jaringan). */
  failRpc: Record<string, { message: string; code?: string }>
  /** RPC dijalankan di server, tetapi responsnya "hilang" (jaringan putus). */
  dropResponseOnce: Record<string, boolean>
  transactions: Row[]
  settings: Row[]
  expenses: Row[]
  cashSessions: Row[]
  staff: Row[]
  outlets: Row[]
  audit: Row[]
  /** pelanggan: stamp_values = nilai parfum per stempel yang belum ditukar */
  customers: Row[]
  contacts: Row[]
}

export function seedDb(): FakeDb {
  const now = '2026-11-21T13:00:00Z'
  const p = (i: number, name: string, price: number, cost: number, stock: number, extra: Row = {}): Row => ({
    id: `p-${i}`,
    outlet_id: 'o-tkl',
    category_id: 'c-parfum',
    sku: `TKL-000${i}`,
    name,
    description: null,
    image_url: null,
    unit: 'ML',
    sell_price: price,
    cost_price: cost,
    current_stock: stock,
    min_stock: 50,
    is_active: true,
    created_at: now,
    updated_at: now,
    ...extra,
  })
  return {
    products: [
      p(1, 'VALENTINE / SCANDALOUS', 2000, 1014, 307),
      p(2, 'AIGNER BLUE / BLUE EMO', 3000, 1212, 231),
      p(3, 'SELENA GOMES', 2000, 1000, 48.5),
      p(4, 'BOTOL SPRAY 30ML', 5000, 2500, 0, { unit: 'PCS', category_id: null, min_stock: 5 }),
      p(5, 'PRODUK LAMA', 1000, 500, 10, { is_active: false }),
      p(6, 'PRODUK MAKASSAR', 2000, 1000, 100, { outlet_id: 'o-mks' }),
    ],
    categories: [
      { id: 'c-parfum', outlet_id: 'o-tkl', name: 'PARFUM', sort_order: 0, is_active: true },
      { id: 'c-lain', outlet_id: 'o-tkl', name: 'Lainnya', sort_order: 1, is_active: true },
    ],
    dashboard: null,
    uploads: [],
    movements: [
      { id: 'm-1', created_at: '2026-11-20T02:00:00Z', movement_type: 'initial', quantity: 307, stock_before: 0, stock_after: 307, reason: 'Stok awal', product_id: 'p-1', product_name: 'VALENTINE / SCANDALOUS', sku: 'TKL-0001', unit: 'ML', user_name: 'Nawir', transaction_id: null, transaction_number: null },
      { id: 'm-2', created_at: '2026-11-21T15:11:00Z', movement_type: 'sale', quantity: -10, stock_before: 317, stock_after: 307, reason: 'Penjualan', product_id: 'p-1', product_name: 'VALENTINE / SCANDALOUS', sku: 'TKL-0001', unit: 'ML', user_name: 'Kasir Satu', transaction_id: 't-1', transaction_number: 'MP-TKL-20261121-0001' },
      { id: 'm-3', created_at: '2026-11-21T03:00:00Z', movement_type: 'stock_out', quantity: -1.5, stock_before: 50, stock_after: 48.5, reason: 'Botol pecah / tumpah', product_id: 'p-3', product_name: 'SELENA GOMES', sku: 'TKL-0003', unit: 'ML', user_name: 'Admin TKL', transaction_id: null, transaction_number: null },
    ],
    failRpc: {},
    dropResponseOnce: {},
    transactions: [],
    settings: [],
    expenses: [],
    cashSessions: [],
    outlets: [
      { id: 'o-mks', code: 'MKS', name: 'MUN Parfum Makassar', address: null, phone: null, logo_url: null, is_active: true },
      { id: 'o-tkl', code: 'TKL', name: 'MUN Parfum Takalar', address: 'Jl. Poros Takalar', phone: '0812-0000-0000', logo_url: null, is_active: true },
    ],
    staff: Object.values(USERS)
      .filter((u) => u.id !== 'u-orphan')
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        username: u.username ?? null,
        is_owner: !!u.is_owner,
        is_active: true,
        created_at: '2026-11-01T00:00:00Z',
        assignments: u.is_owner
          ? []
          : u.access.map((a) => ({
              id: `ou-${u.id}-${a.outlet_id}`,
              outlet_id: a.outlet_id,
              outlet_code: a.outlet_code,
              outlet_name: a.outlet_name,
              role: a.role,
              permissions: [],
              revoked_permissions: [],
              is_active: true,
            })),
      })),
    customers: [],
    contacts: [],
    audit: [
      { id: 'a1', created_at: '2026-11-21T15:11:00Z', action: 'create', entity: 'transactions', entity_id: 't1', details: { number: 'MP-TKL-20261121-0001', total: 20000 }, user_name: 'Kasir Satu', outlet_code: 'TKL' },
      { id: 'a2', created_at: '2026-11-21T09:00:00Z', action: 'update', entity: 'products', entity_id: 'p-1', details: { new: { name: 'VALENTINE / SCANDALOUS', sku: 'TKL-0001' } }, user_name: 'Nawir', outlet_code: 'TKL' },
    ],
  }
}

class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private filters: [string, unknown][] = []
  private mode: 'select' | 'insert' | 'update' = 'select'
  private payload: Row | null = null
  private wantSingle = false
  private rows: () => Row[]
  private columns: string[] | null
  private onInsert: (r: Row) => Row
  private table: string
  private log: { table: string; op: string; payload: unknown }[]
  constructor(
    rows: () => Row[],
    columns: string[] | null,
    onInsert: (r: Row) => Row,
    table: string,
    log: { table: string; op: string; payload: unknown }[],
  ) {
    this.rows = rows
    this.columns = columns
    this.onInsert = onInsert
    this.table = table
    this.log = log
  }
  select(cols?: string) {
    if (this.mode === 'select' && cols) this.columns = cols.split(',').map((c) => c.trim())
    return this
  }
  eq(col: string, val: unknown) {
    this.filters.push([col, val])
    return this
  }
  order() {
    return this
  }
  single() {
    this.wantSingle = true
    return this
  }
  insert(row: Row) {
    this.mode = 'insert'
    this.payload = row
    return this
  }
  update(patch: Row) {
    this.mode = 'update'
    this.payload = patch
    return this
  }
  private run(): { data: unknown; error: unknown } {
    const match = (r: Row) => this.filters.every(([c, v]) => r[c] === v)
    if (this.mode === 'insert') {
      this.log.push({ table: this.table, op: 'insert', payload: this.payload })
      try {
        const created = this.onInsert(this.payload!)
        return { data: this.wantSingle ? created : [created], error: null }
      } catch (e) {
        return { data: null, error: { code: (e as { code?: string }).code ?? '42501', message: (e as Error).message } }
      }
    }
    if (this.mode === 'update') {
      this.log.push({ table: this.table, op: 'update', payload: this.payload })
      this.rows().filter(match).forEach((r) => Object.assign(r, this.payload))
      return { data: null, error: null }
    }
    const pick = (r: Row) => (this.columns ? Object.fromEntries(this.columns.map((c) => [c, r[c]])) : { ...r })
    const out = this.rows().filter(match).map(pick)
    if (this.wantSingle) return out[0] ? { data: out[0], error: null } : { data: null, error: { message: 'not found' } }
    return { data: out, error: null }
  }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, fail)
  }
}

/** Klien Supabase palsu: auth + backend kecil di memori untuk tes UI. */
export function createFakeSupabase(initialUser: FakeUser | null = null, db: FakeDb = seedDb()) {
  let current: FakeUser | null = initialUser
  const listeners = new Set<(event: string, session: unknown) => void>()
  const sessionOf = (u: FakeUser | null) => (u ? { access_token: 't', user: { id: u.id, email: u.email } } : null)
  const calls = {
    signIn: [] as string[],
    signOut: 0,
    rpc: [] as { fn: string; args: Record<string, unknown> }[],
    writes: [] as { table: string; op: string; payload: unknown }[],
    functions: [] as { name: string; body: Record<string, unknown> }[],
    adminUpdates: [] as { id: string; attrs: Record<string, unknown> }[],
    authUpdates: [] as Record<string, unknown>[],
  }
  const perms = (outlet: unknown) => current?.access.find((a) => a.outlet_id === outlet)?.permissions ?? []
  let skuCounter = 100

  const saleResult = (t: Row) => ({
    id: t.id,
    number: t.number,
    business_date: t.business_date,
    status: t.status,
    total: t.total,
    subtotal: t.subtotal,
    item_count: t.item_count,
    payment_method: t.payment_method,
    amount_paid: t.amount_paid,
    change_amount: t.change_amount,
    created_at: t.created_at,
    customer_id: t.customer_id ?? null,
    loyalty_stamp: !!t.loyalty_stamp,
    loyalty_reward: t.loyalty_reward ?? 0,
    stamps: t.customer_id ? card(db.customers.find((c) => c.id === t.customer_id)!).stamps : null,
  })

  const normalizePhone = (raw: unknown) => {
    let d = String(raw ?? '').replace(/\D/g, '')
    if (d.startsWith('0')) d = '62' + d.slice(1)
    else if (d.startsWith('8')) d = '62' + d
    return /^62\d{8,13}$/.test(d) ? d : null
  }
  const loyalty = (c: Row) => {
    const values = (c.stamp_values as number[] | undefined) ?? []
    const reward = values.length >= 5 ? Math.round(values.slice(0, 5).reduce((a, b) => a + b, 0) / 5) : null
    return { stamps: values.length, reward }
  }
  const card = (c: Row) => {
    const tx = db.transactions.filter((t) => t.customer_id === c.id && t.status === 'completed')
    return {
      id: c.id, outlet_id: c.outlet_id, phone: c.phone, name: c.name, wa_consent: c.wa_consent, notes: c.notes ?? null,
      is_active: c.is_active, created_at: c.created_at, ...loyalty(c), stamps_required: 5,
      purchase_count: (c.seed_purchases as number | undefined) ?? tx.length,
      last_purchase_date: (c.last_date as string | undefined) ?? (tx.length ? '2026-11-21' : null),
    }
  }
  const denied = (perm: string) => ({ data: null, error: { code: '42501', message: `Akses ditolak: izin ${perm} diperlukan` } })

  const sessionJson = (s: Row) => {
    const tx = db.transactions.filter((t) => t.status === 'completed' && t.cash_session_id === s.id)
    const cash = tx.filter((t) => t.payment_method === 'cash').reduce((n, t) => n + Number(t.total), 0)
    const methods = new Map<string, number>()
    tx.forEach((t) => methods.set(t.payment_method as string, (methods.get(t.payment_method as string) ?? 0) + Number(t.total)))
    return {
      ...s,
      transaction_count: tx.length,
      sales_total: tx.reduce((n, t) => n + Number(t.total), 0),
      cash_sales: cash,
      by_payment_method: [...methods.entries()].map(([method, amount]) => ({ method, amount })),
      expected_cash: (s.expected_cash_final as number | null) ?? Number(s.opening_cash) + cash,
      closed_by_name: s.status === 'closed' ? s.opened_by_name : null,
      note: null,
    }
  }

  const DELEGABLE = ['closing.perform', 'transactions.view_all']
  const canManageStaff = (outletId: string, role: string, permissions: string[]) => {
    if (!current || role === 'owner') return false
    if (current.is_owner) return true
    return role === 'kasir' && perms(outletId).includes('users.manage') && permissions.every((p) => DELEGABLE.includes(p))
  }
  const canManageUser = (userId: string) => {
    if (!current || userId === current.id) return false
    const m = db.staff.find((x) => x.id === userId)
    if (!m || m.is_owner) return false
    if (current.is_owner) return true
    const as = m.assignments as Row[]
    return as.length > 0 && as.every((a) => a.role === 'kasir' && perms(a.outlet_id as string).includes('users.manage'))
  }

  async function runRpc(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> {
      switch (fn) {
        case 'list_staff': {
          if (!current?.is_owner && !current?.access.some((a) => a.permissions.includes('users.manage')))
            return { data: null, error: { code: '42501', message: 'Akses ditolak: izin users.manage diperlukan' } }
          return { data: db.staff.map((m) => ({ ...m, is_self: m.id === current?.id, can_manage: canManageUser(m.id as string) })), error: null }
        }
        case 'can_manage_staff':
          return { data: canManageStaff(args.p_outlet_id as string, args.p_role as string, (args.p_permissions as string[]) ?? []), error: null }
        case 'can_manage_user':
          return { data: canManageUser(args.p_user_id as string), error: null }
        case 'assign_outlet_user': {
          const m = db.staff.find((x) => x.id === args.p_user_id)
          if (!m) return { data: null, error: { code: 'P0002', message: 'Pengguna tidak ditemukan' } }
          if (!canManageStaff(args.p_outlet_id as string, args.p_role as string, (args.p_permissions as string[]) ?? []))
            return { data: null, error: { code: '42501', message: 'Akses ditolak: tidak boleh menetapkan peran/izin ini' } }
          const list = m.assignments as Row[]
          const o = db.outlets.find((x) => x.id === args.p_outlet_id)!
          const row = { id: `ou-${m.id}-${o.id}`, outlet_id: o.id, outlet_code: o.code, outlet_name: o.name, role: args.p_role, permissions: args.p_permissions, revoked_permissions: args.p_revoked, is_active: args.p_active }
          const i = list.findIndex((a) => a.outlet_id === o.id)
          if (i >= 0) list[i] = row
          else list.push(row)
          return { data: row.id, error: null }
        }
        case 'set_staff_active': {
          if (!current?.is_owner) return { data: null, error: { code: '42501', message: 'Akses ditolak: hanya pemilik' } }
          db.staff.find((x) => x.id === args.p_user_id)!.is_active = args.p_active
          return { data: null, error: null }
        }
        case 'update_staff_name': {
          const m = db.staff.find((x) => x.id === args.p_user_id)
          if (m) m.full_name = args.p_full_name
          if (current && args.p_user_id === current.id) current.full_name = String(args.p_full_name)
          return { data: null, error: null }
        }
        case 'get_audit_logs':
          return { data: { total: db.audit.length, items: db.audit }, error: null }
        case 'get_settings':
          return {
            data: {
              allow_negative_stock: db.settings.some((s) => s.key === 'allow_negative_stock' && s.value === true),
              receipt_footer: (db.settings.find((s) => s.key === 'receipt_footer')?.value as string) ?? 'Terima kasih atas kunjungan Anda',
              can_manage: perms(args.p_outlet_id).includes('settings.manage'),
              can_manage_negative_stock: !!current?.is_owner,
            },
            error: null,
          }
        case 'set_setting': {
          if (args.p_key === 'allow_negative_stock' && !current?.is_owner)
            return { data: null, error: { code: '42501', message: 'Akses ditolak: hanya pemilik yang dapat mengizinkan stok minus' } }
          db.settings = db.settings.filter((s) => s.key !== args.p_key)
          db.settings.push({ outlet_id: args.p_outlet_id, key: args.p_key, value: args.p_value })
          return { data: null, error: null }
        }
        case 'get_sales_report': {
          const ok = perms(args.p_outlet_id ?? 'o-tkl').includes('reports.view')
          if (!ok) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin reports.view diperlukan' } }
          const profit = perms('o-tkl').includes('profit.view')
          const done = db.transactions.filter((t) => t.status === 'completed')
          const sum = (xs: Row[], k: string) => xs.reduce((n, x) => n + Number(x[k]), 0)
          const omzet = sum(done, 'total')
          const gross = sum(done, 'gross_profit')
          const exp = args.p_include_expenses ? sum(db.expenses.filter((e) => !e.deleted_at), 'amount') : 0
          const methods = new Map<string, { count: number; amount: number }>()
          done.forEach((t) => {
            const m = methods.get(t.payment_method as string) ?? { count: 0, amount: 0 }
            methods.set(t.payment_method as string, { count: m.count + 1, amount: m.amount + Number(t.total) })
          })
          const prods = new Map<string, Row>()
          done.flatMap((t) => t.items as Row[]).forEach((i) => {
            const p = prods.get(i.product_id as string) ?? { product_id: i.product_id, name: i.product_name, unit: i.unit, quantity: 0, omzet: 0, gross_profit: 0 }
            p.quantity = Number(p.quantity) + Number(i.quantity)
            p.omzet = Number(p.omzet) + Number(i.total)
            p.gross_profit = Number(p.gross_profit) + Number(i.gross_profit)
            prods.set(i.product_id as string, p)
          })
          const ranked = [...prods.values()]
          return {
            data: {
              from: args.p_from, to: args.p_to, outlet_ids: ['o-tkl'], can_view_profit: profit,
              transaction_count: done.length, omzet, subtotal_before_discount: sum(done, 'subtotal') + sum(done, 'item_discount_total'),
              discount_total: sum(done, 'item_discount_total') + sum(done, 'discount_amount'),
              average_transaction: done.length ? omzet / done.length : 0, item_count: sum(done, 'item_count'),
              cost_total: profit ? sum(done, 'cost_total') : null, gross_profit: profit ? gross : null,
              expenses_total: profit ? exp : null, net_profit: profit ? gross - exp : null,
              void_count: db.transactions.length - done.length,
              qty_by_unit: ranked.length ? [{ unit: 'ML', quantity: ranked.reduce((n, p) => n + Number(p.quantity), 0) }] : [],
              by_payment_method: [...methods.entries()].map(([method, v]) => ({ method, ...v })).sort((a, b) => b.amount - a.amount),
              top_products: ranked.sort((a, b) => Number(b.quantity) - Number(a.quantity)).map((p) => ({ ...p, gross_profit: profit ? p.gross_profit : null })),
              top_profit_products: profit ? [...ranked].sort((a, b) => Number(b.gross_profit) - Number(a.gross_profit)) : null,
              by_outlet: args.p_outlet_id
                ? [{ outlet_id: 'o-tkl', code: 'TKL', name: 'MUN Parfum Takalar', transaction_count: done.length, omzet, gross_profit: profit ? gross : null }]
                : [
                    { outlet_id: 'o-mks', code: 'MKS', name: 'MUN Parfum Makassar', transaction_count: 0, omzet: 0, gross_profit: profit ? 0 : null },
                    { outlet_id: 'o-tkl', code: 'TKL', name: 'MUN Parfum Takalar', transaction_count: done.length, omzet, gross_profit: profit ? gross : null },
                  ],
            },
            error: null,
          }
        }
        case 'get_expenses': {
          const p = perms(args.p_outlet_id)
          if (!p.includes('expenses.view') && !p.includes('expenses.manage')) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin expenses.view diperlukan' } }
          const list = db.expenses.filter((e) => !e.deleted_at && (!args.p_category || e.category === args.p_category))
          const cats = new Map<string, { count: number; amount: number }>()
          list.forEach((e) => {
            const c = cats.get(e.category as string) ?? { count: 0, amount: 0 }
            cats.set(e.category as string, { count: c.count + 1, amount: c.amount + Number(e.amount) })
          })
          return {
            data: {
              count: list.length,
              total_amount: list.reduce((n, e) => n + Number(e.amount), 0),
              can_manage: p.includes('expenses.manage'),
              by_category: [...cats.entries()].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.amount - a.amount),
              items: list.map((e) => ({ ...e, created_by_name: e.created_by === current?.id ? current?.full_name : 'Lain' })).reverse(),
            },
            error: null,
          }
        }
        case 'get_my_cash_session': {
          const s = db.cashSessions.find((x) => x.opened_by === current?.id && x.status === 'open')
          return { data: s ? { ...sessionJson(s), can_close: perms('o-tkl').includes('closing.perform') } : null, error: null }
        }
        case 'get_cash_sessions':
          return { data: db.cashSessions.map(sessionJson), error: null }
        case 'open_cash_session': {
          if (db.cashSessions.some((x) => x.opened_by === current?.id && x.status === 'open')) return { data: null, error: { code: '23505', message: 'Masih ada sesi kas yang terbuka' } }
          const s = { id: `cs-${db.cashSessions.length + 1}`, outlet_id: args.p_outlet_id, opened_by: current?.id, opened_by_name: current?.full_name, opened_at: '2026-11-21T00:00:00Z', opening_cash: Number(args.p_opening_cash), status: 'open', closed_at: null, counted_cash: null, cash_difference: null, expected_cash_final: null }
          db.cashSessions.push(s)
          return { data: s.id, error: null }
        }
        case 'close_cash_session': {
          if (!perms('o-tkl').includes('closing.perform')) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin closing.perform diperlukan' } }
          const s = db.cashSessions.find((x) => x.id === args.p_session_id)!
          const j = sessionJson(s)
          Object.assign(s, { status: 'closed', closed_at: '2026-11-21T14:00:00Z', counted_cash: Number(args.p_counted_cash), expected_cash_final: j.expected_cash, cash_difference: Number(args.p_counted_cash) - Number(j.expected_cash) })
          return { data: sessionJson(s), error: null }
        }
        case 'find_customer': {
          if (!perms(args.p_outlet_id).some((p) => p === 'pos.sell' || p === 'customers.manage')) return denied('pos.sell')
          const phone = normalizePhone(args.p_phone)
          if (!phone) return { data: null, error: { code: '22023', message: 'Nomor WA tidak valid (contoh: 0812 3456 7890)' } }
          const c = db.customers.find((x) => x.outlet_id === args.p_outlet_id && x.phone === phone && x.is_active)
          return { data: c ? card(c) : null, error: null }
        }
        case 'save_customer': {
          const phone = normalizePhone(args.p_phone)
          if (!phone) return { data: null, error: { code: '22023', message: 'Nomor WA tidak valid (contoh: 0812 3456 7890)' } }
          if (args.p_wa_consent == null) return { data: null, error: { code: '22023', message: 'Tanyakan dulu apakah pelanggan mau dikabari lewat WA' } }
          if (args.p_customer_id) {
            if (!perms(args.p_outlet_id).includes('customers.manage')) return denied('customers.manage')
            const c = db.customers.find((x) => x.id === args.p_customer_id)!
            Object.assign(c, { phone, name: args.p_name, wa_consent: args.p_wa_consent, notes: args.p_notes ?? null })
            return { data: card(c), error: null }
          }
          if (!perms(args.p_outlet_id).some((p) => p === 'pos.sell' || p === 'customers.manage')) return denied('pos.sell')
          const dup = db.customers.find((x) => x.outlet_id === args.p_outlet_id && x.phone === phone && x.is_active)
          if (dup) return { data: null, error: { code: '23505', message: `Nomor ${phone} sudah terdaftar atas nama ${dup.name}` } }
          const c: Row = {
            id: `cu-${db.customers.length + 1}`, outlet_id: args.p_outlet_id, phone, name: args.p_name, wa_consent: args.p_wa_consent,
            notes: args.p_notes ?? null, is_active: true, created_at: '2026-11-21T15:00:00Z', stamp_values: [],
          }
          db.customers.push(c)
          return { data: card(c), error: null }
        }
        case 'set_customer_active': {
          const c = db.customers.find((x) => x.id === args.p_customer_id)!
          if (!perms(c.outlet_id).includes('customers.manage')) return denied('customers.manage')
          c.is_active = args.p_is_active
          return { data: null, error: null }
        }
        case 'list_customers': {
          if (!perms(args.p_outlet_id).includes('customers.manage')) return denied('customers.manage')
          const q = String(args.p_search ?? '').toLowerCase()
          return {
            data: db.customers
              .filter((c) => c.outlet_id === args.p_outlet_id && c.is_active)
              .filter((c) => !q || String(c.name).toLowerCase().includes(q) || String(c.phone).includes(q.replace(/\D/g, '') || '#'))
              .map((c) => ({ ...card(c), visit_days: 1, first_date: null, avg_interval_days: c.avg_interval_days ?? null, total_spent: c.total_spent ?? 0, favorite_product: c.favorite_product ?? null, last_contact_at: null, last_contact_kind: null })),
            error: null,
          }
        }
        case 'get_customer_detail': {
          const c = db.customers.find((x) => x.id === args.p_customer_id)!
          if (!perms(c.outlet_id).includes('customers.manage')) return denied('customers.manage')
          const tx = db.transactions.filter((t) => t.customer_id === c.id && t.status === 'completed').reverse()
          return {
            data: { ...card(c), transactions: tx.map((t) => ({ id: t.id, number: t.number, business_date: t.business_date, total: t.total, loyalty_stamp: t.loyalty_stamp, loyalty_reward: t.loyalty_reward, items: (t.items as Row[]).map((i) => i.product_name).join(', ') })) },
            error: null,
          }
        }
        case 'get_repeat_reminders': {
          if (!perms(args.p_outlet_id).includes('customers.manage')) return denied('customers.manage')
          const today = Date.parse('2026-11-21')
          const rows = db.customers
            .filter((c) => c.outlet_id === args.p_outlet_id && c.is_active && c.last_date)
            .map((c) => {
              const interval = c.avg_interval_days == null ? Number(args.p_default_days ?? 30) : Math.max(Math.round(Number(c.avg_interval_days)), 7)
              const due = Date.parse(String(c.last_date)) + interval * 86400000
              return { c, interval, due, overdue: Math.round((today - due) / 86400000) }
            })
            .filter((r) => r.due <= today)
          return {
            data: {
              today: '2026-11-21',
              hidden_no_consent: rows.filter((r) => !r.c.wa_consent).length,
              items: rows
                .filter((r) => r.c.wa_consent)
                .sort((a, b) => b.overdue - a.overdue)
                .map((r) => ({
                  ...card(r.c), visit_days: 1, last_date: r.c.last_date, interval_days: r.interval, interval_estimated: r.c.avg_interval_days == null,
                  due_date: new Date(r.due).toISOString().slice(0, 10), days_overdue: r.overdue, favorite_product: r.c.favorite_product ?? null,
                  reminded_at: db.contacts.filter((x) => x.customer_id === r.c.id && x.kind === 'reminder').slice(-1)[0]?.created_at ?? null,
                })),
            },
            error: null,
          }
        }
        case 'list_promo_targets': {
          if (!perms(args.p_outlet_id).includes('customers.manage')) return denied('customers.manage')
          const base = db.customers.filter((c) => c.outlet_id === args.p_outlet_id && c.is_active && card(c).purchase_count >= Number(args.p_min_purchases ?? 0))
          return {
            data: {
              today: '2026-11-21',
              hidden_no_consent: base.filter((c) => !c.wa_consent).length,
              items: base
                .filter((c) => c.wa_consent)
                .map((c) => ({ ...card(c), last_date: c.last_date ?? null, favorite_product: c.favorite_product ?? null, days_since: null, promo_sent_at: db.contacts.filter((x) => x.customer_id === c.id && x.kind === 'promo').slice(-1)[0]?.created_at ?? null })),
            },
            error: null,
          }
        }
        case 'log_customer_contact': {
          const c = db.customers.find((x) => x.id === args.p_customer_id)!
          if (!perms(c.outlet_id).includes('customers.manage')) return denied('customers.manage')
          if (!c.wa_consent) return { data: null, error: { code: '22023', message: 'Pelanggan ini tidak setuju dikabari lewat WA' } }
          db.contacts.push({ customer_id: c.id, kind: args.p_kind, message: args.p_message, created_at: '2026-11-21T16:00:00Z' })
          return { data: null, error: null }
        }
        case 'create_sale': {
          const existing = db.transactions.find((t) => t.idempotency_key === args.p_idempotency_key)
          if (existing) return { data: { ...saleResult(existing), replayed: true }, error: null }
          if (!perms(args.p_outlet_id).includes('pos.sell')) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin pos.sell diperlukan' } }
          const items = args.p_items as { product_id: string; quantity: string; discount_amount: string }[]
          const prods = items.map((i) => db.products.find((p) => p.id === i.product_id)!)
          const need = new Map<string, number>()
          items.forEach((i) => need.set(i.product_id, (need.get(i.product_id) ?? 0) + Number(i.quantity)))
          for (const p of prods) {
            if (Number(p.current_stock) < need.get(p.id as string)!) {
              return { data: null, error: { code: 'P0001', hint: 'INSUFFICIENT_STOCK', message: `Stok ${p.name} tidak cukup (tersedia ${p.current_stock}, dibutuhkan ${need.get(p.id as string)})` } }
            }
          }
          const saleLines = items.map((i, k) => ({ price: String(prods[k].sell_price), cost: String(prods[k].cost_price), qty: i.quantity, discount: i.discount_amount }))
          const manual = Number(args.p_discount_amount ?? 0)
          const base = calcSale(saleLines, String(manual))
          const customer = args.p_customer_id ? db.customers.find((c) => c.id === args.p_customer_id) : undefined
          const perfume = base.lines.reduce((n, l, k) => n + (prods[k].unit === 'ML' ? l.total.toNumber() : 0), 0)
          let reward = 0
          let stamp = false
          if (customer && args.p_redeem_reward) {
            const cap = loyalty(customer).reward
            if (cap == null) return { data: null, error: { code: 'P0001', message: 'Stempel pelanggan belum 5' } }
            reward = Math.min(cap, perfume, base.subtotal.toNumber() - manual)
            if (reward <= 0) return { data: null, error: { code: 'P0001', message: 'Hadiah stempel hanya untuk parfum (ml)' } }
          } else if (customer && perfume > 0) stamp = true
          const r = calcSale(saleLines, String(manual + reward))
          const total = r.total.toNumber()
          const cash = args.p_payment_method === 'cash'
          const received = cash ? Number(args.p_amount_received) : total
          if (cash && received < total) return { data: null, error: { code: '22023', message: 'Uang diterima kurang dari total belanja' } }
          prods.forEach((p, k) => (p.current_stock = Number(p.current_stock) - Number(items[k].quantity)))
          const n = db.transactions.length + 1
          const t: Row = {
            id: `t-${n}`, number: `MP-TKL-20261121-${String(n).padStart(4, '0')}`, business_date: '2026-11-21', created_at: '2026-11-21T15:30:00Z',
            status: 'completed', customer_name: args.p_customer_name ?? customer?.name ?? null, note: args.p_note ?? null,
            customer_id: customer?.id ?? null, loyalty_stamp: stamp, loyalty_reward: reward,
            subtotal: r.subtotal.toNumber(), item_discount_total: r.itemDiscountTotal.toNumber(), discount_amount: r.transactionDiscount.toNumber(),
            total, item_count: items.length, payment_method: args.p_payment_method, amount_paid: received, change_amount: received - total,
            cost_total: r.costTotal.toNumber(), gross_profit: r.grossProfit.toNumber(), idempotency_key: args.p_idempotency_key,
            cashier_id: current?.id, cashier_name: current?.full_name, voided_at: null, void_reason: null, voided_by_name: null,
            reference: args.p_payment_reference ?? null,
            cash_session_id: db.cashSessions.find((x) => x.opened_by === current?.id && x.status === 'open')?.id ?? null,
            items: items.map((i, k) => ({
              id: `ti-${n}-${k}`, product_id: i.product_id, product_name: prods[k].name, sku: prods[k].sku, unit: prods[k].unit,
              quantity: Number(i.quantity), unit_price: Number(prods[k].sell_price), subtotal: r.lines[k].subtotal.toNumber(),
              discount_amount: r.lines[k].discount.toNumber(), total: r.lines[k].total.toNumber(), gross_profit: r.lines[k].grossProfit.toNumber(),
            })),
          }
          if (customer && reward > 0) customer.stamp_values = ((customer.stamp_values as number[]) ?? []).slice(5)
          if (customer && stamp) customer.stamp_values = [...((customer.stamp_values as number[]) ?? []), perfume]
          db.transactions.push(t)
          return { data: { ...saleResult(t), replayed: false }, error: null }
        }
        case 'get_transactions': {
          const all = perms(args.p_outlet_id).includes('transactions.view_all')
          const search = String(args.p_search ?? '').toLowerCase()
          const list = db.transactions
            .filter((t) => all || t.cashier_id === current?.id)
            .filter((t) => !args.p_status || t.status === args.p_status)
            .filter((t) => !args.p_method || t.payment_method === args.p_method)
            .filter((t) => !search || String(t.number).toLowerCase().includes(search) || (t.items as Row[]).some((i) => String(i.product_name).toLowerCase().includes(search)))
            .slice()
            .reverse()
          const done = list.filter((t) => t.status === 'completed')
          return {
            data: {
              scope: all ? 'outlet' : 'own',
              total: list.length,
              completed_count: done.length,
              completed_amount: done.reduce((n, t) => n + Number(t.total), 0),
              items: list.map((t) => ({ ...saleResult(t), customer_name: t.customer_name, cashier_name: t.cashier_name, items: (t.items as Row[]).map((i) => i.product_name).join(', ') })),
            },
            error: null,
          }
        }
        case 'get_transaction_detail': {
          const t = db.transactions.find((x) => x.id === args.p_transaction_id)
          if (!t) return { data: null, error: { code: 'P0002', message: 'Transaksi tidak ditemukan' } }
          const p = perms('o-tkl')
          const profit = p.includes('profit.view')
          return {
            data: {
              ...t,
              cost_total: profit ? t.cost_total : null,
              gross_profit: profit ? t.gross_profit : null,
              items: (t.items as Row[]).map((i) => ({ ...i, gross_profit: profit ? i.gross_profit : null })),
              can_void: t.status === 'completed' && p.includes('transactions.void'),
              outlet: { name: 'MUN Parfum Takalar', code: 'TKL', address: 'Jl. Poros Takalar', phone: '0812-0000-0000' },
              receipt_footer: 'Terima kasih atas kunjungan Anda',
              payments: [{ method: t.payment_method, amount: t.total, amount_received: t.amount_paid, change_amount: t.change_amount, reference: t.reference }],
            },
            error: null,
          }
        }
        case 'void_transaction': {
          const t = db.transactions.find((x) => x.id === args.p_transaction_id)!
          if (!perms('o-tkl').includes('transactions.void')) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin transactions.void diperlukan' } }
          for (const i of t.items as Row[]) {
            const p = db.products.find((x) => x.id === i.product_id)!
            p.current_stock = Number(p.current_stock) + Number(i.quantity)
          }
          Object.assign(t, { status: 'void', voided_at: '2026-11-21T16:00:00Z', void_reason: args.p_reason, voided_by_name: current?.full_name })
          return { data: saleResult(t), error: null }
        }
        case 'get_stock_summary': {
          const act = db.products.filter((p) => p.outlet_id === args.p_outlet_id && p.is_active)
          const st = (p: Row) => Number(p.current_stock)
          return {
            data: {
              active_count: act.length,
              low_count: act.filter((p) => st(p) > 0 && st(p) <= Number(p.min_stock)).length,
              empty_count: act.filter((p) => st(p) <= 0).length,
              value_at_sell_price: act.reduce((n, p) => n + Math.max(st(p), 0) * Number(p.sell_price), 0),
              value_at_cost: perms(args.p_outlet_id).includes('cost.view')
                ? act.reduce((n, p) => n + Math.max(st(p), 0) * Number(p.cost_price), 0)
                : null,
            },
            error: null,
          }
        }
        case 'get_stock_movements': {
          const list = db.movements
            .filter((m) => !args.p_product_id || m.product_id === args.p_product_id)
            .filter((m) => !args.p_types || (args.p_types as string[]).includes(m.movement_type as string))
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
          const off = Number(args.p_offset)
          return { data: { total: list.length, summary: [], items: list.slice(off, off + Number(args.p_limit)) }, error: null }
        }
        case 'adjust_stock': {
          const existing = db.movements.find((m) => m.idempotency_key === args.p_idempotency_key)
          if (existing) return { data: { ...existing, replayed: true }, error: null }
          const p = db.products.find((x) => x.id === args.p_product_id)!
          const before = Number(p.current_stock)
          const q = Number(args.p_quantity)
          const delta = args.p_type === 'adjustment' ? q - before : args.p_type === 'stock_in' ? q : -q
          if (before + delta < 0) return { data: null, error: { code: 'P0001', message: `Stok ${p.name} tidak cukup (tersedia ${before}, dibutuhkan ${q})` } }
          p.current_stock = before + delta
          const mv = {
            id: `m-${db.movements.length + 1}`, created_at: '2026-11-21T16:00:00Z', movement_type: args.p_type, quantity: delta,
            stock_before: before, stock_after: before + delta, reason: args.p_reason || null, product_id: p.id, product_name: p.name,
            sku: p.sku, unit: p.unit, user_name: current?.full_name ?? null, transaction_id: null, transaction_number: null,
            idempotency_key: args.p_idempotency_key,
          }
          db.movements.push(mv)
          return { data: { ...mv, replayed: false }, error: null }
        }
        case 'my_access':
          return { data: current?.access ?? [], error: null }
        case 'get_dashboard':
          return { data: db.dashboard, error: db.dashboard ? null : { message: 'Gagal memuat' } }
        case 'create_product': {
          if (!perms(args.p_outlet_id).includes('products.manage')) return { data: null, error: { code: '42501', message: 'Akses ditolak: izin products.manage diperlukan' } }
          const sku = (args.p_sku as string | null) ?? `TKL-0${++skuCounter}`
          if (db.products.some((p) => p.sku === sku)) return { data: null, error: { code: '23505', message: `SKU ${sku} sudah dipakai` } }
          const id = `p-new-${db.products.length + 1}`
          db.products.push({
            id, outlet_id: args.p_outlet_id, category_id: args.p_category_id, sku, name: args.p_name, description: args.p_description,
            image_url: args.p_image_url, unit: args.p_unit, sell_price: Number(args.p_sell_price), cost_price: Number(args.p_cost_price),
            current_stock: Number(args.p_initial_stock), min_stock: Number(args.p_min_stock), is_active: true,
            created_at: '2026-11-21T13:00:00Z', updated_at: '2026-11-21T13:00:00Z',
          })
          return { data: { id, sku }, error: null }
        }
        case 'update_product': {
          const p = db.products.find((x) => x.id === args.p_product_id)!
          Object.assign(p, {
            name: args.p_name, unit: args.p_unit, sell_price: Number(args.p_sell_price), min_stock: Number(args.p_min_stock),
            category_id: args.p_category_id, description: args.p_description, image_url: args.p_image_url,
            sku: args.p_sku ?? p.sku, is_active: args.p_is_active,
            ...(args.p_cost_price !== null ? { cost_price: Number(args.p_cost_price) } : {}),
          })
          return { data: { id: p.id, sku: p.sku }, error: null }
        }
        case 'set_product_active': {
          const p = db.products.find((x) => x.id === args.p_product_id)!
          p.is_active = args.p_is_active
          return { data: null, error: null }
        }
        default:
          throw new Error('rpc tidak didukung: ' + fn)
      }
  }

  const client = {
    auth: {
      getSession: async () => ({ data: { session: sessionOf(current) }, error: null }),
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
        listeners.add(cb)
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
      },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        calls.signIn.push(email)
        const u = Object.values(USERS).find((x) => x.email === email && x.password === password)
        if (!u) return { data: { session: null }, error: { message: 'Invalid login credentials' } }
        current = u
        return { data: { session: sessionOf(u) }, error: null }
      },
      updateUser: async (attrs: Record<string, unknown>) => {
        calls.authUpdates.push(attrs)
        return { data: { user: current }, error: null }
      },
      signOut: async () => {
        calls.signOut++
        current = null
        return { error: null }
      },
    },
    from: (table: string) => {
      const noop = (r: Row) => r
      switch (table) {
        case 'profiles':
          return new Query(
            () =>
              current
                ? [{ id: current.id, full_name: current.full_name, username: current.username ?? null, is_owner: !!current.is_owner, is_active: true }]
                : [],
            null, noop, table, calls.writes,
          )
        case 'products':
          // seperti column privilege: cost_price tidak pernah dikembalikan dari tabel
          return new Query(
            () => db.products.filter((p) => perms(p.outlet_id).length > 0).map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'cost_price'))),
            null, noop, table, calls.writes,
          )
        case 'product_costs':
          return new Query(
            () =>
              db.products
                .filter((p) => perms(p.outlet_id).includes('cost.view'))
                .map((p) => ({ product_id: p.id, outlet_id: p.outlet_id, cost_price: p.cost_price })),
            null, noop, table, calls.writes,
          )
        case 'categories':
          return new Query(
            () => db.categories.filter((c) => perms(c.outlet_id).length > 0),
            null,
            (r) => {
              const row = { id: `c-${db.categories.length + 1}`, sort_order: 0, is_active: true, ...r }
              db.categories.push(row)
              return row
            },
            table,
            calls.writes,
          )
        case 'expenses':
          return new Query(
            () => db.expenses,
            null,
            (r) => {
              const p = perms(r.outlet_id)
              if (!p.includes('expenses.manage')) throw new Error('new row violates row-level security policy')
              const row = { id: `e-${db.expenses.length + 1}`, created_at: '2026-11-21T05:00:00Z', deleted_at: null, ...r }
              db.expenses.push(row)
              return row
            },
            table,
            calls.writes,
          )
        case 'outlets':
          return new Query(
            () => db.outlets,
            null,
            (r) => {
              if (!current?.is_owner) throw new Error('new row violates row-level security policy for table "outlets"')
              if (db.outlets.some((o) => o.code === r.code)) throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
              const row = { id: `o-${String(r.code).toLowerCase()}`, logo_url: null, is_active: true, ...r }
              db.outlets.push(row)
              return row
            },
            table,
            calls.writes,
          )
        case 'app_settings':
          return new Query(() => db.settings, null, noop, table, calls.writes)
        default:
          throw new Error('tabel tidak didukung: ' + table)
      }
    },
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      calls.rpc.push({ fn, args })
      if (db.failRpc[fn]) return { data: null, error: db.failRpc[fn] }
      const result = await runRpc(fn, args)
      if (db.dropResponseOnce[fn]) {
        delete db.dropResponseOnce[fn]
        return { data: null, error: { message: 'TypeError: Failed to fetch' } }
      }
      return result
    },
    functions: {
      /** Menjalankan handler Edge Function `admin-users` yang sebenarnya. */
      invoke: async (name: string, { body }: { body: Record<string, unknown> }) => {
        calls.functions.push({ name, body })
        if (name !== 'admin-users') throw new Error('function tidak dikenal')
        const result = await handleAdminUsers(body, {
          getCaller: async () => (current ? { id: current.id } : null),
          callerRpc: async (fn, args) => (await runRpc(fn, args)) as { data: unknown; error: { message: string; code?: string } | null },
          admin: {
            createUser: async (a) => {
              const username = String(a.user_metadata.username)
              if (db.staff.some((m) => m.username === username)) return { data: null, error: { message: 'A user with this email address has already been registered' } }
              const id = `11111111-2222-4333-8444-${String(db.staff.length).padStart(12, '0')}`
              db.staff.push({ id, full_name: a.user_metadata.full_name, username, is_owner: false, is_active: true, created_at: '2026-11-21T00:00:00Z', assignments: [] })
              return { data: { user: { id } }, error: null }
            },
            deleteUser: async (id) => {
              db.staff = db.staff.filter((m) => m.id !== id)
              return { error: null }
            },
            updateUserById: async (id, attrs) => {
              calls.adminUpdates.push({ id, attrs })
              return { error: null }
            },
          },
          staffDomain: 'staff.munparfum.local',
        })
        if (result.status !== 200) {
          return { data: null, error: { message: 'Edge Function returned a non-2xx status code', context: new Response(JSON.stringify(result.body), { status: result.status }) } }
        }
        return { data: result.body, error: null }
      },
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          db.uploads.push(path)
          return { data: { path }, error: null }
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }),
      }),
    },
  }
  return { client: client as unknown as SupabaseClient, calls, db }
}
