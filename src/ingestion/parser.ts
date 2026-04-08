import { readFile } from 'fs/promises';
import { basename, extname } from 'path';
import matter from 'gray-matter';
import { countTokens } from '../utils/tokenizer.js';

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface ParsedChunk {
  content: string;
  chunkIndex: number;
  tokenCount: number;
}

export interface ParsedDocument {
  filePath: string;
  title: string;
  tags: string[];
  category: string | null;
  content: string;
  chunks: ParsedChunk[];
}

// ─── Chunking helpers ─────────────────────────────────────────────────────────

/**
 * Split `text` into fixed-size token chunks with overlap.
 * Words are used as the atomic unit for splitting.
 */
function splitIntoFixedChunks(
  text: string,
  chunkSize: number,
  chunkOverlap: number
): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return [];

  const chunks: string[] = [];
  // Convert token size to approximate word count (inverse of countTokens factor)
  const wordChunkSize = Math.max(1, Math.floor(chunkSize / 1.3));
  const wordOverlap = Math.max(0, Math.floor(chunkOverlap / 1.3));
  const step = Math.max(1, wordChunkSize - wordOverlap);

  for (let i = 0; i < words.length; i += step) {
    const slice = words.slice(i, i + wordChunkSize).join(' ');
    if (slice.trim().length > 0) {
      chunks.push(slice.trim());
    }
    if (i + wordChunkSize >= words.length) break;
  }

  return chunks;
}

/**
 * Split `body` on `##` and `###` headings.
 * Returns an array of raw section strings (heading line included).
 */
function splitOnHeadings(body: string): string[] {
  // Split keeping the delimiter (the heading line)
  const parts = body.split(/(?=^#{2,3}\s)/m);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

/**
 * Given a list of heading-based sections, produce final text chunks respecting
 * `chunkSize` and `chunkOverlap`.
 */
function chunkSections(
  sections: string[],
  chunkSize: number,
  chunkOverlap: number
): string[] {
  const result: string[] = [];

  for (const section of sections) {
    const tokenCount = countTokens(section);
    if (tokenCount <= chunkSize) {
      result.push(section);
    } else {
      // Section is too large — further split it
      const subChunks = splitIntoFixedChunks(section, chunkSize, chunkOverlap);
      result.push(...subChunks);
    }
  }

  return result;
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Parse a Markdown file into a `ParsedDocument` with metadata and text chunks.
 *
 * Chunking strategy:
 *  1. Try splitting on `##` / `###` headings first.
 *  2. If a heading section exceeds `chunkSize` tokens, further split with overlap.
 *  3. If there are no headings, fall back to fixed-size chunking of the full body.
 */
export async function parseMarkdownFile(
  filePath: string,
  chunkSize: number,
  chunkOverlap: number
): Promise<ParsedDocument> {
  const raw = await readFile(filePath, 'utf-8');

  // ── Frontmatter ──────────────────────────────────────────────────────────
  const { data, content: body } = matter(raw);

  const ext = extname(filePath);
  const filenameStem = basename(filePath, ext);

  const title: string =
    typeof data['title'] === 'string' && data['title'].trim() !== ''
      ? (data['title'] as string).trim()
      : filenameStem;

  const tags: string[] = Array.isArray(data['tags'])
    ? (data['tags'] as unknown[]).map(String)
    : [];

  const category: string | null =
    typeof data['category'] === 'string' && data['category'].trim() !== ''
      ? (data['category'] as string).trim()
      : null;

  // ── Body text ─────────────────────────────────────────────────────────────
  const bodyText = body.trim();

  // ── Chunking ──────────────────────────────────────────────────────────────
  let rawChunks: string[];

  if (bodyText.length === 0) {
    rawChunks = [];
  } else {
    const sections = splitOnHeadings(bodyText);
    const hasHeadings = sections.length > 1 || /^#{2,3}\s/m.test(bodyText);

    if (hasHeadings) {
      rawChunks = chunkSections(sections, chunkSize, chunkOverlap);
    } else {
      rawChunks = splitIntoFixedChunks(bodyText, chunkSize, chunkOverlap);
    }
  }

  // ── Build final chunk list ────────────────────────────────────────────────
  const chunks: ParsedChunk[] = rawChunks
    .map((c) => c.trim())
    .filter((c) => c.length > 0)
    .map((c, index) => ({
      content: c,
      chunkIndex: index,
      tokenCount: countTokens(c),
    }));

  return {
    filePath,
    title,
    tags,
    category,
    content: bodyText,
    chunks,
  };
}
