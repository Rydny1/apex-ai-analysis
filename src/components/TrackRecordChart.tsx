'use client';

// The cumulative-profit area chart shared by the homepage and the tracking
// page. Single series, single hue (--accent) - this is the one place in the
// app where a chart carries the whole "does this actually work" argument, so
// it stays plain: no second color, no legend needed for one line.
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TrackRecordPoint } from '@/lib/track-record';

export function TrackRecordChart({ points, height = 320 }: { points: TrackRecordPoint[]; height?: number }) {
  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-hair bg-elevated px-6 text-center text-[13px] text-ink-muted" style={{ height: Math.min(height, 160) }}>
        No picks settled yet. The first matches settle the morning after they are played.
      </div>
    );
  }

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="trackRecordFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5fd790" stopOpacity={0.15} />
              <stop offset="100%" stopColor="#5fd790" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            tick={{ fill: '#aebfb3', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(210, 235, 215, 0.14)' }}
            tickLine={false}
            minTickGap={40}
          />
          <YAxis
            tick={{ fill: '#aebfb3', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={36}
            tickFormatter={(value: number) => `${value >= 0 ? '+' : ''}${value}u`}
          />
          <Tooltip
            contentStyle={{
              background: '#243a30',
              border: '1px solid rgba(210, 235, 215, 0.26)',
              borderRadius: 4,
              fontSize: 12,
              color: '#f4f8f2',
            }}
            labelFormatter={(value) => (typeof value === 'string' ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : value)}
            formatter={(value) => [`${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(2)}u`, 'Cumulative']}
          />
          <Area
            type="monotone"
            dataKey="cumulativeUnits"
            stroke="#5fd790"
            strokeWidth={2}
            fill="url(#trackRecordFill)"
            isAnimationActive
            animationDuration={800}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
