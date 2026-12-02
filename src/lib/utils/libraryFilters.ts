import { NoteStatus, isNoteStatus } from './noteFields';
import { ContentType, isContentType } from './contentTypes';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything the Library list can be narrowed by. */
export interface LibraryFilters {
  /** Text search. The other filters narrow its results. */
  q: string;
  /** Notes (and flashcards) must have all of these labels. */
  tags: string[];
  /** Notes only. */
  status: NoteStatus | '';
  /** Which content type to list; '' lists all of them. */
  content: ContentType | '';
  /** Topic id; matches notes filed under the topic or any of its subtopics. */
  topic: string;
}

export const EMPTY_FILTERS: LibraryFilters = {
  q: '',
  tags: [],
  status: '',
  content: '',
  topic: '',
};

/** True when any filter other than search and content type is set. */
export function hasFieldFilters(f: LibraryFilters): boolean {
  return f.tags.length > 0 || f.status !== '' || f.topic !== '';
}

/** The legacy ?category= value of a query string ('' when absent). */
export function legacyCategoryParam(search: string): string {
  return new URLSearchParams(search).get('category')?.trim() || '';
}

/**
 * Reads filters from a query string: ?q=&tag=a&tag=b&status=&content=&topic=
 * Unknown status/content values are ignored (as is the retired ?type= note
 * type). Categories are retired: an old
 * ?category=Neurology link becomes a topic filter on the root topic with that
 * name when `findRootTopic` knows one (and no topic is given), else it is
 * ignored.
 */
export function parseLibraryParams(
  search: string,
  findRootTopic?: (name: string) => string | undefined
): LibraryFilters {
  const params = new URLSearchParams(search);
  const q = (params.get('q') || '').trim();

  const status = params.get('status');
  const content = params.get('content');
  const tags: string[] = [];
  for (const t of params.getAll('tag')) {
    const name = t.trim();
    if (name && !tags.some((x) => x.toLowerCase() === name.toLowerCase())) tags.push(name);
  }

  let topic = UUID_RE.test(params.get('topic') || '') ? params.get('topic')! : '';
  const category = legacyCategoryParam(search);
  if (!topic && category && findRootTopic) topic = findRootTopic(category) ?? '';

  return {
    q,
    tags,
    status: isNoteStatus(status) ? status : '',
    content: isContentType(content) ? content : '',
    topic,
  };
}

/** Builds the query string (without "?") for the given filters. */
export function buildLibraryQuery(f: LibraryFilters): string {
  const params = new URLSearchParams();
  if (f.q.trim()) params.set('q', f.q.trim());
  f.tags.forEach((t) => params.append('tag', t));
  if (f.status) params.set('status', f.status);
  if (f.content) params.set('content', f.content);
  if (f.topic) params.set('topic', f.topic);
  return params.toString();
}
