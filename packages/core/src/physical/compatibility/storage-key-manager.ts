import { legacyPhysicalContext } from "./legacy-physical-storage.js";
import type { classicReferences } from "../strategies/classic/references/reference-storage.js";

export class StorageKeyManager {
  public readonly namespace: string;
  public readonly manifestKey: string;
  public readonly statisticsKey: string;
  public readonly objectPrefix: string;
  public readonly commitPrefix: string;
  public readonly indexNodePrefix: string;
  public readonly physical;
  private readonly references: ReturnType<typeof classicReferences>;
  private readonly scope;

  public constructor(namespace = "__duraxis/v1") {
    const context = legacyPhysicalContext(namespace);

    this.namespace = context.namespace;
    this.manifestKey = context.manifestKey;
    this.statisticsKey = context.statisticsKey;
    this.objectPrefix = context.objectPrefix;
    this.commitPrefix = context.commitPrefix;
    this.indexNodePrefix = context.indexNodePrefix;
    this.physical = context.physical;
    this.scope = context;
    this.references = context.physical.references as ReturnType<typeof classicReferences>;

    Object.freeze(this);
  }

  public validateLogicalKey(key: string): void {
    this.scope.validateLogicalKey(key);
  }

  public validateIndexEntryKey(key: string): void {
    this.scope.validateIndexEntryKey(key);
  }

  public objectKey(data: Uint8Array, segmented = false): string {
    return this.references.objectKey(data, segmented);
  }

  public segmentedReference(key: string) {
    return this.references.segmentedReference(key);
  }

  public commitKey(id: string, data: Uint8Array): string {
    return this.references.commitKey(id, data);
  }

  public validateObjectKey(key: string): void {
    this.references.validateObjectKey(key);
  }

  public validateCommitKey(key: string): void {
    this.references.validateCommitKey(key);
  }

  public verifyObject(key: string, data: Uint8Array): void {
    this.references.verifyObject(key, data);
  }

  public verifyCommit(key: string, data: Uint8Array): void {
    this.references.verifyCommit(key, data);
  }

  public validateIndexNodeKey(key: string): void {
    this.references.validateIndexNodeKey(key);
  }
}
