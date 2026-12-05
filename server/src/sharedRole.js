// The before/after switch: transform a raw-source clone before normalization.
export const IDENTITIES = ['own', 'shared'];
export const SHARED_AGENT_ID = 'shared-agent-role';
export const SHARED_AGENT_NAME = 'Shared agent role';
const SHARED_REPEAT = Symbol('syntheticSharedRoleRepeat');

export const permitSharedAgentRepeat = (act) => act?.[SHARED_REPEAT] === true;
const permitSharedRepeats = (act) => {
  for (let cur = act; cur && typeof cur === 'object'; cur = cur.act) if (cur.sub === SHARED_AGENT_ID) cur[SHARED_REPEAT] = true;
};

export const distinctAgentCount = (cast) => new Set(Object.values(cast.agents).map((a) => a.id)).size;
export const identityComparison = (identity, cast) => {
  const ownAgents = distinctAgentCount(cast);
  return { identity, ownAgents, sharedAgents: 1, text: `Distinct agents in the audit window: own identity ${ownAgents}, one shared role 1` };
};

export function checkIdentity(identity = 'own') {
  if (!IDENTITIES.includes(identity)) throw new Error('identity must be exactly "own" or "shared"');
  return identity;
}

// Copy only when the setting changes something; neither the raw source nor its nested act claim is mutated.
export function applyAgentIdentity(event, { cast, identity = 'own' } = {}) {
  checkIdentity(identity);
  if (identity === 'own') return event;
  const raw = structuredClone(event.raw);
  const role = { id: SHARED_AGENT_ID, name: SHARED_AGENT_NAME };
  const isAgent = (id) => Object.values(cast.agents).some((a) => a.id === id);
  const collapse = (o) => { o.id = role.id; o.name = role.name; };
  switch (event.source) {
    case 'gateway': raw.agent_id = role.id; break;
    case 'policy': raw.request.actor.id = role.id; break;
    case 'hitl': raw.request.agent = role.id; break;
    case 'killswitch': raw.target.id = role.id; break;
    case 'idp':
      if (isAgent(raw.actors?.client?.id)) collapse(raw.actors.client);
      break;
    case 'token': {
      if (isAgent(raw.client_id)) { raw.client_id = role.id; raw.client_name = role.name; }
      for (let act = raw.act; act && typeof act === 'object'; act = act.act) if (typeof act.sub === 'string') act.sub = role.id;
      permitSharedRepeats(raw.act); // In-memory only: hidden from JSON and the stored raw record.
      break;
    }
    default: throw new Error(`cannot transform source ${event.source}`);
  }
  return { ...event, raw };
}
