import TopicSelect from '@/components/topics/TopicSelect';

interface FlashcardTopicFieldProps {
  /** The card's topic id, or '' for none. */
  value: string;
  onChange: (topicId: string) => void;
}

/** Picks the one topic a flashcard is filed under (optional). */
export default function FlashcardTopicField({ value, onChange }: FlashcardTopicFieldProps) {
  return (
    <TopicSelect
      label="Topic"
      value={value ? [value] : []}
      // One topic per card: a new choice replaces the current one
      onChange={(ids) => onChange(ids.find((id) => id !== value) ?? ids[0] ?? '')}
      placeholder={value ? 'Change topic…' : 'Search topics or synonyms…'}
    />
  );
}
