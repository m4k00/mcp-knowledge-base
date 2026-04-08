import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

export interface Config {
  knowledgeDir: string;
  embeddingModel: string;
  chunkSize: number;
  chunkOverlap: number;
  topN: number;
  openaiApiKey: string;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

export function loadConfig(): Config {
  const configPath = resolve(__dirname, '..', 'config.json');

  let raw: Record<string, unknown>;
  try {
    const content = readFileSync(configPath, 'utf-8');
    raw = JSON.parse(content) as Record<string, unknown>;
  } catch (err) {
    throw new Error(`Failed to read config.json: ${(err as Error).message}`);
  }

  // Required string fields
  const knowledgeDir = raw['knowledgeDir'];
  const embeddingModel = raw['embeddingModel'];
  const chunkSize = raw['chunkSize'];
  const chunkOverlap = raw['chunkOverlap'];
  const topN = raw['topN'];
  let openaiApiKey = raw['openaiApiKey'];

  if (typeof knowledgeDir !== 'string' || knowledgeDir.trim() === '') {
    throw new Error('knowledgeDir must be specified in config.json');
  }
  if (typeof embeddingModel !== 'string' || embeddingModel.trim() === '') {
    throw new Error('config.json: "embeddingModel" is required and must be a non-empty string.');
  }
  if (typeof chunkSize !== 'number' || chunkSize <= 0) {
    throw new Error('config.json: "chunkSize" is required and must be a positive number.');
  }
  if (typeof chunkOverlap !== 'number' || chunkOverlap < 0) {
    throw new Error('config.json: "chunkOverlap" is required and must be a non-negative number.');
  }
  if (typeof topN !== 'number' || topN <= 0) {
    throw new Error('config.json: "topN" is required and must be a positive number.');
  }

  // Resolve $OPENAI_API_KEY placeholder
  if (typeof openaiApiKey === 'string' && openaiApiKey.startsWith('$')) {
    const envVar = openaiApiKey.slice(1);
    openaiApiKey = process.env[envVar] ?? '';
  }

  if (typeof openaiApiKey !== 'string' || openaiApiKey.trim() === '') {
    throw new Error(
      'Missing OPENAI_API_KEY. Set it in your environment or .env file.'
    );
  }

  return {
    knowledgeDir,
    embeddingModel,
    chunkSize,
    chunkOverlap,
    topN,
    openaiApiKey,
  };
}
