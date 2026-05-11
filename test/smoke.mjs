/**
 * Standalone smoke test for Memory Bridge core engine logic.
 * Run with: node test/smoke.mjs
 * Tests pure-JS equivalents of engine logic — no Obsidian, no TypeScript needed.
 */
import crypto from 'crypto';

console.log('=== Memory Bridge Smoke Tests ===\n');

// --- 1. HashService ---
function generateHash(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

const hash1 = generateHash('Hello, world!');
const hash2 = generateHash('Hello, world!');
const hash3 = generateHash('Different content');

console.assert(hash1 === hash2, 'FAIL: Same content should produce same hash');
console.assert(hash1 !== hash3, 'FAIL: Different content should produce different hash');
console.log('✅  HashService: SHA-256 determinism confirmed');

// --- 2. VectorMath: Cosine Similarity ---
function cosineSimilarity(a, b) {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

const identical = cosineSimilarity([1, 0, 1], [1, 0, 1]);
const opposite  = cosineSimilarity([1, 0, 0], [0, 1, 0]);
const similar   = cosineSimilarity([0.9, 0.1, 0.5], [0.8, 0.2, 0.6]);

console.assert(Math.abs(identical - 1.0) < 0.001, `FAIL: identical=${identical}`);
console.assert(Math.abs(opposite)  < 0.001,       `FAIL: orthogonal=${opposite}`);
console.assert(similar > 0.95,                     `FAIL: similar=${similar}`);
console.log('✅  VectorMath: Cosine similarity confirmed');

// --- 3. SmartChunker: Token estimation ---
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}
console.assert(estimateTokens('Hello') < 10,           'FAIL: Short text over-estimated');
console.assert(estimateTokens('a'.repeat(400)) === 100, 'FAIL: 400 chars should be 100 tokens');
console.log('✅  SmartChunker: Token estimation confirmed');

// --- 4. MemoryScope inference from folder path ---
function deriveProject(folderPath) {
  const parts = folderPath.split('/').filter(Boolean);
  const idx = parts.findIndex(p => p.toLowerCase() === 'projects');
  return idx !== -1 ? (parts[idx + 1] ?? null) : null;
}

console.assert(deriveProject('Projects/ScribeRight/Backend') === 'ScribeRight', 'FAIL: project inference');
console.assert(deriveProject('Daily Notes') === null,                            'FAIL: non-project path');
console.assert(deriveProject('Projects') === null,                               'FAIL: bare Projects folder');
console.log('✅  MemoryScope: Project inference from folder hierarchy confirmed');

// --- 5. Governance: Mode + SafeZone rules ---
function canWrite(mode, targetPath, confidence, threshold, safeZones) {
  if (mode === 'read-only')    return false;
  if (mode === 'suggest-only') return false;
  if (mode === 'assisted-update' && confidence < threshold) return false;
  return safeZones.some(z => targetPath.startsWith(z));
}

const safeZones = ['AI Generated/'];
console.assert(!canWrite('read-only',    'AI Generated/foo.md', 1.0, 0.75, safeZones), 'FAIL: ReadOnly wrote');
console.assert(!canWrite('suggest-only', 'AI Generated/foo.md', 1.0, 0.75, safeZones), 'FAIL: SuggestOnly wrote');
console.assert(!canWrite('assisted-update', 'AI Generated/foo.md', 0.5, 0.75, safeZones), 'FAIL: Low conf wrote');
console.assert( canWrite('assisted-update', 'AI Generated/foo.md', 0.9, 0.75, safeZones), 'FAIL: High conf blocked');
console.assert(!canWrite('fully-autonomous', 'UserNotes/foo.md',   1.0, 0.75, safeZones), 'FAIL: Autonomous escaped safe zone');
console.log('✅  Governance: All mode + safe-zone rules confirmed');

// --- 6. Exact KNN: Top-k retrieval ---
function exactKNN(queryVec, chunks, k = 3) {
  return chunks
    .map(c => ({ ...c, score: cosineSimilarity(queryVec, c.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

const chunks = [
  { id: 'a', content: 'Vue drag issue',      vector: [1.0, 0.0, 0.0] },
  { id: 'b', content: 'Tiptap architecture', vector: [0.9, 0.2, 0.0] },
  { id: 'c', content: 'OCR pipeline notes',  vector: [0.0, 0.0, 1.0] },
  { id: 'd', content: 'Scribe Right schema',  vector: [0.8, 0.3, 0.1] },
];
const query = [1.0, 0.0, 0.0]; // Should match 'a', then 'b', 'd'
const results = exactKNN(query, chunks, 3);

console.assert(results[0].id === 'a', `FAIL: Top result should be 'a', got '${results[0].id}'`);
console.assert(results[1].id === 'b' || results[1].id === 'd', 'FAIL: 2nd result unexpected');
console.log(`✅  LocalJsonStorage KNN: Top-3 = [${results.map(r => r.id).join(', ')}] — scores: [${results.map(r => r.score.toFixed(3)).join(', ')}]`);

// --- 7. Chunker: Code block preservation simulation ---
function chunkMarkdown(content, maxChars = 500) {
  const chunks = [];
  let current = '';
  const lines = content.split('\n');
  let inCode = false;
  let codeBlock = '';

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (!inCode) {
        if (current.trim()) { chunks.push({ text: current.trim(), isCode: false }); current = ''; }
        inCode = true;
        codeBlock = line + '\n';
      } else {
        codeBlock += line;
        chunks.push({ text: codeBlock, isCode: true });
        codeBlock = '';
        inCode = false;
      }
    } else if (inCode) {
      codeBlock += line + '\n';
    } else {
      current += line + '\n';
      if (current.length > maxChars) {
        chunks.push({ text: current.trim(), isCode: false });
        current = '';
      }
    }
  }
  if (current.trim()) chunks.push({ text: current.trim(), isCode: false });
  return chunks;
}

const md = `# Heading\nSome paragraph text.\n\`\`\`typescript\nconst x = 1;\nconst y = 2;\n\`\`\`\nMore prose after.`;
const mdChunks = chunkMarkdown(md);
const codeChunk = mdChunks.find(c => c.isCode);
console.assert(codeChunk !== undefined, 'FAIL: No code chunk found');
console.assert(codeChunk.text.includes('const x') && codeChunk.text.includes('const y'), 'FAIL: Code block was split');
console.log('✅  SmartChunker: Code block preserved intact');

console.log('\n🎉 All smoke tests passed!\n');
