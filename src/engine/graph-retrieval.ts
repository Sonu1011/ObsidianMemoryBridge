import {  SearchResult, VectorStorage } from '../storage/interface';
import { EmbeddingProvider } from '../providers/interface';

export interface GraphSearchResult {
  results: SearchResult[];
  /** Summary of how the graph was traversed, useful for MCP context injection */
  graphTrace: string;
}

/**
 * GraphRetrieval wraps semantic search with link-graph expansion.
 *
 * When Antigravity asks "how does ScribeRight handle login?", instead of
 * returning only semantically-close chunks, this engine:
 *
 *   1. Runs semantic search → finds top K chunks
 *   2. For each top result, reads its linkedNotes (outgoing [[wikilinks]])
 *   3. Fetches chunks from those linked files → adds them as graph-link results
 *   4. Deduplicates and re-ranks the unified result set
 *
 * This turns flat vector search into genuine graph-augmented retrieval.
 */
export class GraphRetrieval {
  private storage: VectorStorage;
  private embeddingProvider: EmbeddingProvider;

  constructor(storage: VectorStorage, embeddingProvider: EmbeddingProvider) {
    this.storage = storage;
    this.embeddingProvider = embeddingProvider;
  }

  async search(query: string, limit = 8): Promise<GraphSearchResult> {
    // 1. Embed the query
    const queryVector = await this.embeddingProvider.generateEmbedding(query);

    // 2. Semantic search — get top candidates
    const semanticResults = await this.storage.search(queryVector, undefined, limit);

    if (semanticResults.length === 0) {
      return { results: [], graphTrace: 'No semantic results found.' };
    }

    // 3. Graph expansion — follow outgoing links from top results
    const seen = new Set<string>(semanticResults.map(r => r.chunk.id));
    const graphResults: SearchResult[] = [];
    const traceLines: string[] = [];

    // Only expand from the top 3 semantic matches to avoid noise
    const topMatches = semanticResults.slice(0, 3);

    for (const match of topMatches) {
      const links = match.chunk.linkedNotes ?? [];
      if (links.length === 0) continue;

      traceLines.push(`• "${this.basename(match.chunk.filePath)}" → links to: ${links.map(link => this.basename(link)).join(', ')}`);

      for (const linkedPath of links) {
        // Resolve the linked note to a vault file path
        const resolvedPath = this.resolveWikilink(linkedPath, match.chunk.filePath);
        const linkedChunks = await this.storage.getChunksByFile(resolvedPath);

        for (const chunk of linkedChunks) {
          if (seen.has(chunk.id)) continue;
          seen.add(chunk.id);

          // Score: inherit 70% of the linking note's score as graph relevance
          const graphScore = match.score * 0.7;

          graphResults.push({
            chunk,
            score: graphScore,
            retrievalSource: 'graph-link'
          });
        }
      }
    }

    // 4. Combine + re-rank
    const combined = [...semanticResults, ...graphResults]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit + 4); // Allow slightly more results when graph expands

    const graphTrace = traceLines.length > 0
      ? `Graph expansion from top ${topMatches.length} results:\n${traceLines.join('\n')}`
      : 'No outgoing links found in top results (graph not yet populated).';

    return { results: combined, graphTrace };
  }

  /**
   * Resolve a [[wikilink]] text to a file path in the vault.
   * Simple heuristic: match by basename of existing chunks.
   */
  private resolveWikilink(linkText: string, _sourceFile: string): string {
    // Obsidian wikilinks can be bare names: [[log-in]] → should find .../log-in.dart or .../log-in.md
    // We store vault paths so we just do a basename match
    return linkText; // The storage.getChunksByFile does a prefix/exact match
  }

  private basename(filePath: string): string {
    return filePath.split(/[/\\]/).pop() ?? filePath;
  }
}
