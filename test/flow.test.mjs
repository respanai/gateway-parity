import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPath, compareRun } from '../src/flow.mjs';

// Turn 2 echoes turn 1's tool call id back, as a real tool loop does.
const flow = {
  id: 'tools.openai.fake-loop',
  category: 'tools',
  format: 'openai.chat',
  steps: [
    { body: ({ model }) => ({ model, messages: [{ role: 'user', content: 'hi' }] }) },
    {
      body: ({ model, prev }) => {
        const call = prev[0].body.choices[0].message.tool_calls?.[0];
        if (!call) throw new Error('turn 1 returned no tool call');
        return { model, messages: [{ role: 'tool', tool_call_id: call.id, content: 'ok' }] };
      },
    },
  ],
};

const reply = (toolCall) => ({
  status: 200,
  body: { choices: [{ message: { role: 'assistant', content: null, ...(toolCall ? { tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'f', arguments: '{}' } }] } : {}) } }] },
});
const fakeSend = (first, second) => {
  let n = 0;
  return async (req) => {
    n++;
    if (n === 1) return first;
    assert.equal(req.body.messages[0].tool_call_id, 'call_1', 'turn 2 is built from this path\'s own turn 1');
    return second;
  };
};

test('a flow runs every turn and passes when both paths match', async () => {
  const final = { status: 200, body: { choices: [{ message: { role: 'assistant', content: 'done' } }] } };
  const base = await runPath(flow, 'direct', fakeSend(reply(true), final), {});
  const base2 = await runPath(flow, 'direct', fakeSend(reply(true), final), {});
  const gw = await runPath(flow, 'respan', fakeSend(reply(true), final), {});
  assert.equal(base.responses.length, 2);
  assert.equal(compareRun([base, base2], gw, flow).verdict, 'pass');
});

test('a gateway reply that cannot feed the next turn is changed', async () => {
  const final = { status: 200, body: { choices: [{ message: { content: 'done' } }] } };
  const base = await runPath(flow, 'direct', fakeSend(reply(true), final), {});
  const gw = await runPath(flow, 'respan', async () => reply(false), {});
  const r = compareRun([base, base], gw, flow);
  assert.equal(r.verdict, 'changed');
  assert.ok(r.diffs.some((d) => d.startsWith('turn 2: could not build')));
});

test('a gateway that rejects turn 2 fails, and the flow stops on errors', async () => {
  const final = { status: 200, body: { choices: [{ message: { content: 'done' } }] } };
  const base = await runPath(flow, 'direct', fakeSend(reply(true), final), {});
  const gw = await runPath(flow, 'respan', fakeSend(reply(true), { status: 400, body: { error: {} } }), {});
  const r = compareRun([base, base], gw, flow);
  assert.equal(r.verdict, 'fail');
  assert.match(r.diffs[0], /^turn 2:/);
});
