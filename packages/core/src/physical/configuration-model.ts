import type { StorageDriver } from "@duraxis/storage";
import type { PhysicalCodec } from "./contracts/physical-codec.js";
import type { PhysicalStorageOptions } from "./physical-storage-options.js";
import type { OptimizerProfile } from "../query/planner/optimizer-options.js";

export type PhysicalEngineName = "cpse" | "apse";
export type PhysicalDriverName = "memory" | "disk" | "s3" | "custom";
export type ConfigurationMaturity = "stable" | "experimental" | "unsupported";
export type BuiltInCodecName = "json" | "segmented" | "binary";

export interface PhysicalCompositionCatalogEntry {
  readonly engine: PhysicalEngineName;
  readonly codec: BuiltInCodecName;
  readonly driver: Exclude<PhysicalDriverName, "custom">;
  readonly maturity: ConfigurationMaturity;
  readonly reason: string;
  readonly recordPolicies: readonly string[];
  readonly indexPolicies: readonly string[];
  readonly maintenanceModes: readonly ("manual" | "automatic")[];
}

const drivers = ["memory", "disk", "s3"] as const;
const codecNames = ["json", "segmented", "binary"] as const;

/** Built-in composition maturity source of truth. Test conformance does not imply performance qualification. */
const cpseEntries: PhysicalCompositionCatalogEntry[] = codecNames.flatMap((codec) =>
    drivers.map((driver) => ({
      engine: "cpse" as const,
      codec,
      driver,
      maturity: codec === "json" ? ("stable" as const) : ("experimental" as const),
      reason:
        codec === "json"
          ? "Stable CPSE JSON composition; the default engine, codec and persisted bytes are preserved."
          : `${codec} is supported by conformance tests but has narrower persisted-format compatibility than CPSE JSON.`,
      recordPolicies: ["codec-default"],
      indexPolicies: ["classic"],
      maintenanceModes: ["manual"] as const,
    })),
  ),
  apseEntries: PhysicalCompositionCatalogEntry[] = codecNames.flatMap((codec) =>
    drivers.map((driver) => ({
      engine: "apse" as const,
      codec,
      driver,
      maturity: "experimental" as const,
      reason:
        "APSE fixed physical policies remain experimental because the required fixed-policy qualification envelope is incomplete.",
      recordPolicies: ["compact", "grouped", "selective"],
      indexPolicies: ["fixed", "adaptive"],
      maintenanceModes: ["manual", "automatic"] as const,
    })),
  );

export const PHYSICAL_COMPOSITION_CATALOG: readonly PhysicalCompositionCatalogEntry[] =
  Object.freeze(
    [...cpseEntries, ...apseEntries].map((entry) =>
      Object.freeze({
        ...entry,
        recordPolicies: Object.freeze([...entry.recordPolicies]),
        indexPolicies: Object.freeze([...entry.indexPolicies]),
        maintenanceModes: Object.freeze([...entry.maintenanceModes]),
      }),
    ),
  );

export interface PhysicalCompositionMaturityInput {
  readonly engine: PhysicalEngineName;
  readonly codecName: string;
  readonly driverName: PhysicalDriverName;
  /** Omitted or custom provenance never qualifies for a built-in catalog row. */
  readonly codecProvenance?: BuiltInCodecName | "custom";
  readonly driverProvenance?: Exclude<PhysicalDriverName, "custom"> | "custom";
  readonly recordPolicy: string;
  readonly indexPolicy: string;
  readonly maintenanceMode: "manual" | "automatic";
}

export interface PhysicalCompositionMaturity {
  readonly status: ConfigurationMaturity;
  readonly reason: string;
  readonly fixedPolicyStatus: ConfigurationMaturity;
  readonly automaticMaintenanceStatus: ConfigurationMaturity;
}

export function physicalCompositionMaturity(
  input: PhysicalCompositionMaturityInput,
): PhysicalCompositionMaturity {
  const entry =
    input.codecProvenance === input.codecName &&
    input.driverProvenance === input.driverName &&
    input.codecProvenance !== "custom" &&
    input.driverProvenance !== "custom"
      ? PHYSICAL_COMPOSITION_CATALOG.find(
          (candidate) =>
            candidate.engine === input.engine &&
            candidate.codec === input.codecName &&
            candidate.driver === input.driverName,
        )
      : undefined;
  if (!entry)
    return Object.freeze({
      status: "experimental",
      reason:
        input.codecProvenance === "custom" || input.codecProvenance === undefined
          ? "This codec's built-in provenance was not established; the composition is experimental."
          : input.driverProvenance === "custom" || input.driverProvenance === undefined
            ? "This driver's built-in provenance was not established; the composition is experimental."
            : "This built-in codec and driver composition has not been independently qualified.",
      fixedPolicyStatus: "experimental",
      automaticMaintenanceStatus: "experimental",
    });
  if (
    !entry.recordPolicies.includes(input.recordPolicy) ||
    !entry.indexPolicies.includes(input.indexPolicy) ||
    !entry.maintenanceModes.includes(input.maintenanceMode)
  )
    return Object.freeze({
      status: "unsupported",
      reason: "The selected physical policy is not supported by this engine composition.",
      fixedPolicyStatus: "unsupported",
      automaticMaintenanceStatus: "unsupported",
    });
  if (input.engine === "apse")
    return Object.freeze({
      status: "experimental",
      reason:
        input.maintenanceMode === "automatic"
          ? "APSE fixed policies and automatic maintenance are experimental; automatic-maintenance qualification gates remain open."
          : entry.reason,
      fixedPolicyStatus: "experimental",
      automaticMaintenanceStatus: "experimental",
    });
  return Object.freeze({
    status: entry.maturity,
    reason: entry.reason,
    fixedPolicyStatus: entry.maturity,
    automaticMaintenanceStatus: "unsupported",
  });
}

export interface EffectivePhysicalConfiguration {
  readonly engine: PhysicalEngineName;
  readonly codec: {
    readonly id: string;
    readonly formatIdentity: string;
    readonly builtIn: boolean;
  };
  readonly driver: {
    readonly kind: PhysicalDriverName;
    readonly boundedReads: boolean;
    readonly authenticatedRanges: boolean;
    readonly rangeReadMode: "available" | "complete-record-fallback";
    readonly singleRuntime: boolean;
    readonly costProfile: "memory" | "disk" | "s3" | "custom";
  };
  readonly policies: {
    readonly records: string;
    readonly indexes: string;
    readonly maintenance: "manual" | "automatic";
  };
  readonly optimizer: {
    readonly profile: OptimizerProfile | null;
    readonly strategy: string;
    readonly objective: string;
    readonly storageProfile: string;
  };
  readonly maturity: PhysicalCompositionMaturity;
  readonly resolution: readonly string[];
}

export function describePhysicalConfiguration(
  codec: PhysicalCodec,
  storage: StorageDriver,
  physicalStorage: PhysicalStorageOptions | undefined,
  selection: {
    readonly codecSource: string;
    readonly codecProvenance: BuiltInCodecName | "custom";
    readonly driverProvenance: PhysicalDriverName;
  },
  optimizer: {
    readonly profile?: OptimizerProfile;
    readonly strategy: string;
    readonly objective: string;
    readonly storageProfileName: string;
    readonly storageProfileFallback: boolean;
  },
): EffectivePhysicalConfiguration {
  const engine: PhysicalEngineName = physicalStorage?.strategy === "adaptive" ? "apse" : "cpse",
    codecName = selection.codecProvenance === "custom" ? undefined : selection.codecProvenance,
    capabilities = storage.capabilities,
    driverKind = selection.driverProvenance,
    records =
      engine === "cpse"
        ? "codec-default"
        : ((physicalStorage as Extract<PhysicalStorageOptions, { strategy: "adaptive" }>).records
            ?.policy ?? "compact"),
    indexes =
      engine === "cpse"
        ? "classic"
        : ((physicalStorage as Extract<PhysicalStorageOptions, { strategy: "adaptive" }>).indexes
            ?.policy ?? "fixed"),
    maintenance =
      engine === "apse"
        ? ((physicalStorage as Extract<PhysicalStorageOptions, { strategy: "adaptive" }>)
            .maintenance?.mode ?? "manual")
        : "manual",
    maturity = physicalCompositionMaturity({
      engine,
      codecName: codecName ?? codec.formatIdentity,
      driverName: driverKind,
      codecProvenance: selection.codecProvenance,
      driverProvenance: selection.driverProvenance,
      recordPolicy: records,
      indexPolicy: indexes,
      maintenanceMode: maintenance,
    });
  return Object.freeze({
    engine,
    codec: Object.freeze({
      id: codec.id,
      formatIdentity: codec.formatIdentity,
      builtIn: selection.codecProvenance !== "custom",
    }),
    driver: Object.freeze({
      kind: driverKind,
      boundedReads: capabilities?.boundedReads === true,
      authenticatedRanges: capabilities?.authenticatedRanges === true,
      rangeReadMode:
        storage.getRange && capabilities?.authenticatedRanges === true
          ? "available"
          : "complete-record-fallback",
      singleRuntime: capabilities?.singleRuntime === true,
      costProfile: capabilities?.costProfile ?? "custom",
    }),
    policies: Object.freeze({ records, indexes, maintenance }),
    optimizer: Object.freeze({
      profile: optimizer.profile ?? null,
      strategy: optimizer.strategy,
      objective: optimizer.objective,
      storageProfile: optimizer.storageProfileName,
    }),
    maturity,
    resolution: Object.freeze([
      physicalStorage === undefined
        ? "No engine was configured; CPSE was selected."
        : engine === "apse"
          ? "The explicitly selected APSE engine is active."
          : "The explicitly selected CPSE engine is active.",
      selection.codecSource,
      codecName === undefined
        ? "The codec was not selected by a built-in factory name; it is custom and experimental."
        : `Built-in ${codecName} codec was selected by its registered factory name.`,
      selection.driverProvenance === "custom"
        ? "The driver has no trusted built-in provenance; it is custom and experimental."
        : `The official ${selection.driverProvenance} driver integration established its provenance.`,
      capabilities?.boundedReads === true
        ? "The storage driver satisfies Core's bounded-read requirement."
        : "The storage driver does not satisfy Core's bounded-read requirement.",
      storage.getRange && capabilities?.authenticatedRanges === true
        ? "Authenticated range reads are available when a codec and record representation support them."
        : "Authenticated range reads are unavailable; selective projections use complete-record reads when the codec permits that fallback.",
      optimizer.storageProfileFallback
        ? "The driver has no optimizer cost profile; Core's existing disk-profile fallback is active."
        : `The ${optimizer.storageProfileName} optimizer storage profile is active.`,
      optimizer.profile
        ? `The ${optimizer.profile} optimizer profile resolves to strategy=${optimizer.strategy} and objective=${optimizer.objective}; explicit optimizer fields override profile defaults.`
        : `The existing optimizer configuration resolves to strategy=${optimizer.strategy} and objective=${optimizer.objective}.`,
    ]),
  });
}

export function isBuiltInCodecName(value: string): value is BuiltInCodecName {
  return (codecNames as readonly string[]).includes(value);
}
