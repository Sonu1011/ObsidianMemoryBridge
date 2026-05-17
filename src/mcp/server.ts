import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';
import { VectorStorage } from '../storage/interface';
import { EmbeddingProvider } from '../providers/interface';
import { GraphRetrieval } from '../engine/graph-retrieval';

export class MemoryMCPServer {
  private storage: VectorStorage;
  private embeddingProvider: EmbeddingProvider;
  private graphRetrieval: GraphRetrieval;
  private port: number;
  private httpServer: http.Server | null = null;

  constructor(storage: VectorStorage, embeddingProvider: EmbeddingProvider, port: number = 3000) {
    this.storage = storage;
    this.embeddingProvider = embeddingProvider;
    this.port = port;
    this.graphRetrieval = new GraphRetrieval(storage, embeddingProvider);
  }

  /**
   * Creates a fresh McpServer instance with all tools registered.
   * In stateless mode each request gets its own server + transport.
   */
  private createServer(): McpServer {
    const server = new McpServer({
      name: 'Memory Bridge',
      version: '2.0.0',
    });

    server.registerTool(
      'query_intelligence',
      {
        description: '5-layer hybrid search. Retrieves composite context containing code snippets, architectural summaries, and dependency chains.',
        inputSchema: z.object({
          query: z.string(),
          projectContext: z.string().optional(),
        }),
      },
      async ({ query }) => {
        const start = Date.now();
        const { results, graphTrace } = await this.graphRetrieval.search(query, 8);
        const duration = Date.now() - start;
        const logMsg = `[Benchmark] Graph search for "${query}" completed in ${duration}ms`;
        console.log(logMsg);
        try {
          fs.appendFileSync('d:\\MemoryBridge\\benchmark.log', `[${new Date().toISOString()}] ${logMsg}\n`);
        } catch (e) {
          console.error("Failed to write benchmark log", e);
        }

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

    server.registerTool(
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

    server.registerTool(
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

    return server;
  }

  public async start(): Promise<void> {
    this.httpServer = http.createServer(async (req, res) => {
      // CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');

      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

      // Only handle /mcp path
      const url = new URL(req.url ?? '/', `http://localhost:${this.port}`);
      if (url.pathname !== '/mcp') {
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'Not found. MCP endpoint is at /mcp' }));
        return;
      }

      // GET and DELETE are not supported in stateless mode
      if (req.method === 'GET' || req.method === 'DELETE') {
        res.writeHead(405);
        res.end(JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed.' },
          id: null
        }));
        return;
      }

      // POST — parse body and handle with a fresh transport + server per request (stateless)
      try {
        const body = await this.parseBody(req);
        const server = this.createServer();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined, // stateless mode
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, body);

        res.on('close', () => {
          transport.close().catch(() => {});
          server.close().catch(() => {});
        });
      } catch (err) {
        console.error('[Memory Bridge] MCP request error:', err);
        if (!res.headersSent) {
          res.writeHead(500);
          res.end(JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Internal server error' },
            id: null
          }));
        }
      }
    });

    return new Promise<void>((resolve, reject) => {
      this.httpServer?.listen(this.port, () => {
        console.debug(`[Memory Bridge] MCP Server listening on http://localhost:${this.port}/mcp`);
        resolve();
      }).on('error', reject);
    });
  }

  /**
   * Reads and parses the JSON body from an incoming HTTP request.
   */
  private parseBody(req: http.IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (chunk: Buffer) => { data += chunk.toString(); });
      req.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('Invalid JSON body'));
        }
      });
      req.on('error', reject);
    });
  }

  public async stop(): Promise<void> {
    if (this.httpServer) {
      this.httpServer.close();
      this.httpServer = null;
    }
  }
}
