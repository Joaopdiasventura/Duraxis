import { readFile } from "node:fs/promises";
import { inspectStaticConfig, staticDriverInfo } from "../init/static-config.js";
import { verifyOfflineRecovery, type DuraxisDatabaseOptions } from "@duraxis/core";
import type { ParsedCommand } from "../registry/argument-parser.js";
import type { CLIIO } from "../cli.js";
import { loadConfig } from "../config.js";

type Storage = DuraxisDatabaseOptions["storage"];
interface Administrator {
  inspect(): Promise<{ state: string; namespace: string; version: string }>;
  validate(options: {
    expectedVersion: string;
    signal?: AbortSignal;
    validate: (storage: Storage) => Promise<void>;
  }): Promise<void>;
  recover(options: {
    expectedVersion: string;
    signal?: AbortSignal;
    confirmOffline: boolean;
    validate: (storage: Storage) => Promise<void>;
  }): Promise<void>;
  close(): Promise<void>;
}

export async function administerOwnership(parsed: ParsedCommand, io: CLIIO): Promise<unknown> {
  const { values, definition } = parsed;
  const recovery = definition.name === "ownership:recover";
  if (recovery && values["dry-run"] && (values["yes"] || values["confirm-offline"]))
    throw new Error("Dry-run does not accept mutation confirmation flags");
  if (
    recovery &&
    !values["dry-run"] &&
    (!values["expected-version"] || !values["confirm-offline"] || !values.yes)
  )
    throw new Error(
      "Recovery requires --expected-version, --confirm-offline and --yes. Confirm the previous runtime is stopped, isolated, prevented from restarting and has no outstanding writes.",
    );
  io.signal?.throwIfAborted();
  let storage: Storage | undefined;
  let admin: Administrator | undefined;
  let failure: unknown;
  try {
    const { config, path } = await loadConfig(
      io.cwd ?? process.cwd(),
      values.config,
      values.database,
    );
    let driverKind: string | undefined;
    try {
      const inspected = inspectStaticConfig(await readFile(path, "utf8"), path, true);
      const selected = inspected.connections.get(values.database ?? inspected.defaultConnection);
      if (selected) driverKind = staticDriverInfo(inspected, selected).driver;
    } catch {
      /* Unresolved factories must not run: they might acquire unsupported storage. */
    }
    if (driverKind !== "s3")
      throw Object.assign(new Error("Only stable S3 supports ownership administration"), {
        code: "UNSUPPORTED_DRIVER",
      });
    io.signal?.throwIfAborted();
    storage = await config.createStorage!();
    io.signal?.throwIfAborted();
    if (
      !("ownershipRecovery" in storage) ||
      typeof storage.ownershipRecovery !== "function" ||
      storage.capabilities?.costProfile !== "s3"
    )
      throw Object.assign(new Error("Only stable S3 supports ownership administration"), {
        code: "UNSUPPORTED_DRIVER",
      });
    admin = storage.ownershipRecovery() as Administrator;
    const observed = await admin.inspect();
    io.signal?.throwIfAborted();
    if (!recovery)
      return {
        ...observed,
        warning:
          "State and age do not establish abandonment. Offline isolation and storage quiescence are mandatory before recovery.",
      };
    const expectedVersion = values["expected-version"] ?? observed.version;
    const options = {
      expectedVersion,
      signal: io.signal,
      validate: async (reader: Storage) => {
        io.signal?.throwIfAborted();
        await verifyOfflineRecovery(reader, config.databaseOptions, io.signal);
        io.signal?.throwIfAborted();
      },
    };
    if (values["dry-run"]) {
      await admin.validate(options);
      return {
        ...observed,
        dryRun: true,
        validated: true,
        warning:
          "Read-only validation does not establish isolation or quiescence. Preserve a coherent backup before recovery.",
      };
    }
    io.signal?.throwIfAborted();
    await admin.recover({ ...options, confirmOffline: true });
    return { state: "released", namespace: observed.namespace, recovered: true };
  } catch (cause) {
    failure = cause;
    // Configuration and provider errors may contain credentials. Keep diagnostics bounded.
    const candidate =
      cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    const code =
      typeof candidate === "string" &&
      [
        "OWNERSHIP_CONFLICT",
        "CORRUPTION",
        "OUTCOME_UNKNOWN",
        "ACCESS_DENIED",
        "RESOURCE_LIMIT",
        "UNAVAILABLE",
        "TIMEOUT",
        "CLOSED",
        "UNSUPPORTED_DRIVER",
      ].includes(candidate)
        ? candidate
        : "COMMAND_FAILED";
    throw Object.assign(
      new Error(
        code === "UNSUPPORTED_DRIVER"
          ? "Ownership administration requires a directly configured S3 driver factory. Memory, Disk, custom and unresolved factories are unsupported; inspect ownership again and review configuration."
          : `Offline ownership administration failed (${code}); inspect ownership again. Do not retry an ambiguous mutation without establishing quiescence and verifying integrity. Use namespace reconstruction if verification fails.`,
        { cause },
      ),
      { code },
    );
  } finally {
    const results = await Promise.allSettled([admin?.close(), storage?.close?.()]);
    const cleanup = results.flatMap((result) =>
      result.status === "rejected" ? [result.reason] : [],
    );
    if (cleanup.length) {
      const cause = failure === undefined ? cleanup : [failure, ...cleanup];
      throw Object.assign(
        new Error(
          "Ownership administration cleanup failed; inspect storage health before retrying",
          { cause: new AggregateError(cause, "Administration and cleanup failed") },
        ),
        { code: "CLEANUP_FAILED" },
      );
    }
  }
}
