import { keccak256, toBytes } from 'viem';

/** keccak256 of the exact `iss` string (§5.10). */
export const issuerIdHash = (origin: string): `0x${string}` => keccak256(toBytes(origin));
/** keccak256 of the exact status list URI (§5.10). */
export const listIdHash = (uri: string): `0x${string}` => keccak256(toBytes(uri));
export { thumbprintBytes32, kidToBytes32 } from '../keys';
