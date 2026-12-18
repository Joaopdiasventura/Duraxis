import { PhysicalWorkloads } from "./workload.js";
import { RecordWorkloads } from "./record-workload.js";
import { rootPolicy } from "./page-policy.js";
import { encodeValue } from "./values.js";
import { digest } from "./binary.js";
import {
  resolveOptimizerOptions,
  type OptimizerOptions,
} from "../../../query/planner/optimizer-options.js";
import type { StorageDriver } from "@duraxis/storage";
import { storageNamespace } from "../../../security/storage-namespace.js";
import {
  databaseScope,
  resourceLimits,
  type ResourceScope,
} from "../../../resources/resource-manager.js";
import { emptyManifest } from "../../../commit/metadata-models.js";
import type { PhysicalStorageContext } from "../../contracts/physical-storage-context.js";
import type { PhysicalStorageOptions } from "../../physical-storage-options.js";
import { createAdaptiveReferences } from "./references.js";
import { createAdaptiveMetadata } from "./metadata.js";
import { AdaptiveLayoutStore } from "./layout-store.js";
import { createAdaptiveRecords } from "./record-storage.js";
import { createAdaptiveIndexes } from "./adaptive-indexes.js";

export function createAdaptiveEngine(
  options: {
    namespace?: string;
    storage: StorageDriver;
    optimizer?: OptimizerOptions;
    physicalStorage: Extract<PhysicalStorageOptions, { strategy: "adaptive" }>;
  },
  scope?: ResourceScope,
): PhysicalStorageContext {
  const namespace = storageNamespace(options.namespace),
    references = createAdaptiveReferences(namespace.namespace);

  const resources = scope ?? databaseScope(resourceLimits());

  const workloads = new PhysicalWorkloads(resources);

  const recordWorkloads = new RecordWorkloads(resources);

  const decisions = new Map<string, unknown>(),
    decisionReservation = resources.reserve({});

  const optimizer = resolveOptimizerOptions(
    options.optimizer,
    options.storage.capabilities?.costProfile,
  );

  const indexOptions = structuredClone(options.physicalStorage.indexes);

  let physicalIdentity = "";

  const metadata = createAdaptiveMetadata(namespace.namespace, references, {
    snapshot: () => ({ indexes: workloads.snapshot(), records: recordWorkloads.snapshot() }),
    restore: (value) => {
      if (!value || typeof value !== "object") throw new Error("Invalid physical statistics");

      const raw = value as { indexes: unknown; records: unknown };

      if ((raw.indexes as { identity?: unknown })?.identity === physicalIdentity) {
        workloads.restore(raw.indexes);
        recordWorkloads.restore(raw.records);
      }
    },
  });

  const layouts = new AdaptiveLayoutStore(options.storage, references, resources);

  const policy = options.physicalStorage.records?.policy ?? "compact";

  if (!["compact", "grouped", "selective"].includes(policy))
    throw new TypeError("Invalid APSE record policy");

  let admission: Promise<void> | undefined;

  const physical = Object.freeze<PhysicalStorageContext["physical"]>({
    id: "adaptive-v1",
    references,
    metadata,
    captureSnapshot(manifest) {
      const roots = [["primary", manifest.primaryRoot], ...manifest.indexRoots] as const;

      const identity = Buffer.from(
        digest(
          encodeValue([
            [...(manifest.physicalLayouts ?? [])].sort(),
            [...(manifest.physicalLineages ?? [])].sort(),
            roots.map(([name, root]) => [name, root ? rootPolicy(root) : null]),
          ]),
        ),
      ).toString("hex");

      workloads.bind(identity);

      if (identity !== physicalIdentity) {
        recordWorkloads.clear();
        physicalIdentity = identity;
      }
    },
    records: createAdaptiveRecords(
      references,
      layouts,
      policy,
      (entity, fields, event) => recordWorkloads.observe(entity, fields, event),
      (entity) => recordWorkloads.workload(entity),
    ),
    indexes: createAdaptiveIndexes(
      indexOptions,
      optimizer.storageProfile,
      optimizer.objective,
      (name, decision) => {
        if (decisions.size >= 256 && !decisions.has(name))
          decisions.delete(decisions.keys().next().value!);

        decisionReservation.resize({
          workingBytes: (decisions.size + Number(!decisions.has(name))) * 4096,
        });

        decisions.set(name, decision);
      },
      "coordination",
      (name, event) => workloads.observe(name, event),
      (name) => workloads.get(name),
    ),
    diagnostics() {
      return {
        layouts: layouts.metrics(),
        recordObservations: recordWorkloads.snapshot(),
        observations: workloads.snapshot(),
        decisions: structuredClone(Object.fromEntries(decisions)),
      };
    },
    async verifyCatalog(manifest, context) {
      for (const [name, schema] of manifest.catalog) {
        const reference = manifest.physicalLayouts?.get(name);

        if (!reference || !manifest.physicalLineages?.has(name))
          throw new Error("Missing transactional layout binding");

        const layout = await layouts.load(
          reference,
          context.signal,
          context.storage,
          context.resources,
        );

        const fields = Object.entries(schema.fields ?? {});

        if (
          layout.entity !== name ||
          layout.allowAdditionalFields !== schema.allowAdditionalFields ||
          fields.length !== layout.fields.length ||
          fields.some(
            ([name, rule]) =>
              !layout.fields.some(
                (field) =>
                  field.name === name &&
                  field.type === rule.type &&
                  field.nullable === (rule.nullable === true),
              ),
          )
        )
          throw new Error("Physical layout contradicts transactional schema");
      }
    },
    admit() {
      return (admission ??= (async () => {
        const current = await options.storage.get(references.manifestKey, {
          maxBytes: metadata.maxManifestBytes,
        });

        if (current) {
          metadata.decodeControlHead(current.data);
          return;
        }

        const bytes = metadata.encodeManifest(emptyManifest());

        try {
          if (
            (
              await options.storage.put(references.manifestKey, bytes, {
                condition: { type: "if-absent" },
              })
            ).success
          )
            return;
        } catch (error) {
          const observed = await options.storage.get(references.manifestKey, {
            maxBytes: metadata.maxManifestBytes,
          });

          if (
            !observed ||
            metadata.decodeControlHead(observed.data).controlRevision !==
              metadata.decodeControlHead(bytes).controlRevision
          )
            throw error;

          return;
        }

        const observed = await options.storage.get(references.manifestKey, {
          maxBytes: metadata.maxManifestBytes,
        });

        if (!observed) throw new Error("Unresolved APSE namespace initialization");

        metadata.decodeControlHead(observed.data);
      })());
    },
    async prepareLayouts(previous, changes, recreated, signal, generation, policies, resources) {
      if (!changes.size)
        return {
          physicalLayouts: previous.physicalLayouts ?? new Map(),
          physicalLineages: previous.physicalLineages ?? new Map(),
        };

      const roots = new Map(previous.physicalLayouts);
      const lineages = new Map(previous.physicalLineages);

      for (const [name, schema] of changes) {
        signal?.throwIfAborted();

        if (schema === null) {
          roots.delete(name);
          lineages.delete(name);
        } else {
          if (!lineages.has(name) || recreated?.has(name)) lineages.set(name, generation);

          roots.set(
            name,
            (
              await layouts.prepare(
                schema,
                recreated?.has(name) ? undefined : roots.get(name),
                policies?.get(name) ??
                  (roots.has(name) && !recreated?.has(name) ? undefined : policy),
                signal,
                resources,
              )
            ).reference,
          );
        }
      }

      return { physicalLayouts: roots, physicalLineages: lineages };
    },
    close() {
      layouts.close();
      workloads.close();
      recordWorkloads.close();
      decisionReservation.release();
      if (!scope) resources.close();
    },
  });

  return Object.freeze({
    ...namespace,
    manifestKey: references.manifestKey,
    statisticsKey: references.statisticsKey,
    objectPrefix: references.objectPrefix,
    commitPrefix: references.commitPrefix,
    indexNodePrefix: references.indexNodePrefix,
    physical,
  });
}
