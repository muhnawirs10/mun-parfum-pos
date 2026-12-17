import { useMemo, useState } from 'react'
import { BellRing, MessageCircle, Megaphone, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useProducts } from '@/features/products/queries'
import { toUserMessage } from '@/lib/errors'
import { formatDateWita } from '@/lib/format'
import { formatPhone, waLink } from '@/lib/phone'
import { useLogContact, usePromoTargets, useRepeatReminders, type CustomerCard, type PromoFilter } from './api'
import { DEFAULT_PROMO, DEFAULT_REMINDER, fillTemplate, loadTemplate, saveTemplate } from './messages'

function TemplateEditor({ kind, text, setText }: { kind: 'reminder' | 'promo'; text: string; setText: (t: string) => void }) {
  const [open, setOpen] = useState(false)
  const def = kind === 'reminder' ? DEFAULT_REMINDER : DEFAULT_PROMO
  return (
    <Card className="mb-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">Pesan WA</span>
          <span className="text-muted-foreground"> · {'{nama}'}, {'{aroma}'}, {'{stempel}'} diisi otomatis</span>
        </p>
        <Button size="sm" variant="outline" onClick={() => setOpen((o) => !o)}>
          {open ? 'Tutup' : 'Ubah pesan'}
        </Button>
      </div>
      {open ? (
        <div className="mt-3 space-y-2">
          <Textarea
            aria-label={kind === 'reminder' ? 'Pesan pengingat' : 'Pesan promo'}
            rows={5}
            value={text}
            maxLength={1500}
            onChange={(e) => {
              setText(e.target.value)
              saveTemplate(kind, e.target.value)
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(def)
              saveTemplate(kind, def)
            }}
          >
            <RotateCcw /> Kembalikan pesan bawaan
          </Button>
        </div>
      ) : (
        <p className="mt-2 line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{text}</p>
      )}
    </Card>
  )
}

/** Tombol buka chat WA dengan pesan siap kirim; pengiriman tetap manual. */
function WaButton({ c, kind, template, favorite }: { c: CustomerCard; kind: 'reminder' | 'promo'; template: string; favorite: string | null }) {
  const log = useLogContact()
  const message = fillTemplate(template, { name: c.name, favorite, stamps: c.stamps, stampsRequired: c.stamps_required })
  return (
    <Button asChild size="sm" variant="dark">
      <a
        href={waLink(c.phone, message)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Kirim WA ke ${c.name}`}
        onClick={() =>
          log.mutate({ customerId: c.id, kind, message }, { onError: (e) => toast.error(`Chat terbuka, tetapi gagal dicatat: ${toUserMessage(e)}`) })
        }
      >
        <MessageCircle /> Kirim WA
      </a>
    </Button>
  )
}

function HiddenNote({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <p className="mb-3 text-sm text-muted-foreground">
      {count} pelanggan lain cocok, tetapi tidak setuju dikabari lewat WA, jadi tidak ditampilkan.
    </p>
  )
}

const ago = (iso: string) => formatDateWita(iso, 'd MMM')

export function RemindersPanel() {
  const [days, setDays] = useState(30)
  const [template, setTemplate] = useState(() => loadTemplate('reminder'))
  const q = useRepeatReminders(days)
  return (
    <div>
      <Card className="mb-3 p-4 text-sm">
        <p>
          Pelanggan yang sudah lewat dari jarak beli biasanya. Jarak dihitung dari rata-rata hari antar-belanja (minimal 7 hari). Pelanggan yang baru 1 kali
          belanja memakai jarak bawaan:
        </p>
        <div className="mt-2 max-w-48">
          <NativeSelect aria-label="Jarak bawaan" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[14, 21, 30, 45, 60].map((d) => (
              <option key={d} value={d}>
                {d} hari
              </option>
            ))}
          </NativeSelect>
        </div>
      </Card>
      <TemplateEditor kind="reminder" text={template} setText={setTemplate} />
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : q.isError ? (
        <Card className="p-4 text-destructive">{toUserMessage(q.error)}</Card>
      ) : (
        <>
          <HiddenNote count={q.data.hidden_no_consent} />
          {q.data.items.length === 0 ? (
            <Card>
              <EmptyState icon={BellRing} title="Belum ada yang perlu diingatkan" description="Pelanggan yang lewat jadwal beli akan muncul di sini." />
            </Card>
          ) : (
            <ul className="space-y-2" aria-label="Daftar pengingat">
              {q.data.items.map((r) => (
                <li key={r.id}>
                  <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{r.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatPhone(r.phone)} · terakhir {formatDateWita(r.last_date, 'd MMM')} ·{' '}
                        {r.interval_estimated ? `baru 1x, pakai ${r.interval_days} hari` : `biasanya tiap ${r.interval_days} hari`}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge variant={r.days_overdue > 0 ? 'danger' : 'default'}>{r.days_overdue > 0 ? `Lewat ${r.days_overdue} hari` : 'Jatuh tempo hari ini'}</Badge>
                        {r.favorite_product && <Badge variant="outline">{r.favorite_product}</Badge>}
                        <Badge variant="muted">
                          Stempel {r.stamps}/{r.stamps_required}
                        </Badge>
                        {r.reminded_at && <Badge variant="success">Sudah dichat {ago(r.reminded_at)}</Badge>}
                      </div>
                    </div>
                    <WaButton c={r} kind="reminder" template={template} favorite={r.favorite_product} />
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

const num = (v: string): number | null => {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function PromoPanel() {
  const products = useProducts()
  const [productId, setProductId] = useState('')
  const [minDays, setMinDays] = useState('')
  const [maxDays, setMaxDays] = useState('')
  const [minPurchases, setMinPurchases] = useState('')
  const [template, setTemplate] = useState(() => loadTemplate('promo'))
  const filter: PromoFilter = useMemo(
    () => ({ productId: productId || null, minDaysSince: num(minDays), maxDaysSince: num(maxDays), minPurchases: num(minPurchases) ?? 0 }),
    [productId, minDays, maxDays, minPurchases],
  )
  const q = usePromoTargets(filter)
  const scents = (products.data ?? []).filter((p) => p.unit === 'ML').sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div>
      <Card className="mb-3 grid gap-3 p-4 sm:grid-cols-2">
        <Field id="promo-product" label="Pernah beli aroma">
          <NativeSelect id="promo-product" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Semua aroma</option>
            {scents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="promo-min-purchases" label="Minimal belanja (kali)">
          <Input id="promo-min-purchases" inputMode="numeric" placeholder="0" value={minPurchases} onChange={(e) => setMinPurchases(e.target.value)} />
        </Field>
        <Field id="promo-min-days" label="Tidak belanja sejak ≥ (hari)" hint="Untuk mengajak pelanggan lama kembali">
          <Input id="promo-min-days" inputMode="numeric" placeholder="Bebas" value={minDays} onChange={(e) => setMinDays(e.target.value)} />
        </Field>
        <Field id="promo-max-days" label="Belanja dalam (hari) terakhir" hint="Untuk pelanggan yang masih aktif">
          <Input id="promo-max-days" inputMode="numeric" placeholder="Bebas" value={maxDays} onChange={(e) => setMaxDays(e.target.value)} />
        </Field>
      </Card>
      <TemplateEditor kind="promo" text={template} setText={setTemplate} />
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : q.isError ? (
        <Card className="p-4 text-destructive">{toUserMessage(q.error)}</Card>
      ) : (
        <>
          <p className="mb-2 text-sm font-semibold">{q.data.items.length} pelanggan bisa dikabari</p>
          <HiddenNote count={q.data.hidden_no_consent} />
          {q.data.items.length === 0 ? (
            <Card>
              <EmptyState icon={Megaphone} title="Tidak ada pelanggan yang cocok" description="Ubah saringan atau tambah pelanggan dari kasir." />
            </Card>
          ) : (
            <ul className="space-y-2" aria-label="Daftar promo">
              {q.data.items.map((r) => (
                <li key={r.id}>
                  <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="font-semibold">{r.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatPhone(r.phone)} · {r.purchase_count}x belanja
                        {r.days_since != null && ` · terakhir ${r.days_since} hari lalu`}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {r.favorite_product && <Badge variant="outline">{r.favorite_product}</Badge>}
                        {r.promo_sent_at && <Badge variant="success">Promo terakhir {ago(r.promo_sent_at)}</Badge>}
                      </div>
                    </div>
                    <WaButton c={r} kind="promo" template={template} favorite={r.favorite_product} />
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
