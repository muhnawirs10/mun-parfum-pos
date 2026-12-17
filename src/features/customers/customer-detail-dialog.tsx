import { Gift, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { toUserMessage } from '@/lib/errors'
import { formatDateWita, formatRupiah } from '@/lib/format'
import { formatPhone } from '@/lib/phone'
import { useCustomerDetail, useSetCustomerActive, type CustomerCard } from './api'
import { StampDots } from './stamp-dots'

export function CustomerDetailDialog({
  customerId,
  onClose,
  onEdit,
}: {
  customerId: string | null
  onClose: () => void
  onEdit: (c: CustomerCard) => void
}) {
  const detail = useCustomerDetail(customerId)
  const setActive = useSetCustomerActive()
  const d = detail.data

  async function deactivate() {
    if (!d) return
    try {
      await setActive.mutateAsync({ id: d.id, active: false })
      toast.success(`${d.name} dihapus dari daftar (riwayat transaksi tetap ada)`)
      onClose()
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  return (
    <Dialog open={!!customerId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={d?.name ?? 'Pelanggan'} description={d ? formatPhone(d.phone) : undefined} className="max-w-lg">
        <div className="space-y-4 p-5">
          {detail.isPending ? (
            <Skeleton className="h-40" />
          ) : detail.isError ? (
            <p className="text-destructive">{toUserMessage(detail.error)}</p>
          ) : (
            d && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {d.wa_consent ? <Badge variant="success">Setuju dikabari WA</Badge> : <Badge variant="muted">Tidak mau dikabari WA</Badge>}
                  <Badge variant="outline">{d.purchase_count}x belanja</Badge>
                </div>
                <StampDots stamps={d.stamps} required={d.stamps_required} />
                {d.reward != null && (
                  <p className="flex items-center gap-2 rounded-xl bg-success/10 p-2 text-sm font-semibold text-success">
                    <Gift className="h-4 w-4" /> Pembelian berikutnya parfum gratis senilai {formatRupiah(d.reward)}
                  </p>
                )}
                {d.notes && <p className="rounded-xl bg-muted p-3 text-sm">{d.notes}</p>}
                <div>
                  <h3 className="mb-2 font-semibold">Riwayat belanja</h3>
                  {d.transactions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Belum ada transaksi.</p>
                  ) : (
                    <ul className="divide-y rounded-xl border text-sm">
                      {d.transactions.map((t) => (
                        <li key={t.id} className="flex items-start justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <p className="font-medium">{formatDateWita(t.business_date, 'd MMM yyyy')}</p>
                            <p className="text-muted-foreground">{t.items}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-semibold tabular-nums">{formatRupiah(t.total)}</p>
                            {Number(t.loyalty_reward ?? 0) > 0 ? (
                              <Badge variant="success">Hadiah −{formatRupiah(t.loyalty_reward)}</Badge>
                            ) : t.loyalty_stamp ? (
                              <Badge variant="outline">+1 stempel</Badge>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => onEdit(d)}>
                    <Pencil /> Ubah data
                  </Button>
                  <Button variant="destructive-ghost" onClick={() => void deactivate()} disabled={setActive.isPending}>
                    <Trash2 /> Hapus
                  </Button>
                </div>
              </>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
