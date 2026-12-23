import { cn } from '@/utils/cn';

export interface ChartPoint {
  label: string;
  value: number;
}

interface TrendBarChartProps {
  title: string;
  description?: string;
  data: ChartPoint[];
  formatValue?: (value: number) => string;
  tone?: 'violet' | 'emerald' | 'navy';
  emptyText?: string;
}

const BAR_TONES: Record<string, string> = {
  violet: 'bg-gradient-to-t from-violet-600 to-violet-400',
  emerald: 'bg-gradient-to-t from-emerald-600 to-emerald-400',
  navy: 'bg-gradient-to-t from-navy-900 to-navy-600',
};

/** Responsive CSS bar chart for daily trends. Real data comes from the API. */
export function TrendBarChart({
  title,
  description,
  data,
  formatValue = (value) => String(value),
  tone = 'violet',
  emptyText = 'No data yet.',
}: TrendBarChartProps) {
  const max = data.reduce((highest, point) => Math.max(highest, point.value), 0);
  const total = data.reduce((sum, point) => sum + point.value, 0);
  const latest = data.at(-1)?.value ?? 0;
  const hasData = data.some((point) => point.value > 0);

  return (
    <figure className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
      <figcaption>
        <h3 className="text-base font-bold text-navy-950">{title}</h3>
        {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
      </figcaption>

      {data.length === 0 ? (
        <p className="mt-8 text-center text-sm text-slate-500">{emptyText}</p>
      ) : (
        <>
          <div
            className="mt-5 flex h-36 items-end gap-1"
            role="img"
            aria-label={`${title}: total ${formatValue(total)}, latest ${formatValue(latest)}`}
          >
            {data.map((point, index) => {
              const height = hasData ? Math.max(point.value > 0 ? 4 : 0, (point.value / (max || 1)) * 100) : 0;
              return (
                <div
                  key={`${point.label}-${index}`}
                  className="flex h-full flex-1 items-end"
                  title={`${point.label}: ${formatValue(point.value)}`}
                >
                  <div
                    className={cn(
                      'w-full rounded-t-md transition-all duration-300',
                      point.value > 0 ? BAR_TONES[tone] : 'bg-slate-100'
                    )}
                    style={{ height: `${height}%` }}
                  />
                  <span className="sr-only">
                    {point.label}: {formatValue(point.value)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] font-medium text-slate-400">
            <span>{data[0]?.label}</span>
            <span>{data[Math.floor(data.length / 2)]?.label}</span>
            <span>{data.at(-1)?.label}</span>
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <dt>Total</dt>
              <dd className="font-bold text-navy-950 tabular-nums">{formatValue(total)}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt>Peak</dt>
              <dd className="font-bold text-navy-950 tabular-nums">{formatValue(max)}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt>Latest</dt>
              <dd className="font-bold text-navy-950 tabular-nums">{formatValue(latest)}</dd>
            </div>
          </dl>
        </>
      )}
    </figure>
  );
}

interface DistributionChartProps {
  title: string;
  description?: string;
  data: ChartPoint[];
  formatValue?: (value: number) => string;
  emptyText?: string;
}

/** Horizontal bars for category/status distribution. */
export function DistributionChart({
  title,
  description,
  data,
  formatValue = (value) => String(value),
  emptyText = 'No data yet.',
}: DistributionChartProps) {
  const total = data.reduce((sum, point) => sum + point.value, 0);
  const max = data.reduce((highest, point) => Math.max(highest, point.value), 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
      <h3 className="text-base font-bold text-navy-950">{title}</h3>
      {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
      {data.length === 0 || total === 0 ? (
        <p className="mt-8 text-center text-sm text-slate-500">{emptyText}</p>
      ) : (
        <ul className="mt-4 space-y-3" aria-label={title}>
          {data.map((point) => {
            const width = max > 0 ? Math.max(2, Math.round((point.value / max) * 100)) : 0;
            const percent = total > 0 ? Math.round((point.value / total) * 100) : 0;
            return (
              <li key={point.label}>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-slate-700">{point.label}</span>
                  <span className="font-bold text-navy-950 tabular-nums">
                    {formatValue(point.value)}
                    <span className="ml-1 font-medium text-slate-400">({percent}%)</span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-navy-900 to-violet-500"
                    style={{ width: `${width}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
