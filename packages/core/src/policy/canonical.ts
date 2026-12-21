import { sha256HexUtf8 } from '../hash';
import type { PolicyDefinition } from './types';

/** JSON with keys sorted ascending at every level, arrays in order, no whitespace (§5.11). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('non-finite number');
    if (value === undefined) throw new Error('undefined is not JSON');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

/** The hashed subset of a policy, with `vcts` sorted ascending (§9.8). */
export function policyHashInput(p: PolicyDefinition) {
  return {
    id: p.id,
    version: p.version,
    purpose: p.purpose,
    vcts: [...p.vcts].sort(),
    requiredClaims: [...p.requiredClaims],
    optionalClaims: [...p.optionalClaims],
    forbiddenClaims: [...p.forbiddenClaims],
  };
}

export const policyHash = (p: PolicyDefinition): Promise<string> =>
  sha256HexUtf8(canonicalJson(policyHashInput(p)));
