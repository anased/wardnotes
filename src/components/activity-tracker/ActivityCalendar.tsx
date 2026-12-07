// src/components/activity-tracker/ActivityCalendar.tsx
'use client';

import React, { useMemo } from 'react';
import { ActivityRow, activityByDate } from '@/lib/utils/activity';

interface ActivityCalendarProps {
  /** daily_activity rows; their dates are UTC days (see lib/utils/activity). */
  activity: ActivityRow[];
  /** "Now" for picking the month; pass the time the rows were fetched. */
  now?: Date;
}

const pad = (n: number) => String(n).padStart(2, '0');

export default function ActivityCalendar({ activity, now }: ActivityCalendarProps) {
  const today = now ?? new Date();
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();

  // Generate calendar data. Everything is in UTC to match daily_activity.date:
  // parsing '2026-12-01' with new Date() and reading local getDate() used to
  // shift highlighted days by one west of UTC.
  const calendarData = useMemo(() => {
    const startingDayOfWeek = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const byDate = activityByDate(activity);
    const activityMap = new Map<string, ActivityRow>();
    for (let i = 1; i <= daysInMonth; i++) {
      const row = byDate.get(`${year}-${pad(month + 1)}-${pad(i)}`);
      if (row) activityMap.set(i.toString(), row);
    }
    
    // Generate weeks array with days
    const weeks = [];
    let days = [];
    
    // Add empty cells for days before the first day of the month
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push(null);
    }
    
    // Add days of the month
    for (let i = 1; i <= daysInMonth; i++) {
      const dateKey = i.toString();
      const dayActivity = activityMap.get(dateKey);
      days.push({
        date: i,
        hasActivity: !!dayActivity,
        notesCount: dayActivity?.notes_count || 0
      });
      
      // Start a new week
      if ((i + startingDayOfWeek) % 7 === 0) {
        weeks.push([...days]);
        days = [];
      }
    }
    
    // Add remaining days to the last week
    if (days.length > 0) {
      // Fill the rest of the week with null
      while (days.length < 7) {
        days.push(null);
      }
      weeks.push([...days]);
    }
    
    return weeks;
  }, [activity, year, month]);
  
  const monthName = new Date(Date.UTC(year, month, 1)).toLocaleString('default', { month: 'long', timeZone: 'UTC' });

  return (
    <div className="activity-calendar">
      <h3 className="text-lg font-medium mb-4">{monthName} Activity</h3>
      
      <div className="grid grid-cols-7 gap-1 mb-2">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="text-center text-xs font-medium text-gray-500 dark:text-gray-400">
            {day}
          </div>
        ))}
      </div>
      
      <div className="grid grid-cols-1 gap-1">
        {calendarData.map((week, weekIndex) => (
          <div key={weekIndex} className="grid grid-cols-7 gap-1">
            {week.map((day, dayIndex) => (
              <div 
                key={dayIndex} 
                className={`aspect-square flex items-center justify-center rounded-md ${
                  day === null 
                    ? 'bg-transparent' 
                    : day.hasActivity 
                      ? getActivityColorClass(day.notesCount)
                      : 'bg-gray-100 dark:bg-gray-800'
                }`}
              >
                {day !== null && (
                  <span className={`text-sm ${
                    day.hasActivity 
                      ? 'text-gray-900 dark:text-white font-medium' 
                      : 'text-gray-500 dark:text-gray-400'
                  }`}>
                    {day.date}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// Helper function to get the activity color based on note count
function getActivityColorClass(count: number): string {
  if (count === 0) return 'bg-gray-100 dark:bg-gray-800';
  if (count === 1) return 'bg-primary-100 dark:bg-primary-900';
  if (count === 2) return 'bg-primary-200 dark:bg-primary-800';
  if (count === 3) return 'bg-primary-300 dark:bg-primary-700';
  if (count === 4) return 'bg-primary-400 dark:bg-primary-600';
  return 'bg-primary-500 dark:bg-primary-500';
}