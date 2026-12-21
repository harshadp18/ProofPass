import type { VctId } from '../vct';

export interface PolicyDefinition {
  id: string;
  version: number;
  purpose: string;
  description: string;
  vcts: readonly VctId[];
  requiredClaims: readonly string[];
  optionalClaims: readonly string[];
  forbiddenClaims: readonly string[];
}
