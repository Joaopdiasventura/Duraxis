import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { expect, it, vi } from "vitest";
import { DuraxisModule, getDuraxisDatabaseToken, withDuraxisBootstrap } from "../index.js";
import { DuraxisConnectionRegistry } from "../duraxis.registry.js";

it("closes a created connection when an unrelated provider prevents Nest bootstrap", async () => {
  const storage = Object.assign(new MemoryStorageDriver(), { close: async () => {} });
  const close = vi.fn(async () => {});
  storage.close = close;
  const original = new Error("unrelated provider failed");
  await expect(
    withDuraxisBootstrap(() =>
      Test.createTestingModule({
        imports: [DuraxisModule.forRoot({ driver: () => storage, entities: [] })],
        providers: [
          {
            provide: "broken",
            inject: [getDuraxisDatabaseToken()],
            useFactory: () => {
              throw original;
            },
          },
        ],
      }).compile(),
    ),
  ).rejects.toBe(original);
  expect(close).toHaveBeenCalledTimes(1);
});

it("drains partial initialization and closes connections even if another provider fails first", async () => {
  const storage = Object.assign(new MemoryStorageDriver(), { close: async () => {} });
  const close = vi.fn(async () => {});
  storage.close = close;
  const registry = new DuraxisConnectionRegistry();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = new Error("bootstrap failed");
  let pending!: Promise<unknown>;
  const result = withDuraxisBootstrap(async () => {
    pending = registry.create("partial", {
      driver: async () => {
        await gate;
        return storage;
      },
      entities: [],
    });
    void pending.catch(() => undefined);
    throw original;
  });
  release();
  await expect(result).rejects.toBe(original);
  await expect(pending).rejects.toThrow("bootstrap already failed");
  expect(close).toHaveBeenCalledTimes(1);
});

it("preserves the original bootstrap error together with a storage cleanup failure", async () => {
  const storage = Object.assign(new MemoryStorageDriver(), { close: async () => {} });
  const cleanup = new Error("cleanup failed");
  storage.close = async () => {
    throw cleanup;
  };
  const original = new Error("listen failed");
  try {
    await withDuraxisBootstrap(async () => {
      await new DuraxisConnectionRegistry().create("default", {
        driver: () => storage,
        entities: [],
      });
      throw original;
    });
    expect.unreachable();
  } catch (cause) {
    expect(cause).toBeInstanceOf(AggregateError);
    expect((cause as AggregateError).errors).toEqual([original, cleanup]);
  }
});

it("allows repeated shutdown and a watch-style fresh application using the same storage", async () => {
  const storage = Object.assign(new MemoryStorageDriver(), { close: async () => {} });
  const close = vi.fn(async () => {});
  storage.close = close;
  for (let iteration = 0; iteration < 2; iteration++) {
    const module = await withDuraxisBootstrap(() =>
      Test.createTestingModule({
        imports: [DuraxisModule.forRoot({ driver: storage, closeStorage: true, entities: [] })],
      }).compile(),
    );
    await module.init();
    await module.close();
    await module.close();
  }
  expect(close).toHaveBeenCalledTimes(2);
});
