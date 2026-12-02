import { describe, it, expect, expectTypeOf } from "vitest";
import { DuraxisDatabase } from "@duraxis/core";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import {
  Entity,
  PrimaryColumn,
  Column,
  Index,
  ManyToOne,
  OneToMany,
  DuraxisORM,
  count,
  countDistinct,
  sum,
  avg,
  min,
  max,
} from "../index.js";

@Entity("aggregate_diagrams")
class Diagram {
  @PrimaryColumn({ type: "string" }) id!: string;
  @OneToMany(() => Comment, (comment) => comment.diagram) comments?: Comment[];
}
@Entity("aggregate_comments")
@Index("diagram_node_value", [
  { property: "diagramId", order: "ASC" },
  { property: "nodeId", order: "DESC" },
  { property: "value", order: "ASC" },
])
class Comment {
  @PrimaryColumn({ type: "string" }) id!: string;
  @Column({ type: "string", required: true }) diagramId!: string;
  @Column({ type: "string", required: true }) nodeId!: string;
  @Column({ type: "number", required: true, nullable: true }) value!: number | null;
  @ManyToOne(() => Diagram, { foreignKey: "diagramId" }) diagram?: Diagram;
}
async function fixture() {
  const database = new DuraxisDatabase({ storage: new MemoryStorageDriver() }),
    orm = new DuraxisORM({ database, entities: [Diagram, Comment], schema: { mode: "create" } });
  await orm.initialize();
  await orm.transaction(async (manager) => {
    for (const id of ["d1", "d2"]) await manager.getRepository(Diagram).insert({ id });
    for (const [id, nodeId, value] of [
      ["c1", "a", 2],
      ["c2", "a", 4],
      ["c3", "b", null],
    ] as const)
      await manager.getRepository(Comment).insert({ id, diagramId: "d1", nodeId, value });
  });
  return { database, orm, repository: orm.getRepository(Comment) };
}

describe("typed ORM aggregation", () => {
  it("infers selected aliases, composes raw expressions and never hydrates entities", async () => {
    const { database, orm, repository } = await fixture();
    try {
      const base = repository.createQueryBuilder("comment").where("comment.diagramId", "eq", "d1");
      const aggregate = base
        .select("comment.nodeId", "nodeId")
        .addSelect(count(), "count")
        .addSelect(sum("comment.value"), "total")
        .addSelect(avg("comment.value"), "mean")
        .addSelect(min("comment.value"), "low")
        .addSelect(max("comment.value"), "high")
        .addSelect(countDistinct("comment.value"), "distinct")
        .groupBy("comment.nodeId");
      const rows = await aggregate
        .having("count", "gte", 1)
        .andHaving("nodeId", "ne", "z")
        .orHaving("count", "gt", 10)
        .orderBy("nodeId", "ASC")
        .getRawMany();
      expectTypeOf(rows[0]!.nodeId).toEqualTypeOf<string>();
      expectTypeOf(rows[0]!.count).toEqualTypeOf<number>();
      expectTypeOf(rows[0]!.total).toEqualTypeOf<number | null>();
      expect(rows).toEqual([
        { nodeId: "a", count: 2, total: 6, mean: 3, low: 2, high: 4, distinct: 2 },
        { nodeId: "b", count: 1, total: null, mean: null, low: null, high: null, distinct: 0 },
      ]);
      expect(rows[0]).not.toBeInstanceOf(Comment);
      expect((await aggregate.orderBy("count", "DESC").getRawOne())?.count).toBe(2);
      const streamed = [];
      for await (const row of aggregate.orderBy("nodeId", "ASC").streamRaw()) streamed.push(row);
      expect(streamed).toEqual(rows);
      expect(await base.getCount()).toBe(3);
      expect(base.toLogicalQuery().aggregation).toBeUndefined();
      await expect(aggregate.getMany()).rejects.toThrow("hydrate");
      expect(() => aggregate.delete()).toThrow("mutations");
      await expect(aggregate.cursor("bad").getRawMany()).rejects.toThrow("cursors");
      if (false) {
        // @ts-expect-error field does not exist
        base.select("comment.missing", "bad");
        // @ts-expect-error SUM requires numbers
        base.select(sum("comment.nodeId"), "bad");
        // @ts-expect-error expression field does not exist
        base.select(count("comment.missing"), "bad");
        // @ts-expect-error aggregate alias does not exist
        aggregate.having("missing", "gt", 1);
        // @ts-expect-error invalid aggregate value
        aggregate.having("count", "eq", "text");
        // @ts-expect-error duplicate alias
        aggregate.addSelect(count(), "count");
        // @ts-expect-error order must refer to a selected raw alias
        aggregate.orderBy("comment.id", "ASC");
      }
    } finally {
      await orm.close();
      await database.close();
    }
  });
  it("counts multiplied join rows while entity getCount counts distinct roots", async () => {
    const { database, orm } = await fixture();
    try {
      const base = orm
        .getRepository(Diagram)
        .createQueryBuilder("diagram")
        .leftJoin("diagram.comments", "comment");
      expect(await base.getCount()).toBe(2);
      expect(await base.where("comment.id", "eq", null).select(count(), "n").getRawOne()).toEqual({
        n: 1,
      });
      const raw = base
        .select("diagram.id", "diagramId")
        .addSelect(count(), "rows")
        .addSelect(count("comment.id"), "comments")
        .addSelect(sum("comment.value"), "total")
        .groupBy("diagram.id")
        .orderBy("diagramId", "ASC");
      expect(await raw.getRawMany()).toEqual([
        { diagramId: "d1", rows: 3, comments: 3, total: 6 },
        { diagramId: "d2", rows: 1, comments: 0, total: null },
      ]);
      expect((await raw.explain()).plan.aggregation?.indexOnly).toBe(true);
      const multiplied = base.leftJoin("diagram.comments", "copy").select(count(), "n");
      expect(await multiplied.getRawOne()).toEqual({ n: 10 });
      const nested = base
        .leftJoin("comment.diagram", "owner")
        .select(count("owner.id"), "n")
        .addSelect(countDistinct("owner.id"), "distinct");
      expect(await nested.getRawOne()).toEqual({ n: 3, distinct: 1 });
      const nullable = base.select("comment.id", "commentId").getRawMany();
      expectTypeOf<Awaited<typeof nullable>[number]["commentId"]>().toEqualTypeOf<string | null>();
      expect(
        await orm
          .getRepository(Diagram)
          .createQueryBuilder("diagram")
          .innerJoin("diagram.comments", "comment")
          .getCount(),
      ).toBe(1);
      await orm.transaction(async (manager) => {
        await manager
          .getRepository(Comment)
          .insert({ id: "pending", diagramId: "d2", nodeId: "n", value: 7 });
        const row = await manager
          .getRepository(Comment)
          .createQueryBuilder("comment")
          .select(count(), "n")
          .getRawOne();
        expect(row?.n).toBe(4);
      });
    } finally {
      await orm.close();
      await database.close();
    }
  });
});
