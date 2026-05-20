import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

type MetricCardProps = {
  label: string;
  value: string;
  detail?: string;
  trend?: 'up' | 'down' | 'neutral';
  trendValue?: string;
};

export default function MetricCard({ label, value, detail, trend, trendValue }: MetricCardProps) {
  return (
    <div className="glass-panel p-5 rounded-xl flex flex-col justify-between">
      <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
        {label}
      </h3>
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-2xl font-bold text-text-primary tracking-tight">{value}</div>
          {detail && (
            <div className="text-sm text-text-secondary mt-1">{detail}</div>
          )}
        </div>
        
        {trend && trendValue && (
          <div className={twMerge(
            clsx(
              "px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1",
              trend === 'up' ? "bg-status-success/10 text-status-success" :
              trend === 'down' ? "bg-status-danger/10 text-status-danger" :
              "bg-status-info/10 text-status-info"
            )
          )}>
            {trend === 'up' ? '↗' : trend === 'down' ? '↘' : '→'} {trendValue}
          </div>
        )}
      </div>
    </div>
  );
}
