/**
 * E29 — the knowledge of the app.
 *
 * The maker has no forum, so the app carries its own teacher: a set of
 * documents that describe the workflow, the commands, the numbers of the
 * workshop, the techniques, the bench tips and the troubleshooting.
 *
 * The retrieval is deliberately simple — a keyword score over the chunks of
 * the documents — because a maker's question is about the app, and the answer
 * is in one of those documents. No vector store, no dependency, no network.
 */

const modules = import.meta.glob('./knowledge/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

/** One piece of knowledge. */
export interface KnowledgeChunk {
  id: string;
  /** The document it comes from. */
  document: string;
  /** The heading of the section. */
  title: string;
  /** The text of the section. */
  text: string;
}

/** A document of the knowledge. */
export interface KnowledgeDocument {
  id: string;
  title: string;
  text: string;
}

function documentId(path: string): string {
  const name = path.split('/').pop() ?? path;
  return name.replace(/\.md$/, '');
}

function documentTitle(text: string, fallback: string): string {
  const heading = text.match(/^#\s+(.+)$/m);
  return heading ? heading[1].trim() : fallback;
}

/** Split a document into its sections (the `##` headings). */
function chunkDocument(id: string, text: string): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  const lines = text.split(/\r?\n/);
  let title = id;
  let buffer: string[] = [];
  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body) chunks.push({ id: `${id}#${chunks.length + 1}`, document: id, title, text: body });
    buffer = [];
  };
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/);
    if (heading) {
      flush();
      title = heading[1].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return chunks;
}

let cache: KnowledgeChunk[] | null = null;

/** Every chunk of the knowledge. */
export function knowledgeChunks(): KnowledgeChunk[] {
  if (cache) return cache;
  const chunks: KnowledgeChunk[] = [];
  for (const [path, text] of Object.entries(modules)) {
    const id = documentId(path);
    chunks.push(...chunkDocument(id, text));
  }
  cache = chunks;
  return chunks;
}

/** Every document of the knowledge. */
export function knowledgeDocuments(): KnowledgeDocument[] {
  const seen = new Map<string, KnowledgeDocument>();
  for (const [path, text] of Object.entries(modules)) {
    const id = documentId(path);
    if (seen.has(id)) continue;
    seen.set(id, { id, title: documentTitle(text, id), text });
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** The words of a text: lower case, without the punctuation. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9äöüß.-]+/i)
    .map((word) => word.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((word) => word.length > 2);
}

/** The words that carry no meaning for the search. */
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'you', 'are', 'was', 'not',
  'but', 'can', 'how', 'what', 'when', 'which', 'from', 'into', 'does', 'has',
  'its', 'it', 'of', 'to', 'in', 'is', 'on', 'a', 'an', 'be', 'as', 'at', 'by',
  'or', 'if', 'so', 'no', 'do', 'my', 'me', 'we', 'us', 'our', 'your', 'it'
]);

/** The score of a chunk for a query. */
function scoreChunk(chunk: KnowledgeChunk, queryWords: string[]): number {
  const titleWords = new Set(words(chunk.title));
  const textWords = words(chunk.text);
  const textCounts = new Map<string, number>();
  for (const word of textWords) textCounts.set(word, (textCounts.get(word) ?? 0) + 1);
  let score = 0;
  for (const word of queryWords) {
    if (STOP_WORDS.has(word)) continue;
    if (titleWords.has(word)) score += 6;
    const count = textCounts.get(word);
    if (count) score += Math.min(count, 4);
  }
  return score;
}

/** A chunk of the knowledge with its score. */
export interface KnowledgeHit {
  chunk: KnowledgeChunk;
  score: number;
}

/**
 * Search the knowledge.
 *
 * The result is the chunks that answer the question, best first. A query that
 * matches nothing returns the first chunks of the workflow document, so the
 * model always has the frame of the app in front of it.
 */
export function searchKnowledge(query: string, limit = 6): KnowledgeHit[] {
  const chunks = knowledgeChunks();
  const queryWords = words(query);
  const hits: KnowledgeHit[] = chunks
    .map((chunk) => ({ chunk, score: scoreChunk(chunk, queryWords) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id));
  if (hits.length > 0) return hits.slice(0, limit);
  return chunks.slice(0, Math.min(limit, 3)).map((chunk) => ({ chunk, score: 0 }));
}

/** The knowledge as one block of text — the fallback when a search is not enough. */
export function knowledgeText(limit = 6): string {
  const hits = searchKnowledge('', limit);
  return hits.map((hit) => hit.chunk.text).join('\n\n');
}
