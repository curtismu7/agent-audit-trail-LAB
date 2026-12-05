// Runtime: the seeded store plus the tools and the join over it. In-memory only; Reset rebuilds everything.
import crypto from 'node:crypto';
import { DEFAULT_VERTICAL, PACKS, castFor } from './cast.js';
import { createJoin } from './join.js';
import { createRng } from './rng.js';
import { SCENARIOS, describeScenario, runScenario as run, seedAll } from './scenarios.js';
import { createStore } from './store.js';
import { createTools } from './tools.js';

export const DEFAULT_SEED = 20261021;

export const VERTICALS = Object.keys(PACKS);

export function createRuntime({ now = () => new Date(), seed = DEFAULT_SEED, vertical = DEFAULT_VERTICAL } = {}) {
  if (!castFor(vertical)) throw new Error(`unknown vertical pack: ${String(vertical).slice(0, 40)}`);
  const rt = { mode: 'mock', epoch: 0, seed, vertical, identity: 'own' };
  let rng;
  function build() {
    rng = createRng(seed);
    rt.store = createStore({ now, key: crypto.randomBytes(32) });
    rt.seeded = seedAll(rt.store, { rng, now: now(), cast: castFor(rt.vertical), identity: rt.identity });
    rt.tools = createTools(rt.store.view); // read-only view only
    rt.join = createJoin(rt.store.view, { cast: castFor(rt.vertical), identity: rt.identity });
    rt.epoch += 1;
  }
  build();
  rt.runScenario = (id) => run(rt.store, id, { rng, cast: castFor(rt.vertical), identity: rt.identity, start: new Date(now().getTime() - 60_000) });
  rt.scenarios = () => SCENARIOS.map((s) => describeScenario(s, castFor(rt.vertical)));
  // Reset rebuilds the seeded store. Optional vertical and identity settings apply to every scenario run that follows.
  rt.reset = ({ vertical: next, identity = 'own' } = {}) => {
    if (next !== undefined && !castFor(next)) throw new Error('unknown vertical pack');
    if (!['own', 'shared'].includes(identity)) throw new Error('identity must be exactly "own" or "shared"');
    const discarded = rt.store.chain.head;
    if (next !== undefined) rt.vertical = next;
    rt.identity = identity;
    build();
    return { epoch: rt.epoch, vertical: rt.vertical, identity: rt.identity, discardedHeadHash: discarded.hash, discardedLength: discarded.seq };
  };
  rt.close = async () => {};
  return rt;
}
