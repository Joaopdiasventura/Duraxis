---
id: "getting-started-nestjs"
title: "NestJS application"
description: "Inject repositories and execute native queries inside service transactions."
category: "getting-started"
audience: ["developers", "architects"]
slug: "/docs/getting-started/nestjs"
order: 5
packages: ["@duraxis/core"]
keywords: ["duraxis", "getting-started"]
related: ["getting-started-introduction", "getting-started-installation"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# NestJS application

Inject repositories and execute native queries inside service transactions. This complete example uses a fresh Memory driver and closes its owned resources.

## Install and run

```bash
npm install @duraxis/core @duraxis/orm @duraxis/nestjs @duraxis/storage-memory @nestjs/common @nestjs/core reflect-metadata rxjs
npm install --save-dev typescript @types/node
```

Use the [TypeScript settings](installation.md), save the following as `src/main.ts`, compile with `npx tsc` and run `node dist/main.js`. For a generated project, start with `npx --package @duraxis/cli@latest duraxis init` and select this adoption path.

```ts
import "reflect-metadata";
import assert from "node:assert/strict";
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Column, Entity, PrimaryColumn, Repository } from "@duraxis/orm";
import { DuraxisModule, InjectDuraxisRepository, Transactional } from "@duraxis/nestjs";
import { MemoryStorageDriver } from "@duraxis/storage-memory";

@Entity("users")
class User {
  @PrimaryColumn({ type: "string" }) id!: string;
  @Column({ type: "string", required: true }) email!: string;
}
@Injectable()
class UsersService {
  constructor(@InjectDuraxisRepository(User) private readonly users: Repository<User>) {}
  @Transactional()
  async register() {
    await this.users.insert({ id: "user-1", email: "user@example.com" });
    return this.users.createQueryBuilder().count("*", "count").getRawOne();
  }
}
@Module({
  imports: [
    DuraxisModule.forRoot({
      driver: () => new MemoryStorageDriver(),
      entities: [User],
      schema: { mode: "create" },
    }),
    DuraxisModule.forFeature([User]),
  ],
  providers: [UsersService],
})
class ApplicationModule {}
const app = await NestFactory.createApplicationContext(ApplicationModule, {
  logger: false,
  abortOnError: false,
});
app.enableShutdownHooks();
try {
  assert.equal((await app.get(UsersService).register())?.count, 1);
  console.log("NestJS example passed");
} finally {
  await app.close();
}
```

The same [executable source](../examples/nestjs.ts) is compiled and run during documentation example validation. Memory data is scoped to this application. For persistence use the [Disk application](../guides/disk-applications.md) or [S3 deployment](../guides/s3-deployment.md).

## Extend the application

[Repositories](../orm/repositories.md), [indexes](../fundamentals/indexes.md), [relationships](../orm/relationships.md), [queries](../queries/query-builder.md) and [migrations](../migrations/workflow.md) build on these definitions. Validate transport input, handle [transaction errors](../transactions/error-handling.md) and preserve [lifecycle ownership](../operations/lifecycle.md).
