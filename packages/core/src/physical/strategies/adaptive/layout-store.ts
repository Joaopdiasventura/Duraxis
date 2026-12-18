import type { StorageDriver } from "@duraxis/storage";
import type { CollectionDefinition } from "../../../catalog/collection-schema-model.js";
import { normalizeCollection } from "../../../catalog/collection-schema-model.js";
import { estimateBytes, type ResourceScope } from "../../../resources/resource-manager.js";
import { authenticate, bounded, digest } from "./binary.js";
import {
  compileLayout,
  decodeLayout,
  encodeLayout,
  layoutIdentity,
  type EntityLayout,
} from "./layout.js";
import type { createAdaptiveReferences } from "./references.js";

export class AdaptiveLayoutStore {
  private hits = 0;
  private misses = 0;
  private closed = false;
  private cacheBytes = 0;
  private readonly cache = new Map<string, { layout: EntityLayout; bytes: number }>();
  private readonly reservation;
  private readonly maximumCacheBytes: number;
  private readonly maximumLayoutBytes: number;

  public constructor(
    private readonly storage: StorageDriver,
    private readonly references: ReturnType<typeof createAdaptiveReferences>,
    private readonly resources: ResourceScope,
    options: { cacheBytes?: number; layoutBytes?: number } = {},
  ) {
    this.maximumCacheBytes = bounded(options.cacheBytes ?? 4 * 1024 * 1024);
    this.maximumLayoutBytes = bounded(options.layoutBytes ?? 1024 * 1024);

    if (!this.maximumLayoutBytes) throw new Error("Invalid APSE layout read limit");

    this.reservation = resources.reserve({});
  }

  public metrics() {
    return {
      hits: this.hits,
      misses: this.misses,
      entries: this.cache.size,
      bytes: this.cacheBytes,
    };
  }

  public close(): void {
    this.closed = true;
    this.cache.clear();
    this.cacheBytes = 0;
    this.reservation.release();
  }

  private remember(reference: string, layout: EntityLayout): void {
    const bytes = estimateBytes(layout) + reference.length * 2 + 128;

    if (bytes > this.maximumCacheBytes || this.cache.has(reference)) return;

    while (this.cacheBytes + bytes > this.maximumCacheBytes) {
      const oldest = this.cache.keys().next().value!;
      this.cacheBytes -= this.cache.get(oldest)!.bytes;
      this.cache.delete(oldest);
    }

    this.reservation.resize({ workingBytes: this.cacheBytes });
    this.reservation.resize({ workingBytes: this.cacheBytes + bytes });

    this.cache.set(reference, { layout, bytes });
    this.cacheBytes += bytes;
  }

  public async load(
    reference: string,
    signal?: AbortSignal,
    source = this.storage,
    resources = this.resources,
  ): Promise<EntityLayout> {
    this.active(signal);

    const identity = this.references.validateLayoutKey(reference),
      cached = this.cache.get(reference);

    if (cached) {
      this.hits = Math.min(Number.MAX_SAFE_INTEGER, this.hits + 1);
      this.cache.delete(reference);
      this.cache.set(reference, cached);

      return cached.layout;
    }

    this.misses = Math.min(Number.MAX_SAFE_INTEGER, this.misses + 1);

    const lease = resources.reserve({
      pendingOperations: 1,
      workingBytes: this.maximumLayoutBytes * 2,
    });

    try {
      const stored = await source.get(reference, {
        maxBytes: this.maximumLayoutBytes,
        signal,
      });

      this.active(signal);

      if (!stored) throw new Error("Missing APSE entity layout");

      lease.resize({ pendingOperations: 1, workingBytes: stored.data.length * 8 });

      authenticate(stored.data, Buffer.from(identity, "hex"));

      const layout = decodeLayout(stored.data);

      this.remember(reference, layout);

      return layout;
    } finally {
      lease.release();
    }
  }

  public async prepare(
    schema: CollectionDefinition,
    previousReference?: string,
    policy?: EntityLayout["recordPolicy"],
    signal?: AbortSignal,
    resources = this.resources,
  ): Promise<{ reference: string; layout: EntityLayout }> {
    this.active(signal);

    const normalized = normalizeCollection(schema),
      previous = previousReference
        ? await this.load(previousReference, signal, this.storage, resources)
        : undefined;

    if (previous && previous.entity !== normalized.name)
      throw new Error("APSE entity layout binding mismatch");

    const rules = Object.entries(normalized.fields ?? {});
    const previousFields = previous
      ? new Map(previous.fields.map((field) => [field.name, field]))
      : undefined;

    const unchanged =
      previous &&
      previous.allowAdditionalFields === normalized.allowAdditionalFields &&
      (!policy || policy === previous.recordPolicy) &&
      previous.fields.length === rules.length &&
      rules.every(([name, rule]) => {
        const field = previousFields!.get(name);

        return (
          field !== undefined &&
          field.type === rule.type &&
          field.nullable === (rule.nullable === true)
        );
      });

    if (unchanged) return { reference: previousReference!, layout: previous };

    const lease = resources.reserve({
      pendingOperations: 1,
      workingBytes: this.maximumLayoutBytes * 8,
    });

    try {
      const layout = compileLayout(normalized, previous, policy),
        bytes = encodeLayout(layout),
        reference = this.references.layoutKey(layoutIdentity(layout));

      bounded(bytes.length, this.maximumLayoutBytes);

      lease.resize({ pendingOperations: 1, workingBytes: bytes.length * 8 });

      this.active(signal);

      let verifyExisting = false;

      try {
        verifyExisting = !(
          await this.storage.put(reference, bytes, { condition: { type: "if-absent" } })
        ).success;
      } catch (error) {
        let stored;

        try {
          stored = await this.storage.get(reference, { maxBytes: this.maximumLayoutBytes, signal });
        } catch {
          throw error;
        }

        if (!stored || !Buffer.from(stored.data).equals(bytes)) throw error;
      }

      if (verifyExisting) {
        const stored = await this.storage.get(reference, {
          maxBytes: this.maximumLayoutBytes,
          signal,
        });

        if (!stored || !Buffer.from(stored.data).equals(bytes))
          throw new Error("APSE immutable layout collision");

        authenticate(stored.data, digest(bytes));
      }

      this.active(signal);
      this.remember(reference, layout);

      return { reference, layout };
    } finally {
      lease.release();
    }
  }

  public async prepareCatalog(
    before: ReadonlyMap<string, string>,
    beforeCatalog: ReadonlyMap<string, CollectionDefinition>,
    afterCatalog: ReadonlyMap<string, CollectionDefinition>,
    options: {
      recreated?: ReadonlySet<string>;
      policy?: EntityLayout["recordPolicy"];
      signal?: AbortSignal;
    } = {},
  ): Promise<ReadonlyMap<string, string>> {
    this.active(options.signal);

    for (const name of beforeCatalog.keys())
      if (!before.has(name)) throw new Error("Missing APSE published layout binding");

    for (const name of before.keys())
      if (!beforeCatalog.has(name)) throw new Error("Undeclared APSE published layout binding");

    const next = new Map<string, string>();

    for (const [name, schema] of afterCatalog) {
      if (name !== schema.name) throw new Error("APSE collection catalog name mismatch");

      const previous =
        beforeCatalog.has(name) && !options.recreated?.has(name) ? before.get(name) : undefined;

      const prepared = await this.prepare(schema, previous, options.policy, options.signal);

      next.set(name, prepared.reference);
    }

    return next;
  }

  private active(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (this.closed) throw new Error("APSE layout store closed");
  }
}
