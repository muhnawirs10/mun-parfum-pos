import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Kartu stempel: lingkaran terisi sesuai jumlah stempel. */
export function StampDots({ stamps, required, className }: { stamps: number; required: number; className?: string }) {
  const filled = Math.min(stamps, required)
  return (
    <div className={cn('flex items-center gap-1.5', className)} aria-label={`Stempel ${stamps} dari ${required}`} role="img">
      {Array.from({ length: required }, (_, i) => (
        <span
          key={i}
          className={cn(
            'flex h-6 w-6 items-center justify-center rounded-full border-2',
            i < filled ? 'border-secondary bg-primary text-secondary' : 'border-border bg-card',
          )}
        >
          {i < filled && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
      ))}
      <span className="ml-1 text-sm font-semibold tabular-nums">
        {stamps}/{required}
      </span>
    </div>
  )
}
