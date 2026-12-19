import type { DuraxisDatabaseOptions } from "../../database/duraxis-database.js";
import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";
import { createClassicEngine } from "../strategies/classic/classic-engine.js";
import { createAdaptiveEngine } from "../strategies/adaptive/adaptive-engine.js";
import type { ResourceScope } from "../../resources/resource-manager.js";
import type { PhysicalCodecConstructor } from "../contracts/physical-codec.js";
import { JSONCodec } from "../codecs/json/json-codec.js";
import { SegmentedCodec } from "../codecs/segmented/segmented-codec.js";
import { BinaryCodec } from "../codecs/binary/binary-codec.js";

type PhysicalStorageFactoryOptions = Pick<
  DuraxisDatabaseOptions,
  "namespace" | "recordFormat" | "physicalStorage" | "optimizer"
> &
  Partial<Pick<DuraxisDatabaseOptions, "storage">> & {
    readonly physicalCodec?: PhysicalCodecConstructor;
  };

export function createPhysicalStorage(
  options: PhysicalStorageFactoryOptions,
  resourcesOrCodec?: ResourceScope | PhysicalCodecConstructor,
  codecClass?: PhysicalCodecConstructor,
): PhysicalStorageContext {
  const resources = typeof resourcesOrCodec === "function" ? undefined : resourcesOrCodec;
  const Codec =
    (typeof resourcesOrCodec === "function" ? resourcesOrCodec : undefined) ??
    codecClass ??
    options.physicalCodec ??
    (options.physicalStorage?.strategy === "adaptive"
      ? BinaryCodec
      : options.recordFormat === "segmented"
        ? SegmentedCodec
        : JSONCodec);
  const codec = new Codec();

  if (options.physicalStorage?.strategy === "adaptive") {
    if (options.recordFormat !== undefined)
      throw new TypeError("APSE cannot use classic recordFormat");

    if (!options.storage) throw new Error("APSE requires an explicit storage context");

    return createAdaptiveEngine(
      { ...options, storage: options.storage, physicalStorage: options.physicalStorage },
      codec,
      resources,
    );
  }

  if (options.physicalStorage && options.physicalStorage.strategy !== "classic")
    throw new TypeError("Invalid physical storage strategy");

  return createClassicEngine({ namespace: options.namespace }, codec);
}
