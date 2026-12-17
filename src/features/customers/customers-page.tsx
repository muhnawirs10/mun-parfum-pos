import { useState } from 'react'
import { BellRing, Contact, Gift, Megaphone, Plus, Search, Users } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toUserMessage } from '@/lib/errors'
import { formatDateWita, formatRupiah } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { useCustomers, type CustomerCard } from './api'
import { PromoPanel, RemindersPanel } from './contact-panels'
import { CustomerDetailDialog } from './customer-detail-dialog'
import { CustomerFormDialog } from './customer-form-dialog'
import { StampDots } from './stamp-dots'

export function CustomersPage() {
  const [tab, setTab] = useState('list')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<{ open: boolean; customer: CustomerCard | null }>({ open: false, customer: null })
  const [detailId, setDetailId] = useState<string | null>(null)
  const list = useCustomers(search.trim())

  return (
    <>
      <PageHeader
        icon={Contact}
        title="Pelanggan"
        description="Kartu stempel beli 5 gratis 1, pengingat beli ulang, dan promo WA"
        actions={
          <Button onClick={() => setForm({ open: true, customer: null })}>
            <Plus /> Tambah pelanggan
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="list">
            <Users /> Pelanggan
          </TabsTrigger>
          <TabsTrigger value="reminders">
            <BellRing /> Pengingat
          </TabsTrigger>
          <TabsTrigger value="promo">
            <Megaphone /> Promo
          </TabsTrigger>
        </TabsList>

        <TabsContent value="list">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau nomor WA…" aria-label="Cari pelanggan" className="pl-11" />
          </div>
          {list.isPending ? (
            <Skeleton className="h-48" />
          ) : list.isError ? (
            <Card className="p-4 text-destructive">{toUserMessage(list.error)}</Card>
          ) : list.data.length === 0 ? (
            <Card>
              <EmptyState
                icon={Users}
                title={search ? 'Pelanggan tidak ditemukan' : 'Belum ada pelanggan'}
                description="Kasir bisa mendaftarkan pelanggan dari keranjang dengan nomor WA."
              />
            </Card>
          ) : (
            <>
              <p className="mb-2 text-sm text-muted-foreground">{list.data.length} pelanggan</p>
              <ul className="grid gap-2 md:grid-cols-2" aria-label="Daftar pelanggan">
                {list.data.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="w-full text-left" onClick={() => setDetailId(c.id)} aria-label={`Buka ${c.name}`}>
                      <Card className="space-y-2 p-4 transition hover:border-primary">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{c.name}</p>
                            <p className="text-sm text-muted-foreground">{formatPhone(c.phone)}</p>
                          </div>
                          {c.wa_consent ? <Badge variant="success">WA ok</Badge> : <Badge variant="muted">Tanpa WA</Badge>}
                        </div>
                        <StampDots stamps={c.stamps} required={c.stamps_required} />
                        <p className="text-sm text-muted-foreground">
                          {c.purchase_count}x belanja · {formatRupiah(c.total_spent)}
                          {c.last_purchase_date && ` · terakhir ${formatDateWita(c.last_purchase_date, 'd MMM')}`}
                          {c.avg_interval_days != null && ` · tiap ±${Math.round(Number(c.avg_interval_days))} hari`}
                        </p>
                        {c.reward != null && (
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-success">
                            <Gift className="h-4 w-4" /> Gratis parfum {formatRupiah(c.reward)} siap dipakai
                          </p>
                        )}
                      </Card>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </TabsContent>
        <TabsContent value="reminders">
          <RemindersPanel />
        </TabsContent>
        <TabsContent value="promo">
          <PromoPanel />
        </TabsContent>
      </Tabs>

      <CustomerDetailDialog
        customerId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(c) => {
          setDetailId(null)
          setForm({ open: true, customer: c })
        }}
      />
      <CustomerFormDialog open={form.open} onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))} customer={form.customer} />
    </>
  )
}
