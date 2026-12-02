import { useCallback, useMemo } from 'react';
import useTags from './useTags';
import { canonicalTagName, dedupeTags, hasTag } from '../utils/tagUtils';

/**
 * Labels for forms of any content type: suggestions from the user's labels,
 * and `prepare`, which spells chosen labels the way they're already stored and
 * adds new ones to the label list (so they show in Settings > Labels and the
 * Library filter).
 */
export default function useLabels() {
  const { tags, addTag } = useTags();
  const suggestions = useMemo(() => tags.map((t) => t.name), [tags]);

  const prepare = useCallback(
    async (labels: string[]): Promise<string[]> => {
      const final = dedupeTags(labels.map((l) => canonicalTagName(l, suggestions)));
      for (const name of final.filter((l) => !hasTag(suggestions, l))) {
        try {
          await addTag(name);
        } catch (err) {
          // The item still keeps the label; it can be managed later in settings
          console.warn(`Failed to create label "${name}":`, err);
        }
      }
      return final;
    },
    [suggestions, addTag]
  );

  return { suggestions, prepare };
}
