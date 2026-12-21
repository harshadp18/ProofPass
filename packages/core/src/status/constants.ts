/** Token Status List constants (§5.7.1), pinned to draft-ietf-oauth-status-list-22 (S-PIN). */
export const STATUS_BITS = 2;
export const STATUS_LIST_SIZE = 16384;
export const STATUS_LIST_BYTES = (STATUS_LIST_SIZE * STATUS_BITS) / 8; // 4096
export const STATUS_VALID = 0;
export const STATUS_INVALID = 1;
export const STATUS_SUSPENDED = 2;
export const STATUS_LIST_TYP = 'statuslist+jwt';
export const STATUS_LIST_MEDIA_TYPE = 'application/statuslist+jwt';
export const STATUS_TOKEN_LIFETIME = 86400;
export const STATUS_TTL = 300;
