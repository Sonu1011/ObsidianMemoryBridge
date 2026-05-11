import { marked } from 'marked';
import { MemoryChunk } from '../storage/interface';
import { HashService } from './hash';

export interface ChunkerConfig {
  maxTokens: number;
  overlapTokens: number;
}

export class SmartChunker {
  private config: ChunkerConfig;

  constructor(config: ChunkerConfig) {
    this.config = config;
  }

  /**
   * Very rough estimation: 4 chars ~ 1 token for English text.
   * Can be replaced by a proper tokenizer later if needed.
   */
  static estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  /**
   * Parses Markdown and creates semantic chunks, respecting headings and code blocks.
   */
  chunkFile(filePath: string, content: string, fileScope: MemoryChunk['scope']): MemoryChunk[] {
    const tokens = marked.lexer(content);
    const chunks: MemoryChunk[] = [];
    
    let currentHeadingPath: string[] = [];
    let currentChunkText = '';

    const pushChunk = (text: string, isCode: boolean, lang?: string) => {
      if (!text.trim()) return;
      
      const hash = HashService.generateHash(text);
      chunks.push({
        id: HashService.generateChunkId(filePath, text),
        filePath,
        content: text.trim(),
        vector: [], // To be populated by EmbeddingProvider
        hash,
        headingPath: [...currentHeadingPath],
        linkedNotes: [],
        backlinkNotes: [],
        isCodeBlock: isCode,
        language: lang,
        scope: fileScope,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      currentChunkText = '';
    };

    for (const token of tokens) {
      if (token.type === 'heading') {
        // Handle heading inheritance
        const depth = token.depth;
        currentHeadingPath = currentHeadingPath.slice(0, depth - 1);
        currentHeadingPath.push(token.text);
        
        // Push accumulated text before starting a new heading section
        pushChunk(currentChunkText, false);
      } else if (token.type === 'code') {
        // Push accumulated text before the code block
        pushChunk(currentChunkText, false);
        
        // Code blocks are kept intact if they fit, otherwise they might need token-based splitting (complex)
        // For MVP: keep code block intact
        pushChunk(token.raw, true, token.lang);
      } else {
        // Accumulate text (paragraphs, lists, etc.)
        const tokenText = token.raw;
        
        if (SmartChunker.estimateTokens(currentChunkText + tokenText) > this.config.maxTokens) {
          // If adding this token exceeds max tokens, push the current chunk
          pushChunk(currentChunkText, false);
          
          // Deal with a single token being larger than maxTokens (e.g. huge paragraph)
          if (SmartChunker.estimateTokens(tokenText) > this.config.maxTokens) {
             // Hard split fallback
             let remaining = tokenText;
             while (remaining.length > 0) {
                const sliceLen = this.config.maxTokens * 4;
                pushChunk(remaining.slice(0, sliceLen), false);
                remaining = remaining.slice(sliceLen);
             }
          } else {
            currentChunkText = tokenText;
          }
        } else {
          currentChunkText += tokenText;
        }
      }
    }

    // Push remaining
    pushChunk(currentChunkText, false);

    return chunks;
  }
}
