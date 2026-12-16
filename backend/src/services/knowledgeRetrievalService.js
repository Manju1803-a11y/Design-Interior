import { PrismaClient } from '@prisma/client';
import { buildProjectScopeWhere } from './rbacService.js';
import { generateGeminiEmbedding } from './geminiClient.js';

const defaultPrisma = new PrismaClient();

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'of', 'to', 'in', 'with',
  'what', 'are', 'how', 'much', 'can', 'you', 'me', 'my', 'show', 'tell', 'about', 'please',
  'explain', 'give', 'list', 'from', 'this', 'that', 'still', 'used', 'there'
]);

export function tokenizeForRetrieval(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9.\-₹]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = Number(vecA[i] || 0);
    const b = Number(vecB[i] || 0);
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function generateEmbeddingVector(text) {
  return generateGeminiEmbedding(text);
}

function lexicalScore(queryTokens, queryLower, chunkText, sourceLabel, section) {
  if (!queryTokens.length) return 0;
  const hay = `${chunkText} ${sourceLabel || ''} ${section || ''}`.toLowerCase();
  let matched = 0;
  let weight = 0;
  for (const tok of queryTokens) {
    if (hay.includes(tok)) {
      matched += 1;
      // Exact code/identifier tokens (like c-222, ul, 695, sheet1, kitchen, bedroom) get a small boost
      weight += /\d/.test(tok) || tok.length >= 6 ? 1.5 : 1.0;
    }
  }
  if (matched === 0) return 0;
  // Phrase bonus for 2-word sequences
  let phraseBonus = 0;
  for (let i = 0; i < queryTokens.length - 1; i++) {
    const bigram = `${queryTokens[i]} ${queryTokens[i + 1]}`;
    if (hay.includes(bigram)) phraseBonus += 0.35;
  }
  const coverage = matched / queryTokens.length;
  return coverage * 0.65 + Math.min(1, weight / (queryTokens.length * 1.4)) * 0.35 + Math.min(0.4, phraseBonus);
}

/**
 * RBAC-scoped RAG retrieval over KnowledgeChunks.
 * Guarantees strict project and customer isolation:
 * - When projectId is specified, retrieves ONLY chunks for that project + admin-approved shared design library.
 * - When projectId is omitted, retrieves ONLY chunks for the user's authorized projects + shared design library.
 */
export async function retrieveKnowledgeChunks({
  query,
  user,
  permissions,
  projectId = null,
  topK = 6,
  includeNeedsReview = false,
  prisma = defaultPrisma
}) {
  const companyFilter = permissions?.projectScope === 'GLOBAL' ? {} : { companyId: user.companyId || 'default' };
  const allowedStatuses = includeNeedsReview ? ['INDEXED', 'NEEDS_REVIEW'] : ['INDEXED'];

  let scopeOr = [];
  if (projectId) {
    scopeOr = [
      { projectId },
      { isSharedLibrary: true }
    ];
  } else {
    const scopeWhere = buildProjectScopeWhere(user, permissions?.projectScope || 'OWN');
    const authProjects = await prisma.project.findMany({
      where: scopeWhere,
      select: { id: true }
    });
    const authIds = authProjects.map((p) => p.id);
    scopeOr = [
      ...(authIds.length ? [{ projectId: { in: authIds } }] : []),
      { isSharedLibrary: true }
    ];
    // Admins can also retrieve their company's unassigned indexed documents in general mode
    if (permissions?.isAdmin) {
      scopeOr.push({ projectId: null });
    }
  }

  const candidates = await prisma.knowledgeChunk.findMany({
    where: {
      ...companyFilter,
      OR: scopeOr,
      document: {
        status: { in: allowedStatuses }
      }
    },
    include: {
      document: {
        select: {
          id: true,
          originalFileName: true,
          category: true,
          status: true,
          projectId: true,
          customerName: true,
          isSharedLibrary: true,
          extractionConfidence: true
        }
      }
    },
    take: 400
  });

  if (!candidates.length) return [];

  const queryTokens = tokenizeForRetrieval(query);
  const queryLower = String(query || '').toLowerCase();
  const hasAnyEmbeddings = candidates.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  const queryEmbedding = hasAnyEmbeddings ? await generateEmbeddingVector(query) : null;

  const scored = candidates
    .map((chunk) => {
      const lex = lexicalScore(queryTokens, queryLower, chunk.content, chunk.sourceLabel, chunk.section);
      const vec = queryEmbedding && Array.isArray(chunk.embedding) ? cosineSimilarity(queryEmbedding, chunk.embedding) : 0;
      const projectBoost = projectId && chunk.projectId === projectId ? 0.15 : 0;
      const score = queryEmbedding ? vec * 0.55 + lex * 0.45 + projectBoost : lex + projectBoost;
      return { chunk, score, lex };
    })
    .filter((item) => item.lex > 0.08 || item.score > 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map(({ chunk, score }) => ({
    chunkId: chunk.id,
    documentId: chunk.documentId,
    fileName: chunk.document.originalFileName,
    category: chunk.document.category,
    documentStatus: chunk.document.status,
    projectId: chunk.projectId,
    isSharedLibrary: chunk.isSharedLibrary,
    sourceLabel: chunk.sourceLabel,
    section: chunk.section,
    pageNumber: chunk.pageNumber,
    worksheetName: chunk.worksheetName,
    rowNumber: chunk.rowNumber,
    content: chunk.content,
    metadata: chunk.metadata || null,
    score: Math.round(score * 1000) / 1000
  }));
}
