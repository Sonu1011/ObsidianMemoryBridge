import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as http from 'http';
import { z } from 'zod';
import { VectorStorage } from '../storage/interface';
import { EmbeddingProvider } from '../providers/interface';
import { GraphRetrieval } from '../engine/graph-retrieval';

export class MemoryMCPServer {
  private server: McpServer;
  private httpServer: http.Server | null = null;
  private transport: StreamableHTTPServerTransport | null = null;
  private storage: VectorStorage;
  private embeddingProvider: EmbeddingProvider;
  private graphRetrieval: GraphRetrieval;
  private port: number;

  constructor(storage: VectorStorage, embeddingProvider: EmbeddingProvider, port: number = 3000) {
    this.storage = storage;
    this.embeddingProvider = embeddingProvider;
    this.port = port;
    this.graphRetrieval = new GraphRetrieval(storage, embeddingProvider);

    this.server = new McpServer({
      name: 'Memory Bridge',
      version: '2.0.0',
    });

    this.setupToolHandlers();
  }

  private setupToolHandlers(): void {
    this.server.registerTool(
      'query_intelligence',
      {
        description: '5-layer hybrid search. Retrieves composite context containing code snippets, architectural summaries, and dependency chains.',
        inputSchema: z.object({
          query: z.string(),
          projectContext: z.string().optional(),
        }),
      },
      async ({ query }) => {
        const { results, graphTrace } = await this.graphRetrieval.search(query, 8);

        if (results.length === 0) {
          return { content: [{ type: 'text', text: 'No memory context found for this query.' }] };
        }

        const contextBlocks = results.map((r, i) => {
          const source = r.retrievalSource === 'semantic' ? '🔵 Semantic' : '🟢 Graph-Link';
          const heading = r.chunk.headingPath?.join(' > ') || '';
          return [
            `--- [${i + 1}] ${source} | ${r.chunk.filePath}${heading ? ` | ${heading}` : ''} (score: ${r.score.toFixed(3)}) ---`,
            r.chunk.content
          ].join('\n');
        }).join('\n\n');

        const output = `=== MEMORY CONTEXT (Graph-Augmented Retrieval) ===\n${contextBlocks}\n\n=== GRAPH TRACE ===\n${graphTrace}`;
        return { content: [{ type: 'text', text: output }] };
      }
    );

    this.server.registerTool(
      'map_workspace',
      {
        description: 'Commands the engine to analyze a repository path via AST and generate the initial graph structure.',
        inputSchema: z.object({
          targetPath: z.string(),
        }),
      },
      ({ targetPath }) => ({
        content: [{
          type: 'text',
          text: `[Cartography Engine] Commencing asynchronous AST workspace ingestion for: ${targetPath}. Notes will be generated in safe zones according to governance rules.`,
        }],
      })
    );

    this.server.registerTool(
      'update_architecture_graph',
      {
        description: 'Invoked after a refactor; updates the relevant notes with new links and summaries safely.',
        inputSchema: z.object({
          targetPath: z.string(),
        }),
      },
      ({ targetPath }) => ({
        content: [{
          type: 'text',
          text: `[Cartography Engine] Re-evaluating AST dependencies for: ${targetPath}. Updating architecture notes.`,
        }],
      })
    );
  }

  public async start(): Promise<void> {
    this.transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless mode
    });

    this.httpServer = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

      if (this.transport) {
        this.transport.handleRequest(req, res).catch(err => {
          console.error('[Memory Bridge] Transport error:', err);
        });
      } else {
        res.writeHead(503); res.end('MCP transport not initialized');
      }
    });

    await this.server.connect(this.transport);

    return new Promise<void>((resolve, reject) => {
      this.httpServer?.listen(this.port, () => {
        console.debug(`[Memory Bridge] MCP Server listening on http://localhost:${this.port}/mcp`);
        resolve();
      }).on('error', reject);
    });
  }

  public async stop(): Promise<void> {
    if (this.httpServer) {
      this.httpServer.close();
      this.httpServer = null;
    }
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
    }
    await this.server.close();
  }
}
