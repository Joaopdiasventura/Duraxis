import { legacyNodeStoreContext } from "../../physical/compatibility/node-store-context.js";
import type { StorageDriver, StorageReadOptions } from "@duraxis/storage";

import { assertDigest } from "../../integrity/integrity.js";

import type { PhysicalStorageContext } from "../../physical/contracts/physical-storage-context.js";

import type { BPlusTreeNode, BPlusTreeNodeIO, NodeId } from "./bptree-node.js";

import { bindIndexStorage, indexStorage } from "../../physical/index-storage.js";

export class BPlusTreeNodeStore implements BPlusTreeNodeIO {
  private readonly references;

  public constructor(
    private readonly storage: StorageDriver,
    keys: PhysicalStorageContext,
  ) {
    keys = legacyNodeStoreContext(keys);
    bindIndexStorage(this, keys.physical.indexes);
    this.references = keys.physical.references;
  }

  public get nodePrefix(): string {
    return this.references.nodePrefix;
  }

  public validateReference(ref: NodeId): void {
    this.references.validateNodeReference(ref);
  }

  public async read(ref: NodeId, options: StorageReadOptions = {}): Promise<BPlusTreeNode> {
    this.validateReference(ref);

    const stored = await this.storage.get(ref, {
      ...options,
      maxBytes: Math.min(
        indexStorage(this).pages.maxBytes,
        options.maxBytes ?? indexStorage(this).pages.maxBytes,
      ),
    });

    if (!stored) throw new Error(`Missing B+tree node: ${ref}`);

    assertDigest(stored.data, this.references.nodeDigest(ref));

    const node = indexStorage(this).pages.decode(stored.data);

    if (node.type == "internal") for (const child of node.children) this.validateReference(child);

    return node;
  }

  public async write(node: BPlusTreeNode): Promise<NodeId> {
    const bytes = indexStorage(this).pages.encode(node);

    if (node.type == "internal") for (const child of node.children) this.validateReference(child);

    const ref = this.references.nodeReference(bytes);

    const result = await this.storage.put(ref, bytes, {
      condition: {
        type: "if-absent",
      },
    });

    if (!result.success) throw new Error("Unexpected B+tree node collision");

    return ref;
  }
}
