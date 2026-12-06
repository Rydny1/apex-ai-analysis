import { CountUp } from '@/components/CountUp';

export interface Metric {
  label: string;
  /** null = nothing settled yet, shown as a dash */
  value: number | null;
  decimals: number;
  suffix: string;
  signed?: boolean;
  note?: string;
}

// Four numbers inside the fold. 2x2 on a phone, 4x1 above.
export function MetricStrip({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="border-y border-hair bg-elevated">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-y divide-hair px-6 sm:grid-cols-4 sm:divide-y-0 sm:px-8">
        {metrics.map((m) => (
          <div key={m.label} className="px-2 py-7 text-center sm:px-6">
            <div className="text-[11px] uppercase tracking-wide text-ink-muted">{m.label}</div>
            <div className="tabular mt-2 font-mono text-[28px] font-normal text-accent">
              {m.value === null ? '-' : <CountUp value={m.value} decimals={m.decimals} prefix={m.signed && m.value >= 0 ? '+' : ''} suffix={m.suffix} />}
            </div>
            {m.note ? <div className="mt-1 text-[11px] text-ink-muted">{m.note}</div> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
