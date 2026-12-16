import test from 'node:test';
import assert from 'node:assert/strict';
import { callOpenAiAgent } from '../src/services/aiAgentService.js';

test('OpenAI assistant sends scoped history and runs validated project tools', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENAI_API_KEY;
  const originalModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_MODEL = 'test-model';
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = originalModel;
  });

  const requests = [];
  const project = { id: 'authorized-project', name: 'Test Project', packageTier: 'Standard', rooms: [], designs: [] };
  const prisma = {
    project: { findUnique: async ({ where }) => {
      assert.equal(where.id, project.id);
      return project;
    } },
    material: { findMany: async () => [] },
    systemSetting: { findUnique: async () => null },
    designComponent: { findMany: async () => [] }
  };
  const args = {
    systemPrompt: 'Authorized context',
    historyMessages: [{ role: 'user', content: 'Previous question' }],
    userMessage: 'Calculate the BOQ',
    projectContext: project,
    permissions: { canViewLabour: false },
    prisma
  };

  await t.test('no API key selects the existing local engine', async () => {
    delete process.env.OPENAI_API_KEY;
    assert.equal(await callOpenAiAgent(args), null);
    process.env.OPENAI_API_KEY = 'test-key';
  });

  await t.test('tool results are scoped, filtered and returned to the model', async () => {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      const body = JSON.parse(options.body);
      requests.push(body);
      if (requests.length === 1) {
        return {
          ok: true,
          json: async () => ({ choices: [{ message: {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'calculate_project_boq', arguments: '{}' } }]
          } }] })
        };
      }
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'Your project estimate is ready.' } }] }) };
    };

    const result = await callOpenAiAgent(args);
    assert.equal(result.provider, 'openai');
    assert.equal(result.model, 'test-model');
    assert.equal(result.reply, 'Your project estimate is ready.');
    assert.deepEqual(requests[0].messages, [
      { role: 'system', content: 'Authorized context' },
      { role: 'user', content: 'Previous question' },
      { role: 'user', content: 'Calculate the BOQ' }
    ]);
    assert.ok(requests[0].tools.some((tool) => tool.function.name === 'calculate_project_boq'));
    const toolMessage = requests[1].messages.at(-1);
    assert.equal(toolMessage.tool_call_id, 'call-1');
    const toolResult = JSON.parse(toolMessage.content);
    assert.equal(toolResult.projectName, project.name);
    assert.equal('labourRequirements' in toolResult, false);
    assert.match(toolResult.assumptions, /default dimensions or material rates/);
    assert.deepEqual(result.toolCalls[0].result, toolResult);
  });

  await t.test('malformed or unauthorized tool calls are rejected before execution', async () => {
    for (const [name, argument] of [['calculate_project_boq', '{"packageTier":"invalid"}'], ['unknown_tool', '{}']]) {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({ choices: [{ message: {
          tool_calls: [{ id: 'bad', type: 'function', function: { name, arguments: argument } }]
        } }] })
      });
      await assert.rejects(callOpenAiAgent(args), (err) => err.status === 502);
    }
  });

  await t.test('configured upstream failures are reported without exposing credentials', async () => {
    globalThis.fetch = async () => ({ ok: false, status: 401 });
    await assert.rejects(callOpenAiAgent(args), (err) => err.status === 502 && !err.message.includes('test-key'));
  });

  await t.test('general consultations cannot execute project tools', async () => {
    globalThis.fetch = async (_url, options) => {
      assert.equal('tools' in JSON.parse(options.body), false);
      return {
        ok: true,
        json: async () => ({ choices: [{ message: {
          tool_calls: [{ id: 'bad', type: 'function', function: { name: 'calculate_project_boq', arguments: '{}' } }]
        } }] })
      };
    };
    await assert.rejects(callOpenAiAgent({ ...args, projectContext: null }), (err) => err.status === 502);
  });

  await t.test('bounds history and forces a final answer after three tool calls', async () => {
    let requestCount = 0;
    globalThis.fetch = async (_url, options) => {
      const request = JSON.parse(options.body);
      requestCount++;
      if (requestCount === 1) {
        assert.equal(request.messages.length, 14);
        assert.equal(request.messages[1].content, 'message-8');
        return { ok: true, json: async () => ({ choices: [{ message: {
          tool_calls: [1, 2, 3].map((id) => ({
            id: `call-${id}`,
            type: 'function',
            function: { name: 'calculate_project_bom', arguments: '{}' }
          }))
        } }] }) };
      }
      assert.equal(request.tool_choice, 'none');
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'Done.' } }] }) };
    };
    const historyMessages = Array.from({ length: 20 }, (_, i) => ({ role: 'user', content: `message-${i}` }));
    const result = await callOpenAiAgent({ ...args, historyMessages });
    assert.equal(result.toolCalls.length, 3);
    assert.equal(requestCount, 2);
  });
});
