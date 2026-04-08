#!/usr/bin/env node
import { Command } from 'commander';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.js';
import { initDatabase } from './storage/database.js';
import { indexKnowledgeBase } from './ingestion/indexer.js';
import { getAllDocuments, getDocumentByPath } from './storage/documents.js';
import { getAllChunks } from './storage/chunks.js';
import { scanKnowledgeDir } from './ingestion/scanner.js';
import { hashFile } from './utils/hashing.js';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DB_PATH = path.join(PROJECT_ROOT, 'knowledge.db');

const program = new Command();

program
  .name('mcp-kb')
  .description('MCP Knowledge Base CLI')
  .version('1.0.0');

// ─── index command ────────────────────────────────────────────────────────────

program
  .command('index')
  .description('Scan the knowledge directory and index all markdown files')
  .option('--force', 'Re-index all files even if unchanged', false)
  .option('--dry-run', 'Show what would be indexed without making API calls', false)
  .action(async (options) => {
    let config;
    try {
      config = loadConfig();
    } catch (err) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }

    const knowledgeDir = path.resolve(PROJECT_ROOT, config.knowledgeDir);

    if (!fs.existsSync(knowledgeDir)) {
      console.error(`Error: Knowledge directory not found: ${knowledgeDir}`);
      process.exit(1);
    }

    if (options.dryRun) {
      // Dry run — no API calls, just classify files
      let filePaths: string[];
      try {
        filePaths = await scanKnowledgeDir(knowledgeDir);
      } catch (err) {
        console.error(`Error scanning knowledge directory: ${(err as Error).message}`);
        process.exit(1);
      }

      // Init DB to compare existing hashes (might not exist yet)
      let hashMap = new Map<string, string>();
      try {
        const db = initDatabase(DB_PATH);
        const existingDocs = getAllDocuments(db);
        hashMap = new Map(existingDocs.map((d) => [d.file_path, d.content_hash]));
      } catch {
        // DB doesn't exist yet — all files will be new
      }

      const newFiles: string[] = [];
      const changedFiles: string[] = [];
      const unchangedFiles: string[] = [];

      for (const filePath of filePaths) {
        const currentHash = await hashFile(filePath);
        const storedHash = hashMap.get(filePath);
        if (!storedHash) {
          newFiles.push(filePath);
        } else if (storedHash !== currentHash) {
          changedFiles.push(filePath);
        } else {
          unchangedFiles.push(filePath);
        }
      }

      const LINE = '──────────────────────────────────────';
      console.log('Dry run — no API calls will be made');
      console.log(LINE);
      console.log(`New files:      ${newFiles.length}`);
      console.log(`Changed files:  ${changedFiles.length}`);
      console.log(`Unchanged:      ${unchangedFiles.length}`);
      console.log(LINE);

      const toIndex = [...newFiles, ...changedFiles];
      if (toIndex.length > 0) {
        console.log('Files that would be indexed:');
        for (const f of newFiles) {
          console.log(`  [NEW] ${path.relative(PROJECT_ROOT, f)}`);
        }
        for (const f of changedFiles) {
          console.log(`  [CHANGED] ${path.relative(PROJECT_ROOT, f)}`);
        }
      } else {
        console.log('All files are up to date — nothing would be indexed.');
      }

      process.exit(0);
    }

    // Non-dry-run: verify API key before doing anything expensive
    if (!config.openaiApiKey || config.openaiApiKey.trim() === '') {
      console.error('Error: Missing OPENAI_API_KEY. Set it in your environment or .env file.');
      console.error('  export OPENAI_API_KEY=sk-...');
      process.exit(1);
    }

    const db = initDatabase(DB_PATH);
    console.log('Indexing knowledge base...');

    let result;
    try {
      result = await indexKnowledgeBase(db, config, options.force);
    } catch (err) {
      console.error(`Error during indexing: ${(err as Error).message}`);
      process.exit(1);
    }

    console.log('✅ Indexing complete');
    console.log(`   Indexed:  ${result.indexed} files`);
    console.log(`   Skipped:  ${result.skipped} files (unchanged)`);
    console.log(`   Errors:   ${result.errors.length} files`);

    if (result.errors.length > 0) {
      console.log('\nFailed files:');
      for (const errPath of result.errors) {
        console.error(`  ❌ ${errPath}`);
      }
      process.exit(1);
    }

    process.exit(0);
  });

// ─── stats command ────────────────────────────────────────────────────────────

program
  .command('stats')
  .description('Show knowledge base statistics')
  .action(async () => {
    let config;
    try {
      config = loadConfig();
    } catch (err) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }

    if (!fs.existsSync(DB_PATH)) {
      console.log('Knowledge base has not been indexed yet. Run: mcp-kb index');
      process.exit(0);
    }

    const db = initDatabase(DB_PATH);
    const documents = getAllDocuments(db);
    const chunks = getAllChunks(db);

    // Aggregate tags, categories and latest timestamp
    const allTags = new Set<string>();
    const allCategories = new Set<string>();
    let latestTimestamp = '';

    for (const doc of documents) {
      try {
        const tags = JSON.parse(doc.tags) as string[];
        for (const tag of tags) allTags.add(tag);
      } catch {
        // ignore malformed tag JSON
      }
      if (doc.category) allCategories.add(doc.category);
      if (!latestTimestamp || doc.indexed_at > latestTimestamp) {
        latestTimestamp = doc.indexed_at;
      }
    }

    const sortedTags = Array.from(allTags).sort();
    const sortedCategories = Array.from(allCategories).sort();

    // Format last-indexed time
    let lastIndexed = 'Never';
    if (latestTimestamp) {
      try {
        lastIndexed = new Date(latestTimestamp)
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d+Z$/, ' UTC');
      } catch {
        lastIndexed = latestTimestamp;
      }
    }

    // DB file size
    let dbSizeStr = 'unknown';
    try {
      const stat = fs.statSync(DB_PATH);
      const kb = stat.size / 1024;
      dbSizeStr = kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
    } catch {
      // ignore
    }

    const LINE = '──────────────────────────────────────';
    const tagsPreview =
      sortedTags.slice(0, 5).join(', ') + (sortedTags.length > 5 ? ', ...' : '');
    const categoriesStr = sortedCategories.join(', ') || 'none';

    console.log('📚 Knowledge Base Statistics');
    console.log(LINE);
    console.log(`Documents:     ${documents.length}`);
    console.log(`Chunks:        ${chunks.length}`);
    console.log(
      `Unique tags:   ${sortedTags.length}${sortedTags.length > 0 ? `  (${tagsPreview})` : ''}`
    );
    console.log(`Categories:    ${sortedCategories.length}  (${categoriesStr})`);
    console.log(`Last indexed:  ${lastIndexed}`);
    console.log(`DB size:       ${dbSizeStr}`);
    console.log(LINE);
    console.log(`Knowledge dir: ${config.knowledgeDir}`);
    console.log(`Database:      ./knowledge.db`);
  });

// ─── serve command ────────────────────────────────────────────────────────────

program
  .command('serve')
  .description('Start the MCP knowledge base server (stdio transport)')
  .action(async () => {
    try {
      loadConfig();
    } catch (err) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }

    if (!fs.existsSync(DB_PATH)) {
      process.stderr.write(
        'Warning: Knowledge base not indexed yet. Run: mcp-kb index\n'
      );
      process.stderr.write('Starting server anyway (empty knowledge base)...\n');
    }

    process.stderr.write('Starting MCP Knowledge Base server...\n');

    const { main } = await import('./server.js');
    await main();
  });

program.parse();
