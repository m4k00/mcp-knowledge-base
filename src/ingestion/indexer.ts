import { scanKnowledgeDir } from './scanner.js';
import { parseMarkdownFile } from './parser.js';
import { generateEmbeddings, embeddingToBuffer } from './embedder.js';
import { hashFile } from '../utils/hashing.js';
import {
  getDocumentByPath,
  insertDocument,
  updateDocument,
  getAllDocuments,
} from '../storage/documents.js';
import {
  deleteChunksByDocumentId,
  insertChunks,
} from '../storage/chunks.js';
import type { Database } from '../storage/database.js';
import type { Config } from '../config.js';

export interface IndexResult {
  indexed: number;   // files newly indexed or re-indexed
  skipped: number;   // files unchanged (hash match)
  errors: string[];  // file paths that failed
}

/**
 * Full indexing pipeline:
 * 1. Scan knowledgeDir for .md files
 * 2. For each file: hash it, compare with stored hash
 * 3. If changed or new: parse → embed chunks → store in DB
 * 4. If unchanged: skip
 *
 * @param force  Re-index all files regardless of hash match.
 */
export async function indexKnowledgeBase(
  db: Database,
  config: Config,
  force = false
): Promise<IndexResult> {
  const result: IndexResult = { indexed: 0, skipped: 0, errors: [] };

  let filePaths: string[];
  try {
    filePaths = await scanKnowledgeDir(config.knowledgeDir);
  } catch (err) {
    result.errors.push(`scanKnowledgeDir: ${(err as Error).message}`);
    return result;
  }

  for (const filePath of filePaths) {
    try {
      const currentHash = await hashFile(filePath);
      const existing = getDocumentByPath(db, filePath);

      if (!force && existing && existing.content_hash === currentHash) {
        result.skipped++;
        continue;
      }

      // Parse the file into title, tags, category, and chunks
      const parsed = await parseMarkdownFile(filePath, config.chunkSize, config.chunkOverlap);

      // Embed all chunk texts in one call (batched internally)
      const chunkTexts = parsed.chunks.map((c) => c.content);
      const embeddings = await generateEmbeddings(
        chunkTexts,
        config.openaiApiKey,
        config.embeddingModel
      );

      const now = new Date().toISOString();

      if (existing) {
        // Update existing document
        deleteChunksByDocumentId(db, existing.id);
        updateDocument(db, filePath, {
          content_hash: currentHash,
          indexed_at: now,
          chunk_count: parsed.chunks.length,
          title: parsed.title,
          tags: JSON.stringify(parsed.tags),
          category: parsed.category,
        });

        insertChunks(
          db,
          parsed.chunks.map((c, i) => ({
            document_id: existing.id,
            chunk_index: i,
            content: c.content,
            embedding: embeddingToBuffer(embeddings[i]),
            token_count: c.tokenCount,
          }))
        );
      } else {
        // Insert new document
        const docId = insertDocument(db, {
          file_path: filePath,
          title: parsed.title,
          tags: JSON.stringify(parsed.tags),
          category: parsed.category,
          content_hash: currentHash,
          indexed_at: now,
          chunk_count: parsed.chunks.length,
        });

        insertChunks(
          db,
          parsed.chunks.map((c, i) => ({
            document_id: docId,
            chunk_index: i,
            content: c.content,
            embedding: embeddingToBuffer(embeddings[i]),
            token_count: c.tokenCount,
          }))
        );
      }

      result.indexed++;
    } catch (err) {
      result.errors.push(filePath);
    }
  }

  return result;
}

/**
 * Index a single file. Used by the add_note tool.
 * Always (re-)indexes regardless of hash.
 */
export async function indexSingleFile(
  db: Database,
  filePath: string,
  config: Config
): Promise<void> {
  const currentHash = await hashFile(filePath);
  const existing = getDocumentByPath(db, filePath);

  const parsed = await parseMarkdownFile(filePath, config.chunkSize, config.chunkOverlap);

  const chunkTexts = parsed.chunks.map((c) => c.content);
  const embeddings = await generateEmbeddings(
    chunkTexts,
    config.openaiApiKey,
    config.embeddingModel
  );

  const now = new Date().toISOString();

  if (existing) {
    deleteChunksByDocumentId(db, existing.id);
    updateDocument(db, filePath, {
      content_hash: currentHash,
      indexed_at: now,
      chunk_count: parsed.chunks.length,
      title: parsed.title,
      tags: JSON.stringify(parsed.tags),
      category: parsed.category,
    });

    insertChunks(
      db,
      parsed.chunks.map((c, i) => ({
        document_id: existing.id,
        chunk_index: i,
        content: c.content,
        embedding: embeddingToBuffer(embeddings[i]),
        token_count: c.tokenCount,
      }))
    );
  } else {
    const docId = insertDocument(db, {
      file_path: filePath,
      title: parsed.title,
      tags: JSON.stringify(parsed.tags),
      category: parsed.category,
      content_hash: currentHash,
      indexed_at: now,
      chunk_count: parsed.chunks.length,
    });

    insertChunks(
      db,
      parsed.chunks.map((c, i) => ({
        document_id: docId,
        chunk_index: i,
        content: c.content,
        embedding: embeddingToBuffer(embeddings[i]),
        token_count: c.tokenCount,
      }))
    );
  }
}
