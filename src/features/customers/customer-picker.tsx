import { useState } from 'react'
import { Gift, Search, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/auth-context'
import { toUserMessage } from '@/lib/errors'
import { formatRupiah } from '@/lib/format'
import { formatPhone, normalizePhone } from '@/lib/phone'
import { findCustomer, saveCustomer, type CustomerCard } from './api'
import { ConsentChoice } from './consent-choice'
import { StampDots } from './stamp-dots'

/**
 * Kasir: cari pelanggan per nomor WA, atau daftarkan pelanggan baru
 * (nama + izin dikabari WA wajib ditanyakan).
 */
export function CustomerPickerDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onPick: (c: CustomerCard) => void
}) {
  const { client, activeOutlet } = useAuth()
  const [phone, setPhone] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'found' | 'new'>('idle')
  const [found, setFound] = useState<CustomerCard | null>(null)
  const [name, setName] = useState('')
  const [consent, setConsent] = useState<boolean | null>(null)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  function reset() {
    setPhone('')
    setState('idle')
    setFound(null)
    setName('')
    setConsent(null)
    setError(undefined)
  }

  async function search() {
    const p = normalizePhone(phone)
    if (!p) return setError('Nomor WA tidak valid (contoh: 0812 3456 7890)')
    setError(undefined)
    setState('loading')
    try {
      const c = await findCustomer(client!, activeOutlet!.outlet_id, p)
      setFound(c)
      setState(c ? 'found' : 'new')
    } catch (e) {
      setError(toUserMessage(e))
      setState('idle')
    }
  }

  async function register() {
    if (!name.trim()) return setError('Nama pelanggan wajib diisi')
    if (consent === null) return setError('Tanyakan dulu apakah pelanggan mau dikabari lewat WA')
    setError(undefined)
    setSaving(true)
    try {
      const c = await saveCustomer(client!, activeOutlet!.outlet_id, { phone: normalizePhone(phone)!, name: name.trim(), waConsent: consent })
      pick(c)
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setSaving(false)
    }
  }

  function pick(c: CustomerCard) {
    onPick(c)
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent title="Pelanggan" description="Cari dengan nomor WA untuk kartu stempel digital" className="max-w-md">
        <div className="space-y-4 p-5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void search()
            }}
          >
            <Input
              aria-label="Nomor WA pelanggan"
              inputMode="tel"
              placeholder="0812 3456 7890"
              value={phone}
              autoFocus
              onChange={(e) => {
                setPhone(e.target.value)
                if (state !== 'idle') setState('idle')
              }}
            />
            <Button type="submit" variant="dark" disabled={state === 'loading'}>
              <Search /> Cari
            </Button>
          </form>

          {state === 'found' && found && (
            <div className="space-y-3 rounded-2xl border p-4" data-testid="customer-found">
              <div>
                <p className="text-lg font-bold">{found.name}</p>
                <p className="text-sm text-muted-foreground">{formatPhone(found.phone)} · {found.purchase_count}x belanja</p>
              </div>
              <StampDots stamps={found.stamps} required={found.stamps_required} />
              {found.reward != null && (
                <p className="flex items-center gap-2 rounded-xl bg-success/10 p-2 text-sm font-semibold text-success">
                  <Gift className="h-4 w-4" /> Stempel penuh: parfum gratis senilai {formatRupiah(found.reward)}
                </p>
              )}
              <Button className="w-full" onClick={() => pick(found)}>
                Pilih pelanggan
              </Button>
            </div>
          )}

          {state === 'new' && (
            <div className="space-y-3 rounded-2xl border p-4" data-testid="customer-new">
              <p className="flex items-center gap-2 font-semibold">
                <UserPlus className="h-4 w-4" /> Nomor belum terdaftar. Daftarkan?
              </p>
              <Field id="new-customer-name" label="Nama pelanggan">
                <Input id="new-customer-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </Field>
              <ConsentChoice value={consent} onChange={setConsent} />
              <Button className="w-full" onClick={() => void register()} disabled={saving}>
                Daftarkan & pilih
              </Button>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
