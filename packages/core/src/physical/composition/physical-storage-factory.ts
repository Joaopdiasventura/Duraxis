import type { DuraxisDatabaseOptions } from "../../database/duraxis-database.js";
import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";
import { createClassicEngine } from "../strategies/classic/classic-engine.js";
import { createAdaptiveEngine } from "../strategies/adaptive/adaptive-engine.js";
import type { ResourceScope } from "../../resources/resource-manager.js";
import type { PhysicalCodec } from "../contracts/physical-codec.js";
import type { PhysicalCodecSelection } from "./physical-codec-selection.js";
import { JSONCodec } from "../codecs/json/json-codec.js";
import { SegmentedCodec } from "../codecs/segmented/segmented-codec.js";
import { BinaryCodec } from "../codecs/binary/binary-codec.js";

type PhysicalStorageFactoryOptions = Pick<
  DuraxisDatabaseOptions,
  "namespace" | "recordFormat" | "physicalStorage" | "optimizer" | "physicalCodec"
> &
  Partial<Pick<DuraxisDatabaseOptions, "storage">>;

const builtInCodecs = { json: JSONCodec, segmented: SegmentedCodec, binary: BinaryCodec } as const;

export function createPhysicalStorage(
  options: PhysicalStorageFactoryOptions,
  resourcesOrCodec?: ResourceScope | PhysicalCodecSelection,
  codecClass?: PhysicalCodecSelection,
): PhysicalStorageContext {
  const resources = typeof resourcesOrCodec === "object" ? resourcesOrCodec : undefined,
    explicitArgument = typeof resourcesOrCodec === "object" ? undefined : resourcesOrCodec,
    explicitSelection = explicitArgument ?? codecClass ?? options.physicalCodec;

  if (explicitSelection !== undefined && options.recordFormat !== undefined)
    throw new TypeError("physicalCodec and recordFormat cannot be configured together");

  const selected =
    explicitSelection ??
    (options.recordFormat === "segmented"
      ? "segmented"
      : options.recordFormat === "json"
        ? "json"
        : options.physicalStorage?.strategy === "adaptive"
          ? "binary"
          : "json");
  const Codec = typeof selected === "string" ? builtInCodecs[selected] : selected;
  if (typeof Codec !== "function") throw new TypeError("Invalid physical codec selection");
  const codec: PhysicalCodec = new Codec();
  validateCodec(codec);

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

  return createClassicEngine(
    { namespace: options.namespace, storage: options.storage, resources },
    codec,
  );
}

function validateCodec(codec: PhysicalCodec): void {
  if (
    !codec ||
    typeof codec !== "object" ||
    typeof codec.id !== "string" ||
    !codec.id.trim() ||
    typeof codec.formatIdentity !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(codec.formatIdentity) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(codec.id) ||
    !codec.records ||
    !codec.pages ||
    !codec.metadata ||
    !codec.references ||
    typeof codec.records.encode !== "function" ||
    typeof codec.records.decode !== "function" ||
    typeof codec.records.decodeFields !== "function" ||
    typeof codec.records.encodeDetailed !== "function" ||
    typeof codec.records.planStorageRead !== "function" ||
    typeof codec.records.verifyReference !== "function" ||
    typeof codec.records.capabilities !== "function" ||
    typeof codec.pages.encode !== "function" ||
    typeof codec.pages.decode !== "function" ||
    !Number.isSafeInteger(codec.pages.maxBytes) ||
    codec.pages.maxBytes < 1 ||
    typeof codec.metadata.encode !== "function" ||
    typeof codec.metadata.decode !== "function" ||
    typeof codec.metadata.validate !== "function" ||
    !Number.isSafeInteger(codec.metadata.maxBytes) ||
    codec.metadata.maxBytes < 1 ||
    typeof codec.references.encode !== "function" ||
    typeof codec.references.decode !== "function" ||
    !codec.references.objectSuffix ||
    (codec.references.objectSuffix.kind !== "unsupported" &&
      (codec.references.objectSuffix.kind !== "supported" ||
        typeof codec.references.objectSuffix.create !== "function" ||
        typeof codec.references.objectSuffix.parse !== "function" ||
        typeof codec.references.objectSuffix.verify !== "function"))
  )
    throw new TypeError("Physical codec does not implement the required codec contracts");
}
