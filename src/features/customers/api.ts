import type { SupabaseClient } from '@supabase/supabase-js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/auth-context'

/** Kartu pelanggan (private.customer_card). */
export interface CustomerCard {
  id: string
  outlet_id: string
  phone: string
  name: string
  wa_consent: boolean
  notes: string | null
  is_active: boolean
  created_at: string
  stamps: number
  stamps_required: number
  /** nilai hadiah (rata-rata parfum 5 pembelian) bila stempel sudah penuh */
  reward: number | null
  purchase_count: number
  last_purchase_date: string | null
}

export interface CustomerRow extends CustomerCard {
  visit_days: number
  first_date: string | null
  avg_interval_days: number | null
  total_spent: number
  favorite_product: string | null
  last_contact_at: string | null
  last_contact_kind: 'reminder' | 'promo' | null
}

export interface CustomerDetail extends CustomerCard {
  transactions: { id: string; number: string; business_date: string; total: number; loyalty_stamp: boolean; loyalty_reward: number | null; items: string | null }[]
}

export interface ReminderItem extends CustomerCard {
  visit_days: number
  last_date: string
  interval_days: number
  interval_estimated: boolean
  due_date: string
  days_overdue: number
  favorite_product: string | null
  reminded_at: string | null
}

export interface PromoItem extends CustomerCard {
  last_date: string | null
  favorite_product: string | null
  days_since: number | null
  promo_sent_at: string | null
}

export interface ContactList<T> {
  today: string
  hidden_no_consent: number
  items: T[]
}

export interface PromoFilter {
  productId: string | null
  minDaysSince: number | null
  maxDaysSince: number | null
  minPurchases: number
}

export interface CustomerInput {
  phone: string
  name: string
  waConsent: boolean
  notes?: string | null
  customerId?: string | null
}

function unwrap<T>({ data, error }: { data: unknown; error: unknown }): T {
  if (error) throw error
  return data as T
}

export async function findCustomer(client: SupabaseClient, outletId: string, phone: string) {
  return unwrap<CustomerCard | null>(await client.rpc('find_customer', { p_outlet_id: outletId, p_phone: phone }))
}

export async function saveCustomer(client: SupabaseClient, outletId: string, c: CustomerInput) {
  return unwrap<CustomerCard>(
    await client.rpc('save_customer', {
      p_outlet_id: outletId,
      p_phone: c.phone,
      p_name: c.name,
      p_wa_consent: c.waConsent,
      p_notes: c.notes ?? null,
      p_customer_id: c.customerId ?? null,
    }),
  )
}

function useCtx() {
  const { client, activeOutlet, session } = useAuth()
  if (!client || !activeOutlet || !session) throw new Error('Sesi belum siap')
  return { client, outletId: activeOutlet.outlet_id }
}

export function useCustomers(search: string) {
  const { client, outletId } = useCtx()
  return useQuery({
    queryKey: ['customers', outletId, search],
    queryFn: async () => unwrap<CustomerRow[]>(await client.rpc('list_customers', { p_outlet_id: outletId, p_search: search || null })),
  })
}

export function useCustomerDetail(id: string | null) {
  const { client } = useCtx()
  return useQuery({
    queryKey: ['customer', id],
    queryFn: async () => unwrap<CustomerDetail>(await client.rpc('get_customer_detail', { p_customer_id: id })),
    enabled: !!id,
  })
}

export function useRepeatReminders(defaultDays: number) {
  const { client, outletId } = useCtx()
  return useQuery({
    queryKey: ['customer-reminders', outletId, defaultDays],
    queryFn: async () =>
      unwrap<ContactList<ReminderItem>>(await client.rpc('get_repeat_reminders', { p_outlet_id: outletId, p_default_days: defaultDays })),
  })
}

export function usePromoTargets(f: PromoFilter) {
  const { client, outletId } = useCtx()
  return useQuery({
    queryKey: ['customer-promo', outletId, f],
    queryFn: async () =>
      unwrap<ContactList<PromoItem>>(
        await client.rpc('list_promo_targets', {
          p_outlet_id: outletId,
          p_product_id: f.productId,
          p_min_days_since: f.minDaysSince,
          p_max_days_since: f.maxDaysSince,
          p_min_purchases: f.minPurchases,
        }),
      ),
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => ['customers', 'customer', 'customer-reminders', 'customer-promo'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
}

export function useSaveCustomer() {
  const { client, outletId } = useCtx()
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: (c: CustomerInput) => saveCustomer(client, outletId, c), onSuccess: invalidate })
}

export function useSetCustomerActive() {
  const { client } = useCtx()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) =>
      unwrap<null>(await client.rpc('set_customer_active', { p_customer_id: id, p_is_active: active })),
    onSuccess: invalidate,
  })
}

/** Catat bahwa chat WA (pengingat/promo) dibuka untuk pelanggan ini. */
export function useLogContact() {
  const { client } = useCtx()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (c: { customerId: string; kind: 'reminder' | 'promo'; message: string }) =>
      unwrap<null>(await client.rpc('log_customer_contact', { p_customer_id: c.customerId, p_kind: c.kind, p_message: c.message })),
    onSuccess: invalidate,
  })
}
