
import {
  type CompanionIdentityConcept,
  normalizeCompanionIdentity,
} from './companion-identity.js';

export interface RuntimeOptions {
  autotest: boolean;
  autoWave: number;
  metrics: boolean;
  e2e: boolean;
  story: boolean;
  companionIdentity: CompanionIdentityConcept;
}

export function parseRuntimeOptions(search: string): RuntimeOptions {
  const query = new URLSearchParams(search);
  const requestedWave = Number(query.get('wave') || 0);
  const autoWave = Number.isFinite(requestedWave) && requestedWave > 0
    ? Math.floor(requestedWave)
    : 0;
  const autotest = query.has('autotest');
  const companionIdentity = query.get('version') === 'old'
    ? 'incarnations'
    : normalizeCompanionIdentity(query.get('companionIdentity'));
  return {
    autotest,
    autoWave,
    metrics: autotest || query.has('metrics'),
    e2e: query.has('e2e'),
    story: query.has('story'),
    companionIdentity,
  };
}
