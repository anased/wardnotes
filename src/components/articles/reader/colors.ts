// Highlight colours: by annotation kind, or the colour the user picked
// (semi-transparent, drawn under the text).
import type { Annotation, HighlightColor } from '@/lib/articles/types';

interface Swatch {
  fill: string;
  chip: string;
}

export const KIND_COLORS: Record<string, Swatch> = {
  core_idea: { fill: 'rgba(59, 130, 246, 0.28)', chip: 'bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100' },
  key_result: { fill: 'rgba(34, 197, 94, 0.28)', chip: 'bg-green-100 text-green-900 dark:bg-green-900/60 dark:text-green-100' },
  practice_point: { fill: 'rgba(168, 85, 247, 0.26)', chip: 'bg-purple-100 text-purple-900 dark:bg-purple-900/60 dark:text-purple-100' },
  caveat: { fill: 'rgba(245, 158, 11, 0.32)', chip: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100' },
  definition: { fill: 'rgba(100, 116, 139, 0.25)', chip: 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-100' },
  method: { fill: 'rgba(20, 184, 166, 0.26)', chip: 'bg-teal-100 text-teal-900 dark:bg-teal-900/60 dark:text-teal-100' },
  highlight: { fill: 'rgba(250, 204, 21, 0.42)', chip: 'bg-yellow-100 text-yellow-900 dark:bg-yellow-900/60 dark:text-yellow-100' },
  note: { fill: 'rgba(244, 114, 182, 0.3)', chip: 'bg-pink-100 text-pink-900 dark:bg-pink-900/60 dark:text-pink-100' },
  question: { fill: 'rgba(249, 115, 22, 0.3)', chip: 'bg-orange-100 text-orange-900 dark:bg-orange-900/60 dark:text-orange-100' },
};

/** User-picked colours. `dot` is the solid colour shown on the picker swatch. */
export const PICKER_COLORS: Record<HighlightColor, Swatch & { label: string; dot: string }> = {
  yellow: { label: 'Yellow', dot: '#facc15', fill: 'rgba(250, 204, 21, 0.42)', chip: KIND_COLORS.highlight.chip },
  green: { label: 'Green', dot: '#4ade80', fill: 'rgba(74, 222, 128, 0.36)', chip: KIND_COLORS.key_result.chip },
  blue: { label: 'Blue', dot: '#60a5fa', fill: 'rgba(96, 165, 250, 0.34)', chip: KIND_COLORS.core_idea.chip },
  pink: { label: 'Pink', dot: '#f472b6', fill: 'rgba(244, 114, 182, 0.34)', chip: KIND_COLORS.note.chip },
  purple: { label: 'Purple', dot: '#c084fc', fill: 'rgba(192, 132, 252, 0.32)', chip: KIND_COLORS.practice_point.chip },
};

export function colorFor(a: Pick<Annotation, 'kind'> & { color?: HighlightColor | null }): Swatch {
  if (a.color && PICKER_COLORS[a.color]) return PICKER_COLORS[a.color];
  return KIND_COLORS[a.kind] ?? KIND_COLORS.highlight;
}
