import type { Database } from '../storage/database.js';
import type { Config } from '../config.js';
import { indexSingleFile } from '../ingestion/indexer.js';
import { embeddingCache } from '../search/cache.js';
import fs from 'fs';
import path from 'path';

export interface AddNoteResult {
  filePath: string;
  success: boolean;
  message: string;
}

export async function addNote(
  db: Database,
  config: Config,
  params: { title: string; content: string; tags?: string[]; category?: string }
): Promise<AddNoteResult> {
  // Validate inputs before doing any work
  if (!params.title || params.title.trim() === '') {
    return { filePath: '', success: false, message: 'Title cannot be empty.' };
  }
  if (!params.content || params.content.trim() === '') {
    return { filePath: '', success: false, message: 'Content cannot be empty.' };
  }

  try {
    // Sanitize title to safe filename
    const sanitized = params.title
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
    // Fallback if sanitization produces an empty string (e.g. all special chars)
    const safeBase = sanitized || 'untitled-note';
    let filename = `${safeBase}.md`;

    // Construct full file path
    let filePath = path.join(config.knowledgeDir, filename);

    // Avoid collision: append timestamp suffix if file already exists
    if (fs.existsSync(filePath)) {
      const timestamp = Date.now();
      filename = `${safeBase}-${timestamp}.md`;
      filePath = path.join(config.knowledgeDir, filename);
    }

    // Build YAML frontmatter
    const tags = params.tags ?? [];
    const tagsYaml = tags.length > 0
      ? `[${tags.map((t) => `${t}`).join(', ')}]`
      : '[]';
    const categoryLine = params.category
      ? `category: "${params.category}"\n`
      : '';
    const date = new Date().toISOString();
    const frontmatter =
      `---\ntitle: "${params.title}"\ntags: ${tagsYaml}\n${categoryLine}date: "${date}"\n---`;

    // Write file
    fs.writeFileSync(filePath, frontmatter + '\n' + params.content, 'utf-8');

    // Index the new note
    await indexSingleFile(db, filePath, config);

    // Reload embedding cache
    embeddingCache.reload(db);

    const relativePath = path.relative(process.cwd(), filePath);
    return {
      filePath: relativePath,
      success: true,
      message: 'Note created and indexed.',
    };
  } catch (err) {
    return {
      filePath: '',
      success: false,
      message: (err as Error).message,
    };
  }
}
