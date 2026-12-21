import { describe, expect, it } from "vitest";
import { DuraxisDatabase } from "../../../database/duraxis-database.js";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { PHYSICAL_COMPOSITION_CATALOG } from "../../../physical/configuration-model.js";
import { STORAGE_COST_PROFILES } from "../../../query/planner/optimizer-options.js";

describe("effective physical configuration", () => {
  it("reports the compatible CPSE JSON default as stable without changing policy", () => {
    const report = new DuraxisDatabase({
      storage: new MemoryStorageDriver(),
    }).explainConfiguration();
    expect(report).toMatchObject({
      engine: "cpse",
      codec: { id: "json-v1", formatIdentity: "cpse-json-segmented-v1", builtIn: true },
      driver: { kind: "memory", boundedReads: true },
      policies: { records: "codec-default", indexes: "classic", maintenance: "manual" },
      optimizer: { profile: null, strategy: "rule-based", objective: "balanced" },
      maturity: { status: "stable", automaticMaintenanceStatus: "unsupported" },
    });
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
