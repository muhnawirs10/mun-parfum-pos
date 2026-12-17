import { cn } from '@/lib/utils'

/** Pilihan izin dikabari lewat WA. Wajib dipilih (ditanyakan ke pelanggan). */
export function ConsentChoice({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  const opt = (v: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === v}
      onClick={() => onChange(v)}
      className={cn(
        'h-11 flex-1 rounded-xl border px-3 text-sm font-semibold transition-colors',
        value === v ? 'border-secondary bg-secondary text-secondary-foreground' : 'bg-card hover:bg-muted',
      )}
    >
      {label}
    </button>
  )
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium" id="consent-label">
        Boleh dikabari promo & pengingat lewat WA?
      </p>
      <div className="flex gap-2" role="radiogroup" aria-labelledby="consent-label">
        {opt(true, 'Ya, boleh')}
        {opt(false, 'Tidak')}
      </div>
    </div>
  )
}
