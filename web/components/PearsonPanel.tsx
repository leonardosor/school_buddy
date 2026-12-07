'use client';

import { rStrength } from '@/lib/theme';

interface PearsonPanelProps {
  pearsonR: number | null | undefined;
  label?: string;
  schoolCount?: number;
  noSelection?: boolean;
  loading?: boolean;
  /** What n counts (default: schools). */
  unit?: string;
  /** Compact variant for the small-multiple panels. */
  compact?: boolean;
}

/**
 * Correlation readout: the r value, a plain-language strength, and a −1…+1
 * track with a marker so the number has a visual anchor.
 */
export default function PearsonPanel({
  pearsonR,
  label,
  schoolCount,
  noSelection,
  loading,
  compact,
  unit = 'schools',
}: PearsonPanelProps) {
  if (loading) {
    return <div className={compact ? 'h-28 skeleton' : 'h-40 skeleton'} />;
  }

  const hasR = pearsonR != null;
  const pos = hasR ? ((pearsonR! + 1) / 2) * 100 : 50;

  return (
    <div className={`card ${compact ? 'p-4' : 'p-5'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
          Correlation · r
        </span>
        {label && !noSelection && (
          <span className="text-xs text-[var(--muted)] truncate">{label}</span>
        )}
      </div>

      {noSelection ? (
        <p className={`${compact ? 'mt-2 text-sm' : 'mt-3'} text-[var(--muted)] leading-snug`}>
          Pick a state on the map to compute r across its schools.
        </p>
      ) : (
        <>
          <div className="mt-1 flex items-baseline gap-3">
            <span
              className={`font-display tabular font-semibold tracking-tight ${
                compact ? 'text-3xl' : 'text-5xl'
              }`}
            >
              {hasR ? pearsonR!.toFixed(2) : '—'}
            </span>
            <span className="text-sm font-medium text-[var(--text)]">{rStrength(pearsonR)}</span>
          </div>

          {/* −1 … 0 … +1 track */}
          <div className="mt-3" aria-hidden>
            <div className="relative h-1.5 rounded-full bg-[var(--surface-2)]">
              <div className="absolute left-1/2 top-[-3px] h-3 w-px bg-[var(--border-strong)]" />
              {hasR && (
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface)] transition-[left] duration-700"
                  style={{ left: `${pos}%` }}
                />
              )}
            </div>
            <div className="mt-1 flex justify-between text-[0.65rem] text-[var(--muted)] tabular">
              <span>−1</span>
              <span>0</span>
              <span>+1</span>
            </div>
          </div>

          <div className="mt-2 text-xs text-[var(--muted)]">
            {schoolCount != null && <>n = {schoolCount.toLocaleString()} {unit}</>}
            {!hasR && <> · needs at least 3 {unit}</>}
          </div>
        </>
      )}
    </div>
  );
}
