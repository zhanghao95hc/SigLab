import { useEffect, useState } from 'react';
// Keep incomplete keyboard input (e.g. "2.") locally while applying only valid numbers.
export function NumericParameter({ label, value, min, max, step = 'any', disabled, onValue, integer=false }: { label: string; value: number; min: number; max: number; step?: number | 'any'; disabled?: boolean; integer?:boolean; onValue: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value)), [error, setError] = useState(false);
  useEffect(() => { setDraft(String(value)); setError(false); }, [value]);
  function valid(s: string) { const n = Number(s); return s.trim() !== '' && Number.isFinite(n) && n >= min && n <= max && (!integer||Number.isInteger(n)); }
  return <><input aria-label={label} aria-invalid={error || undefined} type="number" min={min} max={max} step={step} disabled={disabled} value={draft} onChange={e => { const s = e.target.value; setDraft(s); setError(false); if (valid(s)) onValue(Number(s)); }} onBlur={() => { if (!valid(draft)) { setDraft(String(value)); setError(true); } }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}/>{error && <small role="alert">范围 {min}–{max}；已保留上次有效值。</small>}</>;
}
