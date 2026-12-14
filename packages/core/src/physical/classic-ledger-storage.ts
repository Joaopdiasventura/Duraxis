export type IdempotencyLedger = Record<string, { id: string; expires: number }>;

export function decodeIdempotency(bytes: Uint8Array): IdempotencyLedger {
  return JSON.parse(new TextDecoder().decode(bytes)) as IdempotencyLedger;
}

export function encodeIdempotency(ledger: IdempotencyLedger): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(ledger));
}

export function decodeSequences(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
