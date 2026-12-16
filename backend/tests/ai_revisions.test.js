import test from 'node:test';
import assert from 'node:assert/strict';
import { saveAiProjectRevisions } from '../src/services/aiAgentService.js';

function createTestPrisma() {
  const project = {
    id: 'project-1', name: 'Test Project', packageTier: 'Standard',
    areaSqft: 100, rooms: [], designs: []
  };
  const state = { bom: [], boq: [], audit: [], sessions: [] };
  const tx = {
    bOMItem: {
      findFirst: async () => ({ revision: 2 }),
      create: async ({ data }) => state.bom.push(data)
    },
    bOQItem: {
      findFirst: async () => ({ revision: 4 }),
      create: async ({ data }) => state.boq.push(data)
    },
    auditLog: { create: async ({ data }) => state.audit.push(data) },
    chatSession: { create: async ({ data }) => {
      state.sessions.push(data);
      return { id: 'session-1', ...data };
    } }
  };
  return {
    state, tx, project,
    prisma: {
      project: { findUnique: async ({ where }) => where.id === project.id ? project : null },
      material: { findMany: async () => [] },
      systemSetting: { findUnique: async () => null },
      designComponent: { findMany: async () => [] },
      $transaction: async (run, options) => {
        assert.equal(options.isolationLevel, 'Serializable');
        return run(tx);
      }
    }
  };
}

test('saved AI revisions use project calculations and persist audit and conversation together', async () => {
  const { state, prisma, project } = createTestPrisma();
  const result = await saveAiProjectRevisions({
    kinds: ['bom', 'boq'], user: { id: 'user-1', role: 'ADMIN' },
    projectContext: project, priorMessages: [], existingSession: null,
    message: '/generate bom and boq', prisma
  });
  assert.ok(state.bom.length > 0);
  assert.ok(state.boq.length > 0);
  assert.ok(state.bom.every((item) => item.projectId === project.id && item.revision === 3));
  assert.ok(state.boq.every((item) => item.projectId === project.id && item.revision === 5));
  assert.deepEqual(state.audit.map((entry) => entry.action), ['BOM_GENERATED', 'BOQ_GENERATED']);
  assert.equal(state.sessions[0].projectId, project.id);
  assert.equal(state.sessions[0].messages[1].content, result.reply);
  assert.match(result.reply, /BOM revision 3/);
  assert.match(result.reply, /BOQ revision 5/);
  assert.match(result.reply, /verify before quotation/i);
});

test('customer or missing project cannot create AI revisions', async () => {
  const { state, prisma, project } = createTestPrisma();
  const base = { kinds: ['bom'], priorMessages: [], existingSession: null, message: '/generate bom', prisma };
  await assert.rejects(saveAiProjectRevisions({ ...base, user: { role: 'CUSTOMER' }, projectContext: project }), (err) => err.status === 403);
  await assert.rejects(saveAiProjectRevisions({ ...base, user: { role: 'ADMIN' }, projectContext: null }), (err) => err.status === 400);
  assert.equal(state.bom.length, 0);
  assert.equal(state.audit.length, 0);
});
