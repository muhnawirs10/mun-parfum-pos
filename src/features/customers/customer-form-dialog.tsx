import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'
import { formatPhone, normalizePhone } from '@/lib/phone'
import { useSaveCustomer, type CustomerCard } from './api'
import { ConsentChoice } from './consent-choice'

/** Tambah / ubah data pelanggan. */
export function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  customer: CustomerCard | null
}) {
  const save = useSaveCustomer()
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [consent, setConsent] = useState<boolean | null>(null)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open) return
    setPhone(customer ? formatPhone(customer.phone) : '')
    setName(customer?.name ?? '')
    setNotes(customer?.notes ?? '')
    setConsent(customer ? customer.wa_consent : null)
    setError(undefined)
  }, [open, customer])

  async function submit() {
    const p = normalizePhone(phone)
    if (!p) return setError('Nomor WA tidak valid (contoh: 0812 3456 7890)')
    if (!name.trim()) return setError('Nama pelanggan wajib diisi')
    if (consent === null) return setError('Tanyakan dulu apakah pelanggan mau dikabari lewat WA')
    setError(undefined)
    try {
      await save.mutateAsync({ phone: p, name: name.trim(), waConsent: consent, notes: notes.trim() || null, customerId: customer?.id ?? null })
      toast.success(customer ? 'Data pelanggan disimpan' : 'Pelanggan ditambahkan')
      onOpenChange(false)
    } catch (e) {
      setError(toUserMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={customer ? 'Ubah pelanggan' : 'Tambah pelanggan'} className="max-w-md">
        <form
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Field id="customer-phone" label="Nomor WA">
            <Input id="customer-phone" inputMode="tel" placeholder="0812 3456 7890" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field id="customer-name" label="Nama">
            <Input id="customer-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </Field>
          <ConsentChoice value={consent} onChange={setConsent} />
          <Field id="customer-notes" label="Catatan (opsional)" hint="Misalnya aroma kesukaan atau ukuran botol biasa">
            <Textarea id="customer-notes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={save.isPending}>
            Simpan
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
