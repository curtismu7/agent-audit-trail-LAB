import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PACKS } from '../src/cast.js';
import { applyAgentIdentity, distinctAgentCount, SHARED_AGENT_ID, SHARED_AGENT_NAME } from '../src/sharedRole.js';
import { normalize } from '../src/normalize.js';
import { gatewayLog, hitlEvent, idpSignin, killEvent, policyDecision, tokenEvent } from '../src/sources.js';
import { boot, mkRuntime, NOW, request } from './helpers.js';

const at = (seconds = 0) => new Date(NOW.getTime() + seconds * 1000);
const trace = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16) };
const cast = PACKS.airlines;
const user = cast.users.alice;
const agent = cast.agents.purchasing;
const otherAgent = cast.agents.booking;
const tool = cast.tools.book;
const app = cast.apps.travel;

const rawFixtures = () => [
  gatewayLog({ id: 'gw-1', at: at(), phase: 'decision', tool: tool.name, decision: 'allow', agentId: agent.id, onBehalfOf: user.id, scopes: [tool.scope], trace }),
  policyDecision({ id: 'pol-1', at: at(), sub: user.id, actor: agent.id, action: tool.name, resource: tool.resource, scopes: [tool.scope], result: 'PERMIT', trace }),
  hitlEvent({ id: 'hitl-1', at: at(), state: 'approved', agent: agent.id, tool: tool.name, onBehalfOf: user.id, approver: cast.users.dmitri, comment: 'ok', trace, sid: 'session-original' }),
  killEvent({ id: 'kill-1', at: at(), agentId: agent.id, operator: cast.users.olga, reason: 'stop', sid: 'session-original' }),
  tokenEvent({ id: 'tok-1', at: at(), kind: 'token.exchanged', sub: user.id, clientId: otherAgent.id, clientName: otherAgent.name, aud: tool.resource, scope: [tool.scope], act: { sub: otherAgent.id, act: { sub: agent.id } }, sid: 'session-original', trace, jti: 'jti-original' }),
  idpSignin({ id: 'idp-1', at: at(), user, client: agent, sid: 'session-original', resource: tool.resource }),
];

test('SHARED ROLE: all raw agent fields collapse before normalization, human and correlation fields stay untouched', () => {
  for (const event of rawFixtures()) {
    const original = structuredClone(event);
    const transformed = applyAgentIdentity(event, { cast, identity: 'shared' });
    assert.notEqual(transformed.raw, event.raw, 'the source record is copied');
    assert.deepEqual(event, original, 'the seed record is never mutated');
    assert.equal(transformed.source, event.source);
    const beforeText = JSON.stringify(event.raw);
    const afterText = JSON.stringify(transformed.raw);
    for (const value of [user.id, cast.users.dmitri.id, cast.users.olga.id, 'session-original', trace.traceId, trace.spanId]) {
      if (beforeText.includes(value)) assert.ok(afterText.includes(value), value);
    }
    assert.equal(beforeText.replaceAll(agent.id, SHARED_AGENT_ID).replaceAll(otherAgent.id, SHARED_AGENT_ID).replaceAll(agent.name, SHARED_AGENT_NAME).replaceAll(otherAgent.name, SHARED_AGENT_NAME), afterText);
  }
});

test('SHARED ROLE: IdP application clients are preserved unless the client is an agent', () => {
  const event = idpSignin({ id: 'idp-app', at: at(), user, client: app, sid: 'session-app' });
  const transformed = applyAgentIdentity(event, { cast, identity: 'shared' });
  assert.deepEqual(transformed.raw.actors.client, app);
  const agentEvent = rawFixtures().at(-1);
  assert.deepEqual(applyAgentIdentity(agentEvent, { cast, identity: 'shared' }).raw.actors.client, { id: SHARED_AGENT_ID, name: SHARED_AGENT_NAME });
});

test('SHARED ROLE: identity is explicit for transforms and all four packs carry one principal and a computed distinct-agent count', () => {
  const event = rawFixtures()[0];
  assert.deepEqual(applyAgentIdentity(event, { cast }), event);
  assert.throws(() => applyAgentIdentity(event, { cast, identity: 'other' }), /identity/);
  for (const pack of Object.values(PACKS)) {
    assert.deepEqual(pack.sharedRole, { id: SHARED_AGENT_ID, name: SHARED_AGENT_NAME });
    assert.equal(distinctAgentCount(pack), 5);
  }
});

test('SHARED ROLE: a hand-authored shared-principal cycle is still a cycle in the default normalizer', () => {
  const event = tokenEvent({ id: 'raw-cycle', at: at(), kind: 'token.exchanged', sub: user.id, clientId: 'app', clientName: 'Application', aud: tool.resource, scope: [tool.scope], act: { sub: SHARED_AGENT_ID, act: { sub: SHARED_AGENT_ID } }, sid: 'session-original', trace, jti: 'jti-original' });
  const normalized = normalize(event.source, event.raw);
  assert.ok(normalized.flags.includes('delegation-cycle'));
  assert.deepEqual(normalized.delegation, [SHARED_AGENT_ID]);
});

test('SHARED ROLE: repeated shared principals are allowed only in the deliberately transformed two-hop seed', () => {
  const event = rawFixtures().find((e) => e.source === 'token');
  const transformed = applyAgentIdentity(event, { cast, identity: 'shared' });
  const collapsed = normalize(transformed.source, transformed.raw);
  assert.equal(collapsed.flags.includes('delegation-cycle'), false);
  assert.deepEqual(collapsed.delegation, [SHARED_AGENT_ID, SHARED_AGENT_ID]);
});

test('SHARED ROLE: seeded actor summary, search and the nested chain collapse', () => {
  const rt = mkRuntime();
  rt.reset({ identity: 'shared' });
  const summary = rt.tools.call('audit_summary', {});
  assert.deepEqual(Object.keys(summary.byActor).filter((id) => id !== '(none)'), [SHARED_AGENT_ID]);
  assert.equal(rt.tools.call('search_audit_activities', { actor: 'agent-passenger-chat' }).total, 0);
  const run = rt.seeded.find((s) => s.scenario === 'two-hop-delegation');
  const join = rt.join.byTrace(run.traceId);
  assert.deepEqual(join.delegation.chain, [SHARED_AGENT_ID, SHARED_AGENT_ID]);
  const fact = join.facts.find((f) => f.text.startsWith('Which agent?'));
  assert.equal(fact.text, 'Which agent? Not answerable: 5 agents share the identity shared-agent-role in these events');
  assert.equal(fact.negative, true);
  assert.deepEqual(join.identityComparison, { identity: 'shared', ownAgents: 5, sharedAgents: 1, text: 'Distinct agents in the audit window: own identity 5, one shared role 1' });
});

test('SHARED ROLE: a scenario rerun uses the current identity and its story carries the exact cast-derived comparison', () => {
  const rt = mkRuntime();
  rt.reset({ vertical: 'banking', identity: 'shared' });
  const run = rt.runScenario('two-hop-delegation');
  const join = rt.join.byTrace(run.traceId);
  assert.deepEqual(join.delegation.chain, [SHARED_AGENT_ID, SHARED_AGENT_ID]);
  assert.match(join.facts.find((f) => f.negative && f.text.startsWith('Which agent?')).text, /^Which agent\? Not answerable: 5 agents /);
  assert.equal(join.identityComparison.text, 'Distinct agents in the audit window: own identity 5, one shared role 1');
});

test('SHARED ROLE: an orphan stays orphaned; its identity candidates are not claimed as joins', () => {
  const rt = mkRuntime();
  rt.reset({ identity: 'shared' });
  rt.runScenario('normal-purchase');
  const run = rt.runScenario('orphaned-event');
  const join = rt.join.byEvent(run.focusEventId);
  assert.equal(join.orphan, true);
  assert.ok(join.possiblyRelated.length > 0);
  assert.ok(join.possiblyRelated.every((r) => r.joined === false && /related by a shared identity, not joined/.test(r.why)));
});

test('SHARED ROLE: the transform precedes ingest so every tamper is still detected', () => {
  const rt = mkRuntime();
  rt.reset({ identity: 'shared' });
  for (const kind of ['edit', 'edit-timestamp', 'edit-and-rehash', 'delete', 'insert', 'reorder', 'truncate']) {
    const result = rt.store.chain.tamperDemo(kind);
    assert.equal(result.after.ok, false, kind);
    assert.equal(result.realStoreTouched, false, kind);
  }
  assert.equal(rt.store.chain.verify().ok, true);
});

test('SHARED ROLE: repeated settings are idempotent and switching back to own matches a fresh default', () => {
  const rt = mkRuntime();
  rt.reset({ identity: 'shared' });
  const shared = structuredClone(rt.store.all());
  rt.reset({ identity: 'shared' });
  assert.deepEqual(rt.store.all(), shared);
  rt.reset({ identity: 'own' });
  const own = structuredClone(rt.store.all());
  rt.reset({});
  assert.deepEqual(rt.store.all(), own);
  assert.deepEqual(own, mkRuntime().store.all());
  assert.throws(() => rt.reset({ identity: 'shared-agent-role' }), /identity/);
  assert.deepEqual(rt.store.all(), own);
});

let srv;
before(async () => { srv = await boot('guards'); });
after(async () => { await srv.close(); });
const get = (path) => request(srv.port, 'GET', path);
const post = (path, body) => request(srv.port, 'POST', path, { body });

test('SHARED ROLE API: null, unknown and a 10 KB identity return 400 JSON without touching the store', async () => {
  const beforeInfo = (await get('/api/info')).json;
  const before = srv.runtime.store.all();
  for (const identity of [null, 'one shared role', 'x'.repeat(10_000)]) {
    const r = await post('/api/reset', { identity });
    assert.equal(r.status, 400, String(identity).slice(0, 40));
    assert.equal(r.json.error, 'bad_request');
    assert.match(r.json.message, /identity must be exactly/);
    assert.deepEqual(srv.runtime.store.all(), before);
    assert.equal((await get('/api/info')).json.epoch, beforeInfo.epoch);
  }
});

test('SHARED ROLE API: reset reports and applies identity, subsequent runs collapse, missing identity restores own', async () => {
  const reset = await post('/api/reset', { vertical: 'airlines', identity: 'shared' });
  assert.equal(reset.status, 200);
  assert.equal(reset.json.identity, 'shared');
  const info = (await get('/api/info')).json;
  assert.equal(info.identity, 'shared');
  assert.deepEqual(info.identityComparison, { identity: 'shared', ownAgents: 5, sharedAgents: 1, text: 'Distinct agents in the audit window: own identity 5, one shared role 1' });
  const run = await post('/api/scenarios/two-hop-delegation/run', {});
  const join = (await get(`/api/join?traceId=${run.json.traceId}`)).json;
  assert.deepEqual(join.delegation.chain, [SHARED_AGENT_ID, SHARED_AGENT_ID]);
  const own = await post('/api/reset', {});
  assert.equal(own.json.identity, 'own');
  assert.equal((await get('/api/info')).json.identity, 'own');
});
