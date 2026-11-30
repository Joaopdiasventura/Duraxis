import { afterEach, describe, expect, it } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { DuraxisDatabase, TransactionConcurrency } from "@duraxis/core";
import {
  Column,
  Entity,
  Index,
  PrimaryColumn,
  DuraxisORM,
  ChunkedMutationError,
  MultipleRecordsFoundError,
} from "../index.js";
@Entity("mutation_items")
class Item {
  @PrimaryColumn({ type: "number" }) id!: number;
  @Index({ unique: true }) @Column({ type: "string", name: "email_address" }) email!: string;
  @Index() @Column({ type: "number" }) group!: number;
  @Column({ type: "string" }) note!: string;
}
const opened: DuraxisORM[] = [];
afterEach(async () => {
  for (const orm of opened.splice(0)) await orm.close();
});
async function fixture() {
  const database = new DuraxisDatabase({ storage: new MemoryStorageDriver() });
  const orm = new DuraxisORM({ database, entities: [Item], schema: { mode: "create" } });
  await orm.initialize();
  opened.push(orm);
  await orm.transaction(async (manager) => {
    const repo = manager.getRepository(Item);
    for (let id = 0; id < 10; id++)
      await repo.insert({ id, email: `email${id}`, group: id % 2, note: "old" });
  });
  return { orm, database, repo: orm.getRepository(Item) };
}
describe("ORM mutation integration", () => {
  it("maps predicates and changes, returns hydrated post-update and pre-delete entities", async () => {
    const { repo } = await fixture();
    const updated = await repo.updateOne(
      { email: "email1" },
      { note: "updated" },
      { returning: "entities" },
    );
    expect(updated.entities[0]).toBeInstanceOf(Item);
    expect(updated.entities[0]).toMatchObject({ id: 1, email: "email1", note: "updated" });
    const deleted = await repo.deleteOne({ email: "email1" }, { returning: "entities" });
    expect(deleted.entities[0]?.note).toBe("updated");
    await expect(repo.deleteOne({ group: 0 })).rejects.toBeInstanceOf(MultipleRecordsFoundError);
    expect(await repo.count()).toBe(9);
  });
  it("executes specialized immutable builders and explains without writing", async () => {
    const { repo, database } = await fixture();
    const base = repo.createQueryBuilder().update({ note: "new" });
    const builder = base.where("email", "eq", "email1");
    const before = database.getMetrics();
    expect(await builder.explain()).toMatchObject({
      operation: "update",
      accessPolicy: "require-index",
      accessPath: "unique-index-lookup",
      fullCollectionScan: false,
    });
    expect(database.getMetrics().transactionsCommitted).toBe(before.transactionsCommitted);
    expect(await builder.execute()).toMatchObject({ modifiedCount: 1 });
    await expect(base.execute()).rejects.toThrow();
    expect(() => repo.createQueryBuilder().limit(1).delete()).toThrow();
    expect(
      await repo.createQueryBuilder().delete().where("id", "in", [2, 3]).execute(),
    ).toMatchObject({ deletedCount: 2 });
  });
  it("streams chunks with deterministic duplicate semantics and reports committed progress", async () => {
    const { repo } = await fixture();
    let consumed = 0,
      closed = false;
    async function* operations() {
      try {
        for (let id = 0; id < 6; id++) {
          consumed++;
          yield { id, changes: { note: `chunk${id}` } };
        }
        throw new Error("stream failed");
      } finally {
        closed = true;
      }
    }
    try {
      await repo.updateBatch(operations(), { mode: "chunked", batchSize: 2 });
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(ChunkedMutationError);
      expect(error).toMatchObject({
        committedChunks: 3,
        committedOperations: 6,
        committedResult: { modifiedCount: 6 },
      });
    }
    expect(consumed).toBe(6);
    expect(closed).toBe(true);
    expect((await repo.findById(5))?.note).toBe("chunk5");
    expect(
      await repo.updateBatch(
        [
          { id: 0, changes: { note: "first" } },
          { id: 0, changes: { note: "second" } },
        ],
        { mode: "chunked", batchSize: 1 },
      ),
    ).toMatchObject({ modifiedCount: 2 });
    expect((await repo.findById(0))?.note).toBe("second");
  });
  it("rejects chunking inside a transaction and supports pessimistic batches", async () => {
    const { orm, repo } = await fixture();
    await expect(
      orm.transaction((manager) =>
        manager.getRepository(Item).deleteByIds([1], { mode: "chunked" }),
      ),
    ).rejects.toThrow("inside a transaction");
    await orm.transaction(
      async (manager) => {
        const scoped = manager.getRepository(Item);
        expect(
          await scoped.updateBatch([
            { id: 1, changes: { note: "locked" } },
            { where: { email: "email2" }, changes: { note: "locked2" } },
          ]),
        ).toMatchObject({ modifiedCount: 2 });
      },
      { concurrency: TransactionConcurrency.PESSIMISTIC_WRITE },
    );
    expect((await repo.findById(2))?.note).toBe("locked2");
  });
});

it("cancels a chunk stream during database shutdown and preserves committed progress", async () => {
  const { repo, database } = await fixture();
  let waiting!: () => void;
  const nextPending = new Promise<void>((resolve) => {
    waiting = resolve;
  });
  let closed = false;
  const input: AsyncIterable<{ id: number; changes: { note: string } }> = {
    [Symbol.asyncIterator]() {
      let index = 0;
      return {
        async next() {
          if (index++ === 0)
            return { done: false as const, value: { id: 0, changes: { note: "committed" } } };
          waiting();
          return new Promise<IteratorResult<{ id: number; changes: { note: string } }>>(() => {});
        },
        async return() {
          closed = true;
          return { done: true as const, value: undefined };
        },
      };
    },
  };
  const mutation = repo.updateBatch(input, { mode: "chunked", batchSize: 1 });
  const rejection = expect(mutation).rejects.toMatchObject({
    committedChunks: 1,
    committedOperations: 1,
    committedResult: { modifiedCount: 1 },
  });
  await nextPending;
  await database.close();
  await rejection;
  expect(closed).toBe(true);
});
