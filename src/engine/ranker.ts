import { MemoryChunk } from '../storage/interface';
import { ParsedModule } from './ast';
import { VectorMath } from '../utils/math';

export interface RankerContext {
  queryVector: number[];
  queryText: string;
  astGraph: ParsedModule[];
  targetDirectory?: string; // Workspace topology
  projectContext?: string; // Project hierarchy context
}

export interface RankedResult {
  chunk: MemoryChunk;
  totalScore: number;
  breakdown: {
    semanticScore: number;
    graphScore: number;
    topologyScore: number;
    projectScore: number;
    relationshipScore: number;
  };
}

export class HybridRanker {
  /**
   * Evaluates memory chunks across 5 dimensions:
   * 1. Semantic Vector Similarity
   * 2. Graph Traversal (AST/Backlinks)
   * 3. Workspace Topology (Directory distance)
   * 4. Project Hierarchy
   * 5. Relationship Scoring (Temporal/Git)
   */
  static rank(candidates: MemoryChunk[], context: RankerContext): RankedResult[] {
    return candidates.map(chunk => {
      // 1. Semantic
      const semanticScore = VectorMath.cosineSimilarity(context.queryVector, chunk.vector);
      
      // 2. Graph (Mock implementation: boosts if file is heavily referenced)
      const graphScore = this.calculateGraphBoost(chunk, context.astGraph);
      
      // 3. Topology
      const topologyScore = this.calculateTopologyBoost(chunk, context.targetDirectory);

      // 4. Project
      const projectScore = chunk.scope.project === context.projectContext ? 0.15 : 0;

      // 5. Relationship (Temporal MVP: boost recent)
      const daysOld = (Date.now() - chunk.updatedAt) / (1000 * 60 * 60 * 24);
      const relationshipScore = Math.max(0, 0.1 - (daysOld * 0.01));

      // Weighted sum
      const totalScore = 
        (semanticScore * 0.5) + 
        (graphScore * 0.2) + 
        (topologyScore * 0.1) + 
        (projectScore * 0.1) + 
        (relationshipScore * 0.1);

      return {
        chunk,
        totalScore,
        breakdown: {
          semanticScore, graphScore, topologyScore, projectScore, relationshipScore
        }
      };
    }).sort((a, b) => b.totalScore - a.totalScore);
  }

  private static calculateGraphBoost(chunk: MemoryChunk, astGraph: ParsedModule[]): number {
    // Boost if this chunk belongs to a highly imported file
    const module = astGraph.find(m => m.filePath === chunk.filePath);
    if (!module) return 0;
    
    // Simplistic heuristic: if this file exports a lot, it's structurally important
    return Math.min(0.2, module.exports.length * 0.05);
  }

  private static calculateTopologyBoost(chunk: MemoryChunk, targetDir?: string): number {
    if (!targetDir) return 0;
    return chunk.filePath.startsWith(targetDir) ? 0.2 : 0;
  }
}
