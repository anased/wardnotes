import { useEffect, useState } from 'react';
import TopicSelect from '@/components/topics/TopicSelect';
import TagInput from '@/components/ui/TagInput';
import useLabels from '@/lib/hooks/useLabels';
import { getTopicIdsFor, setTopicsFor } from '@/lib/supabase/contentTopics';
import { setArticleTags } from '@/lib/supabase/articleReads';
import type { ArticleRead } from '@/lib/articles/types';

interface ArticlePropertiesProps {
  article: Pick<ArticleRead, 'id' | 'tags'>;
  onTagsChange: (tags: string[]) => void;
}

/** The article's topics and labels; each change is saved straight away. */
export default function ArticleProperties({ article, onTagsChange }: ArticlePropertiesProps) {
  const { suggestions, prepare } = useLabels();
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getTopicIdsFor('article', [article.id])
      .then((byId) => !cancelled && setTopicIds(byId[article.id] ?? []))
      .catch((err) => console.error('Error loading article topics:', err));
    return () => {
      cancelled = true;
    };
  }, [article.id]);

  const changeTopics = async (ids: string[]) => {
    const previous = topicIds;
    setTopicIds(ids);
    setError('');
    try {
      await setTopicsFor('article', article.id, ids);
    } catch (err) {
      console.error('Error saving article topics:', err);
      setTopicIds(previous);
      setError("Couldn't save the topics. Please try again.");
    }
  };

  const changeLabels = async (labels: string[]) => {
    const previous = article.tags ?? [];
    onTagsChange(labels);
    setError('');
    try {
      const final = await prepare(labels);
      await setArticleTags(article.id, final);
      onTagsChange(final);
    } catch (err) {
      console.error('Error saving article labels:', err);
      onTagsChange(previous);
      setError("Couldn't save the labels. Please try again.");
    }
  };

  return (
    <section aria-label="Topics and labels" className="p-4 pb-0 bg-white rounded-lg shadow dark:bg-gray-800">
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="grid gap-x-4 md:grid-cols-2">
        <TopicSelect label="Topics" value={topicIds} onChange={changeTopics} placeholder="Search topics or synonyms…" />
        <TagInput label="Labels" value={article.tags ?? []} onChange={changeLabels} suggestions={suggestions} />
      </div>
    </section>
  );
}
