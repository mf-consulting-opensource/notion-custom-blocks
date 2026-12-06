import { useId, useRef, useState, type ReactNode } from "react"
import { formatHundredths, formatMoney, fromHundredths, toHundredths } from "../../../src/shared/money.ts"

export function Field({ label, children, wide }: { label: string; children: (id: string) => ReactNode; wide?: boolean }) {
  const id = useId()
  return <div className={wide ? "field wide" : "field"}><label htmlFor={id}>{label}</label>{children(id)}</div>
}

export function TextField({ label, value, onChange, area, wide, type = "text" }: { label: string; value: string; onChange(v: string): void; area?: number; wide?: boolean; type?: "text" | "date" }) {
  return (
    <Field label={label} wide={wide}>
      {(id) => area
        ? <textarea id={id} rows={area} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

type NumberProps = { id?: string; label?: string; value: number | null; onChange(v: number): void; min?: number; max: number; whole?: boolean; money?: string }

/** Keeps what you type until you leave the field; only valid numbers reach the draft. */
export function NumberInput({ id, label, value, onChange, min = 0, max, whole, money }: NumberProps) {
  const [typing, setTyping] = useState<string | null>(null)
  const cents = toHundredths(value) ?? 0
  const shown = money ? formatMoney(cents, "").trim().replace(/^-\s*/, "-") : formatHundredths(cents)
  const parse = (text: string): number | null => {
    const n = toHundredths(text)
    if (n === null || n < min * 100 || n > max * 100 || (whole && n % 100 !== 0)) return null
    return fromHundredths(n)
  }
  const bad = typing !== null && parse(typing) === null
  return (
    <input
      id={id} aria-label={label} className="number" inputMode="decimal" autoComplete="off"
      value={typing ?? shown}
      aria-invalid={bad || undefined}
      title={bad ? `Enter a ${whole ? "whole " : ""}number from ${min} to ${max.toLocaleString("en-GB")}` : undefined}
      onFocus={(e) => { setTyping(shown.replace(/,/g, "")); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
      onChange={(e) => { setTyping(e.target.value); const n = parse(e.target.value); if (n !== null) onChange(n) }}
      onBlur={() => setTyping(null)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
    />
  )
}

export function Stepper(props: NumberProps & { label: string }) {
  const { value, onChange, min = 0, max, label } = props
  const now = useRef(0)
  now.current = toHundredths(value) ?? 0
  const step = (by: number) => {
    const next = Math.min(max * 100, Math.max(min * 100, now.current + by * 100))
    now.current = next
    onChange(fromHundredths(next))
  }
  return (
    <div className="stepper">
      <button type="button" aria-label={`${label}: one less`} onClick={() => step(-1)} disabled={now.current <= min * 100}><svg viewBox="0 0 16 16" aria-hidden><path d="M3 8h10" /></svg></button>
      <NumberInput {...props} />
      <button type="button" aria-label={`${label}: one more`} onClick={() => step(1)}><svg viewBox="0 0 16 16" aria-hidden><path d="M3 8h10M8 3v10" /></svg></button>
    </div>
  )
}
