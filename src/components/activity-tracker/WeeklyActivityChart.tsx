// src/components/activity-tracker/WeeklyActivityChart.tsx
'use client';

import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ActivityDay, formatDayKey } from '@/lib/utils/activity';

interface WeeklyActivityChartProps {
  /** The 7 days ending today, oldest first (from useDailyActivity().last7Days). */
  days: ActivityDay[];
}

export default function WeeklyActivityChart({ days }: WeeklyActivityChartProps) {
  const chartData = useMemo(
    () =>
      days.map((d) => ({
        day: formatDayKey(d.date, 'en-US', { weekday: 'short', month: undefined, day: undefined }),
        label: formatDayKey(d.date, undefined, { weekday: 'short' }),
        count: d.count,
      })),
    [days]
  );
  const total = days.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="p-4 bg-white rounded-lg shadow dark:bg-gray-800">
      <h3 className="text-lg font-medium mb-1">Weekly Activity</h3>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
        {total === 0 ? 'No notes in the last 7 days.' : `${total} note${total === 1 ? '' : 's'} in the last 7 days`}
      </p>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="day" />
            <YAxis allowDecimals={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#fff',
                border: '1px solid #ddd',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
              }}
              formatter={(value: number) => [`${value} note${value !== 1 ? 's' : ''}`, 'Count']}
              labelFormatter={(_: string, payload) => payload?.[0]?.payload?.label ?? ''}
            />
            <Bar dataKey="count" name="Notes" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
