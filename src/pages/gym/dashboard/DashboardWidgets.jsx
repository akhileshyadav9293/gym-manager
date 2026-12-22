import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency } from './dashboardUtils';

const trendStyles = {
  up: 'text-emerald-700 dark:text-emerald-300',
  down: 'text-rose-700 dark:text-rose-300',
  neutral: 'dashboard-muted',
};
const accentStyles = {
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
};

function TrendIcon({ direction }) {
  if (direction === 'up') return <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />;
  if (direction === 'down') return <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />;
  return <Minus className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function DashboardKpiCard({ label, value, detail, trend, icon: Icon, href, tooltip, accent = 'blue' }) {
  const contents = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${accentStyles[accent] || accentStyles.blue}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="dashboard-muted text-xs font-medium">{trend ? 'vs previous period' : 'Current snapshot'}</span>
      </div>
      <p className="mt-4 text-sm font-medium dashboard-muted">{label}</p>
      <p className="mt-1 truncate text-2xl font-bold tracking-tight sm:text-3xl">{value}</p>
      <p className="mt-1 min-h-5 text-xs dashboard-muted">{detail}</p>
      {trend && (
        <span className={`mt-3 inline-flex items-center gap-1 text-xs font-semibold ${trendStyles[trend.direction]}`}>
          <TrendIcon direction={trend.direction} />
          {trend.label}
        </span>
      )}
    </>
  );
  const classes = 'dashboard-card dashboard-card-interactive block min-h-44 p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600';
  return href
    ? <Link to={href} title={tooltip} aria-label={`${label}: ${value}. ${detail}`} className={classes}>{contents}</Link>
    : <div title={tooltip} aria-label={`${label}: ${value}. ${detail}`} className={classes}>{contents}</div>;
}

function formatTick(value, format, currency) {
  if (format === 'currency') {
    const amount = Number(value || 0);
    if (Math.abs(amount) >= 100000) {
      try {
        return new Intl.NumberFormat('en-IN', {
          style: 'currency',
          currency,
          notation: 'compact',
          maximumFractionDigits: 1,
        }).format(amount);
      } catch {
        return formatCurrency(amount, currency);
      }
    }
    return formatCurrency(amount, currency);
  }
  return Math.round(Number(value || 0)).toLocaleString();
}

export function DashboardChart({ data, series, mode = 'line', currency = 'INR', label = 'Dashboard chart' }) {
  const width = 760;
  const height = 250;
  const padding = { top: 16, right: 12, bottom: 42, left: 58 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const values = data.flatMap(point => series.map(item => Number(point[item.key] || 0)));
  const hasData = data.length > 0 && values.some(value => value !== 0);
  if (!hasData) {
    return <div className="flex min-h-60 items-center justify-center rounded-xl dashboard-soft px-4 text-center text-sm dashboard-muted">No records in this period yet.</div>;
  }

  const minValue = Math.min(0, ...values);
  const maxValue = Math.max(1, ...values);
  const valueRange = maxValue - minValue || 1;
  const yFor = value => padding.top + ((maxValue - value) / valueRange) * plotHeight;
  const zeroY = yFor(0);
  const xFor = index => data.length === 1
    ? padding.left + plotWidth / 2
    : padding.left + (index / (data.length - 1)) * plotWidth;
  const tickStep = Math.max(1, Math.ceil(data.length / 6));
  const groupWidth = plotWidth / data.length;
  const barWidth = Math.max(2, Math.min(24, (groupWidth * 0.68) / series.length));

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
        {series.map(item => (
          <span key={item.key} className="inline-flex items-center gap-2 text-xs dashboard-muted">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <div className="w-full overflow-hidden">
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full overflow-visible"
        >
          {[0, 1, 2, 3].map(index => {
            const value = minValue + (valueRange * index) / 3;
            const y = yFor(value);
            return (
              <g key={index}>
                <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="dashboard-chart-grid" strokeWidth="1" />
                <text x={padding.left - 8} y={y + 4} textAnchor="end" className="dashboard-chart-label" fontSize="10">
                  {formatTick(value, series[0]?.format, currency)}
                </text>
              </g>
            );
          })}
          {mode === 'bar' ? (
            data.flatMap((point, index) => series.map((item, seriesIndex) => {
              const value = Number(point[item.key] || 0);
              const x = xFor(index) - ((series.length * barWidth) / 2) + (seriesIndex * barWidth);
              const y = Math.min(zeroY, yFor(value));
              const barHeight = Math.max(1, Math.abs(yFor(value) - zeroY));
              const formatted = formatTick(value, item.format, currency);
              return (
                <rect key={`${point.label}-${item.key}`} x={x} y={y} width={barWidth - 2} height={barHeight} rx="3" fill={item.color}>
                  <title>{`${point.label} · ${item.label}: ${formatted}`}</title>
                </rect>
              );
            }))
          ) : series.map(item => {
            const path = data.map((point, index) => `${index === 0 ? 'M' : 'L'} ${xFor(index)} ${yFor(Number(point[item.key] || 0))}`).join(' ');
            return (
              <g key={item.key}>
                <path d={path} fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                {data.map((point, index) => (
                  <circle key={`${point.label}-${item.key}`} cx={xFor(index)} cy={yFor(Number(point[item.key] || 0))} r="4" fill={item.color} stroke="var(--dashboard-surface)" strokeWidth="2">
                    <title>{`${point.label} · ${item.label}: ${formatTick(point[item.key], item.format, currency)}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}
          {data.filter((_, index) => index % tickStep === 0 || index === data.length - 1).map(point => {
            const index = data.indexOf(point);
            return (
              <text key={`${point.label}-${index}`} x={xFor(index)} y={height - 12} textAnchor="middle" className="dashboard-chart-label" fontSize="10">
                {point.label}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

const donutColors = ['#2563eb', '#8b5cf6', '#f59e0b', '#94a3b8', '#10b981', '#ef4444'];

export function DashboardDonut({ data, label = 'Distribution' }) {
  const total = data.reduce((sum, item) => sum + Number(item.count || 0), 0);
  const segments = data.filter(item => item.count > 0);
  const circumference = 2 * Math.PI * 43;
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[150px_1fr]">
      <div className="relative mx-auto h-36 w-36">
        {total ? (
          <svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${total} total`} className="h-full w-full -rotate-90">
            <circle cx="50" cy="50" r="43" fill="none" stroke="var(--dashboard-surface-muted)" strokeWidth="12" />
            {segments.map((item, index) => {
              const length = (Number(item.count) / total) * circumference;
              const offset = segments.slice(0, index)
                .reduce((sum, previous) => sum + (Number(previous.count) / total) * circumference, 0);
              return (
                <circle
                  key={item.status || item.name}
                  cx="50"
                  cy="50"
                  r="43"
                  fill="none"
                  stroke={donutColors[index % donutColors.length]}
                  strokeWidth="12"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                >
                  <title>{`${item.status || item.name}: ${item.count}`}</title>
                </circle>
              );
            })}
          </svg>
        ) : (
          <div className="flex h-full items-center justify-center rounded-full border-[12px] dashboard-soft text-xs dashboard-muted">No data</div>
        )}
        {total > 0 && <span className="absolute inset-0 flex items-center justify-center text-xl font-bold">{total}</span>}
      </div>
      <ul className="space-y-2">
        {data.length ? data.map((item, index) => (
          <li key={item.status || item.name} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 capitalize dashboard-muted">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: donutColors[index % donutColors.length] }} />
              <span className="truncate">{item.status || item.name}</span>
            </span>
            <span className="font-semibold">{item.count}</span>
          </li>
        )) : <li className="text-sm dashboard-muted">No membership data recorded.</li>}
      </ul>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <section aria-label="Loading gym dashboard" className="dashboard-page animate-pulse space-y-5">
      <div className="dashboard-card h-36" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => <div key={index} className="dashboard-card h-44" />)}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="dashboard-card h-80" />)}
      </div>
    </section>
  );
}
