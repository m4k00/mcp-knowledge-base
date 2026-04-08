import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadConfig } from './config.js';
import { initDatabase } from './storage/database.js';
import { indexKnowledgeBase } from './ingestion/indexer.js';
import { getAllDocuments } from './storage/documents.js';
import { getAllChunks } from './storage/chunks.js';
import { embeddingCache } from './search/cache.js';
import { searchKnowledge } from './tools/search-knowledge.js';
import { getDocument } from './tools/get-document.js';
import { listTopics } from './tools/list-topics.js';
import { addNote } from './tools/add-note.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function main(): Promise<void> {
  // 1. Load config — exit with clear message on failure
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`[MCP KB] Configuration error: ${(err as Error).message}`);
    process.exit(1);
  }

  // 2. Resolve knowledgeDir to absolute path (relative to project root)
  if (!path.isAbsolute(config.knowledgeDir)) {
    config.knowledgeDir = path.resolve(__dirname, '..', config.knowledgeDir);
  }

  // 3. Init database at project root
  const dbPath = path.resolve(__dirname, '../knowledge.db');
  const db = initDatabase(dbPath);

  // 4. Run initial indexing — log to stderr only; warn on error but continue
  try {
    const indexResult = await indexKnowledgeBase(db, config);
    console.error(
      `[MCP KB] Indexing complete: ${indexResult.indexed} indexed, ` +
        `${indexResult.skipped} skipped, ${indexResult.errors.length} errors`
    );
    if (indexResult.errors.length > 0) {
      for (const errPath of indexResult.errors) {
        console.error(`[MCP KB] Indexing error: ${errPath}`);
      }
    }
  } catch (err) {
    console.error(
      `[MCP KB] Warning: indexing failed (${(err as Error).message}). ` +
        `Server will start with previously indexed content.`
    );
  }

  // 5. Load embedding cache and log startup summary
  embeddingCache.load(db);
  const docCount = getAllDocuments(db).length;
  const chunkCount = getAllChunks(db).length;
  console.error(
    `[MCP KB] Knowledge base loaded: ${docCount} document(s), ${chunkCount} chunk(s)`
  );

  // 6. Create MCP server
  const server = new McpServer({
    name: 'mcp-knowledge-base',
    version: '1.0.0',
    description: 'A personal knowledge base server that enables semantic search over your markdown notes and documents.',
  });

  // --- Tool: search_knowledge ---
  server.tool(
    'search_knowledge',
    'Search the knowledge base using natural language. Returns the most relevant document chunks.',
    {
      query: z.string().describe('Natural language search query'),
      topN: z.number().int().min(1).max(20).optional().describe('Number of results to return (default: 5)'),
      tags: z.array(z.string()).optional().describe('Filter results to documents with these tags'),
    },
    async ({ query, topN, tags }) => {
      try {
        const results = await searchKnowledge(db, config, { query, topN, tags });
        if (results.length === 0) {
          return { content: [{ type: 'text', text: 'No relevant documents found in the knowledge base.' }] };
        }
        const formatted = results
          .map(
            (r, i) =>
              `[${i + 1}] **${r.title}** (score: ${r.score.toFixed(3)})\nFile: ${r.filePath}\n\n${r.content}`
          )
          .join('\n\n---\n\n');
        return { content: [{ type: 'text', text: formatted }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }] };
      }
    }
  );

  // --- Tool: get_document ---
  server.tool(
    'get_document',
    'Retrieve the full content of a specific document by title or file path.',
    {
      title: z.string().optional().describe('Document title to search for'),
      filePath: z.string().optional().describe('File path of the document'),
    },
    async ({ title, filePath }) => {
      try {
        const doc = getDocument(db, { title, filePath });
        if (!doc) {
          return { content: [{ type: 'text', text: 'Document not found.' }] };
        }
        const meta =
          `**${doc.title}**\nFile: ${doc.filePath}\nTags: ${doc.tags.join(', ') || 'none'}\n` +
          `Category: ${doc.category || 'none'}\nIndexed: ${doc.indexedAt}\n\n---\n\n`;
        return { content: [{ type: 'text', text: meta + doc.content }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }] };
      }
    }
  );

  // --- Tool: list_topics ---
  server.tool(
    'list_topics',
    'List all tags and categories in the knowledge base with document counts.',
    {
      category: z.string().optional().describe('Filter topics to a specific category'),
    },
    async ({ category }) => {
      try {
        const topics = listTopics(db, { category });
        if (topics.length === 0) {
          return { content: [{ type: 'text', text: 'No topics found in the knowledge base.' }] };
        }
        const formatted = topics
          .map(
            (t) =>
              `**${t.tag}** (${t.documentCount} doc${t.documentCount !== 1 ? 's' : ''}): ${t.documents.join(', ')}`
          )
          .join('\n');
        return { content: [{ type: 'text', text: formatted }] };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }] };
      }
    }
  );

  // --- Tool: add_note ---
  server.tool(
    'add_note',
    'Create a new markdown note in the knowledge base and immediately index it.',
    {
      title: z.string().describe('Title of the new note'),
      content: z.string().describe('Markdown body content of the note'),
      tags: z.array(z.string()).optional().describe('Tags to attach to the note'),
      category: z.string().optional().describe('Category for the note'),
    },
    async ({ title, content, tags, category }) => {
      try {
        const result = await addNote(db, config, { title, content, tags, category });
        return {
          content: [
            {
              type: 'text',
              text: result.success
                ? `✅ Note created: ${result.filePath}\n${result.message}`
                : `❌ Failed to create note: ${result.message}`,
            },
          ],
        };
      } catch (err) {
        return { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }] };
      }
    }
  );

  // 7. Connect via stdio
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Log to stderr only — stdout is reserved for MCP protocol
  console.error('[MCP KB] Server running on stdio transport');
}

// Auto-run when executed directly (not when imported by cli.ts)
// tsup shims make import.meta.url resolve to __filename in CJS output
if (path.resolve(process.argv[1] ?? '') === path.resolve(__filename)) {
  main().catch((err) => {
    console.error('[MCP KB] Fatal error:', (err as Error).message);
    process.exit(1);
  });
}
