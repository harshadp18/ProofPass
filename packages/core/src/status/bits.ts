import { STATUS_BITS, STATUS_LIST_BYTES } from './constants';

function locate(bytes: Uint8Array, i: number, bits: number): { byte: number; offset: number } {
  if (!Number.isInteger(i) || i < 0) throw new RangeError('index must be a non-negative integer');
  const byte = Math.floor((i * bits) / 8);
  if (byte >= bytes.length) throw new RangeError('index out of range');
  return { byte, offset: (i * bits) % 8 };
}

/** Entry i, counted from the least significant bit of each byte (§5.7.2). */
export function getStatus(bytes: Uint8Array, i: number, bits = STATUS_BITS): number {
  const { byte, offset } = locate(bytes, i, bits);
  return (bytes[byte]! >> offset) & ((1 << bits) - 1);
}

export function setStatus(bytes: Uint8Array, i: number, v: number, bits = STATUS_BITS): void {
  const mask = (1 << bits) - 1;
  if (!Number.isInteger(v) || v < 0 || v > mask) throw new RangeError('status value out of range');
  const { byte, offset } = locate(bytes, i, bits);
  bytes[byte] = (bytes[byte]! & ~(mask << offset)) | ((v & mask) << offset);
}

export const emptyStatusList = (): Uint8Array => new Uint8Array(STATUS_LIST_BYTES);
