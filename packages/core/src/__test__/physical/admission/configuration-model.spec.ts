import { describe, expect, it } from "vitest";
import { DuraxisDatabase } from "../../../database/duraxis-database.js";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { builtInStorageDriverName } from "@duraxis/storage/internal/driver-provenance";
import { JSONCodec } from "../../../physical/codecs/json/json-codec.js";
import { SegmentedCodec } from "../../../physical/codecs/segmented/segmented-codec.js";
import { BinaryCodec } from "../../../physical/codecs/binary/binary-codec.js";
import {
  PHYSICAL_COMPOSITION_CATALOG,
  physicalCompositionMaturity,
} from "../../../physical/configuration-model.js";
import { STORAGE_COST_PROFILES } from "../../../query/planner/optimizer-options.js";

describe("effective physical configuration", () => {
  it("reports the compatible CPSE JSON default as stable without changing policy", () => {
    const storage = new MemoryStorageDriver();
    const report = new DuraxisDatabase({
      storage,
    }).explainConfiguration();
    expect(builtInStorageDriverName(storage)).toBe("memory");
    expect(report).toMatchObject({
      engine: "cpse",
      codec: { id: "json-v1", formatIdentity: "cpse-json-segmented-v1", builtIn: true },
      driver: { kind: "memory", boundedReads: true },
      policies: { records: "codec-default", indexes: "classic", maintenance: "manual" },
      optimizer: { profile: null, strategy: "rule-based", objective: "balanced" },
      maturity: { status: "stable", automaticMaintenanceStatus: "unsupported" },
    });
  });

  it.each(["memory", "disk", "s3"] as const)(
    "does not treat a custom driver advertising %s cost as built-in provenance",
    (costProfile) => {
      const official = new MemoryStorageDriver(),
        custom = Object.create(official) as MemoryStorageDriver;
      Object.defineProperty(custom, "capabilities", {
        value: Object.freeze({ ...official.capabilities, costProfile }),
      });
      const report = new DuraxisDatabase({ storage: custom }).explainConfiguration();
      expect(report.driver).toMatchObject({ kind: "custom", costProfile });
      expect(report.optimizer.storageProfile).toBe(costProfile);
      expect(report.maturity).toMatchObject({ status: "experimental" });
    },
  );

  it.each([
    [JSONCodec, "json-v1"],
    [SegmentedCodec, "segmented-v1"],
    [BinaryCodec, "binary-v1"],
  ] as const)("does not treat codec identity %s as built-in selection provenance", (Codec, id) => {
    const report = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
      physicalCodec: Codec,
    }).explainConfiguration();
    expect(report.codec).toMatchObject({ id, builtIn: false });
    expect(report.maturity.status).toBe("experimental");
  });

  it.each([
    ["balanced", "balanced"],
    ["latency", "latency"],
    ["throughput", "throughput"],
    ["memory", "memory"],
  ] as const)("resolves the %s profile through the existing objective", (profile, objective) => {
    const database = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
      optimizer: { profile },
    });
    expect(database.explainConfiguration().optimizer).toMatchObject({
      profile,
      strategy: "cost-based",
      objective,
      storageProfile: "memory",
    });
  });

  it("accepts valid advanced overrides and requires prices for the storage-cost profile", () => {
    const override = new DuraxisDatabase({
        storage: new MemoryStorageDriver(),
        optimizer: { profile: "latency", strategy: "rule-based", objective: "memory" },
      }).explainConfiguration(),
      priceProfile = {
        ...STORAGE_COST_PROFILES.memory,
        requestPriceUsd: 0.001,
        writeRequestPriceUsd: 0.001,
        transferPricePerGbUsd: 0.01,
        monetaryUnitUsd: 0.01,
      };
    expect(override.optimizer).toMatchObject({
      profile: "latency",
      strategy: "rule-based",
      objective: "memory",
    });
    expect(
      () =>
        new DuraxisDatabase({
          storage: new MemoryStorageDriver(),
          optimizer: { profile: "storage-cost" },
        }),
    ).toThrow(/Monetary optimization requires configured request\/transfer prices/);
    expect(
      new DuraxisDatabase({
        storage: new MemoryStorageDriver(),
        optimizer: { profile: "storage-cost", storageProfile: priceProfile },
      }).explainConfiguration().optimizer,
    ).toMatchObject({
      profile: "storage-cost",
      objective: "monetary-cost",
      storageProfile: "custom",
    });
  });

  it("keeps every APSE policy and automatic mode experimental in the shared catalog", () => {
    const database = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
      physicalStorage: {
        strategy: "adaptive",
        records: { policy: "selective" },
        indexes: { policy: "adaptive" },
        maintenance: { mode: "automatic" },
      },
    });
    expect(database.explainConfiguration()).toMatchObject({
      engine: "apse",
      policies: { records: "selective", indexes: "adaptive", maintenance: "automatic" },
      maturity: {
        status: "experimental",
        fixedPolicyStatus: "experimental",
        automaticMaintenanceStatus: "experimental",
      },
    });
    expect(
      PHYSICAL_COMPOSITION_CATALOG.filter(
        ({ engine, maintenanceModes }) =>
          engine === "apse" && maintenanceModes.includes("automatic"),
      ).every(({ maturity }) => maturity === "experimental"),
    ).toBe(true);
    const fixed = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
      physicalStorage: { strategy: "adaptive" },
    }).explainConfiguration();
    expect(fixed.maturity).toMatchObject({
      status: "experimental",
      fixedPolicyStatus: "experimental",
      automaticMaintenanceStatus: "experimental",
    });
  });

  it("reports the resolved built-in Binary identity and exact fixed manual APSE policies", () => {
    const report = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
      physicalCodec: "binary",
      physicalStorage: {
        strategy: "adaptive",
        records: { policy: "compact" },
        indexes: { policy: "fixed", leafBytes: 4096, internalBytes: 4096 },
        maintenance: { mode: "manual" },
      },
    }).explainConfiguration();
    expect(report).toMatchObject({
      engine: "apse",
      codec: { id: "binary-v1", formatIdentity: "binary-v1", builtIn: true },
      driver: { kind: "memory" },
      policies: {
        records: "compact",
        indexes: "fixed",
        indexPages: {
          minBytes: 4096,
          targetBytes: 16384,
          maxBytes: 262144,
          leafBytes: 4096,
          internalBytes: 4096,
        },
        maintenance: "manual",
      },
      maturity: { status: "experimental", fixedPolicyStatus: "experimental" },
    });
  });

  it("tracks APSE maturity per exact policy profile and leaves other policies experimental", () => {
    const candidate = PHYSICAL_COMPOSITION_CATALOG.find(
      (entry) => entry.engine === "apse" && entry.codec === "binary" && entry.driver === "memory",
    );
    expect(candidate?.policyProfiles).toContainEqual(
      expect.objectContaining({
        records: "compact",
        indexes: "fixed",
        maintenance: "manual",
        indexPages: { leafBytes: 4096, internalBytes: 4096 },
        status: "experimental",
      }),
    );
    const exact = physicalCompositionMaturity({
        engine: "apse",
        codecName: "binary",
        codecProvenance: "binary",
        driverName: "memory",
        driverProvenance: "memory",
        recordPolicy: "compact",
        indexPolicy: "fixed",
        maintenanceMode: "manual",
        indexPageBytes: { leafBytes: 4096, internalBytes: 4096 },
      }),
      otherPageSize = physicalCompositionMaturity({
        engine: "apse",
        codecName: "binary",
        codecProvenance: "binary",
        driverName: "memory",
        driverProvenance: "memory",
        recordPolicy: "compact",
        indexPolicy: "fixed",
        maintenanceMode: "manual",
        indexPageBytes: { leafBytes: 16384, internalBytes: 16384 },
      });
    expect(exact.reason).toContain("exact Compact/Fixed 4 KiB/manual");
    expect(otherPageSize.reason).not.toContain("exact Compact/Fixed 4 KiB/manual");
    expect(candidate?.policyProfiles).toContainEqual(
      expect.objectContaining({
        records: "grouped",
        indexes: "adaptive",
        maintenance: "manual",
        status: "experimental",
      }),
    );
    const unsupported = physicalCompositionMaturity({
      engine: "apse",
      codecName: "binary",
      codecProvenance: "binary",
      driverName: "memory",
      driverProvenance: "memory",
      recordPolicy: "compact",
      indexPolicy: "adaptive",
      maintenanceMode: "automatic",
    });
    expect(unsupported).toMatchObject({
      status: "experimental",
      fixedPolicyStatus: "experimental",
      automaticMaintenanceStatus: "experimental",
    });
    expect(
      physicalCompositionMaturity({
        engine: "apse",
        codecName: "binary",
        codecProvenance: "binary",
        driverName: "memory",
        driverProvenance: "memory",
        recordPolicy: "unknown",
        indexPolicy: "fixed",
        maintenanceMode: "manual",
      }).status,
    ).toBe("unsupported");
  });

  it("reports a safe complete-record fallback when authenticated ranges are unavailable", () => {
    const storage = new MemoryStorageDriver(),
      withoutRanges = new Proxy(storage, {
        get(target, property, receiver) {
          if (property === "getRange") return undefined;
          return Reflect.get(target, property, receiver);
        },
      });
    const report = new DuraxisDatabase({
      storage: withoutRanges,
      physicalCodec: "segmented",
    }).explainConfiguration();
    expect(report.driver).toMatchObject({
      authenticatedRanges: true,
      rangeReadMode: "complete-record-fallback",
    });
    expect(report.resolution.some((reason) => reason.includes("complete-record reads"))).toBe(true);
  });

  it("rejects unknown codec and engine values with actionable errors", () => {
    expect(
      () =>
        new DuraxisDatabase({
          storage: new MemoryStorageDriver(),
          physicalCodec: "constructor" as never,
        }),
    ).toThrow(/Unsupported physical codec constructor/);
    expect(
      () =>
        new DuraxisDatabase({
          storage: new MemoryStorageDriver(),
          physicalStorage: { strategy: "third-party" } as never,
        }),
    ).toThrow("Invalid physical storage strategy");
  });
});
