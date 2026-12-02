// Topics of articles and flashcards (article_topics / flashcard_topics, see
// migrations/content_types.sql). Notes and trials have their own tables with
// sections (note_topics, trial_topics).
import { supabase } from './client';

export type TopicItemKind = 'article' | 'flashcard';

const TABLE: Record<TopicItemKind, string> = { article: 'article_topics', flashcard: 'flashcard_topics' };
const ID_COLUMN: Record<TopicItemKind, string> = { article: 'article_read_id', flashcard: 'flashcard_id' };

/** Topic ids per item id, for the given items (all of the user's items when omitted). */
export async function getTopicIdsFor(kind: TopicItemKind, itemIds?: string[]): Promise<Record<string, string[]>> {
  if (itemIds && itemIds.length === 0) return {};
  const idColumn = ID_COLUMN[kind];
  let query = supabase.from(TABLE[kind]).select(`${idColumn}, topic_id`).order('created_at');
  if (itemIds) query = query.in(idColumn, itemIds);
  const { data, error } = await query;
  if (error) throw error;
  const out: Record<string, string[]> = {};
  for (const row of (data ?? []) as unknown as Record<string, string>[]) {
    (out[row[idColumn]] ||= []).push(row.topic_id);
  }
  return out;
}

/** Ids of the items filed under any of these topics. */
export async function getItemIdsInTopics(kind: TopicItemKind, topicIds: string[]): Promise<string[]> {
  if (topicIds.length === 0) return [];
  const idColumn = ID_COLUMN[kind];
  const { data, error } = await supabase.from(TABLE[kind]).select(idColumn).in('topic_id', topicIds);
  if (error) throw error;
  return [...new Set(((data ?? []) as unknown as Record<string, string>[]).map((r) => r[idColumn]))];
}

/** Makes the item's topics exactly `topicIds`. */
export async function setTopicsFor(kind: TopicItemKind, itemId: string, topicIds: string[]): Promise<void> {
  const idColumn = ID_COLUMN[kind];
  const wanted = [...new Set(topicIds)];
  let remove = supabase.from(TABLE[kind]).delete().eq(idColumn, itemId);
  if (wanted.length > 0) remove = remove.not('topic_id', 'in', `(${wanted.join(',')})`);
  const { error: deleteError } = await remove;
  if (deleteError) throw deleteError;
  if (wanted.length === 0) return;
  const { error } = await supabase
    .from(TABLE[kind])
    .upsert(
      wanted.map((topic_id) => ({ [idColumn]: itemId, topic_id })),
      { onConflict: `${idColumn},topic_id`, ignoreDuplicates: true }
    );
  if (error) throw error;
}

/** Adds topics to the item, keeping the ones it has. */
export async function addTopicsTo(kind: TopicItemKind, itemId: string, topicIds: string[]): Promise<void> {
  if (topicIds.length === 0) return;
  const idColumn = ID_COLUMN[kind];
  const { error } = await supabase
    .from(TABLE[kind])
    .upsert(
      [...new Set(topicIds)].map((topic_id) => ({ [idColumn]: itemId, topic_id })),
      { onConflict: `${idColumn},topic_id`, ignoreDuplicates: true }
    );
  if (error) throw error;
}
