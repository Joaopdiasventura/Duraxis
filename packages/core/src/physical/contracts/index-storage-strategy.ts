import type { BPlusTreeNode, EncodedKey, EncodedValue } from "../../indexes/bptree/bptree-node.js";
import type { BPlusTreeOptions } from "../../indexes/bptree/bptree-node.js";

export interface IndexPageCodec {
  readonly maxBytes: number;
  encode(node: BPlusTreeNode): Uint8Array;
  decode(bytes: Uint8Array): BPlusTreeNode;
  measure(node: BPlusTreeNode): number;
  cloneForStaging(node: BPlusTreeNode): BPlusTreeNode;
  /** Optional owned binary key/value representation for the selected page codec. */
  encodeKey?(key: Uint8Array): Uint8Array;
  decodeKey?(key: EncodedKey): Uint8Array;
  encodeValue?(value: Uint8Array): Uint8Array;
  decodeValue?(value: EncodedValue): Uint8Array;
}

export interface IndexPagePolicy {
  readonly leafBytes?: number;
  readonly internalBytes?: number;
  readonly targetOccupancy?: number;
  readonly maxKeys: number;
  readonly maxNodeBytes: number;
}

export interface IndexStorageStrategy {
  validateNodePolicy?(reference: string, node: BPlusTreeNode): void;
  withPolicy?(policy: IndexPagePolicy): IndexStorageStrategy;
  planReorganization?(
    root: string,
    candidate: IndexPagePolicy,
    workload: {
      entries: number;
      entryBytes: number;
      maintenanceBytes: number;
      elapsedMs: number;
      maxBytes: number;
      horizon: number;
      horizonMonths?: number;
    },
  ): { approved: boolean; policy: IndexPagePolicy; reason: string };
  observe?(event: {
    readonly pointReads?: number;
    readonly rangeRows?: number;
    readonly writes?: number;
    readonly entryBytes?: number;
    readonly cacheHit?: boolean;
    readonly pageReads?: number;
    readonly readBytes?: number;
    readonly keyBytes?: number;
    readonly valueBytes?: number;
  }): void;
  forRoot?(root: string | null, entryBytes?: number): IndexStorageStrategy;
  forIndex?(name: string): IndexStorageStrategy;
  readonly pages: IndexPageCodec;
  resolvePagePolicy(options?: BPlusTreeOptions): IndexPagePolicy;
}
