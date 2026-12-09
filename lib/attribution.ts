import { Attribution } from "ox/erc8021";
import { BUILDER_CODE } from "./config";

/**
 * Base Builder Code (ERC-8021). When NEXT_PUBLIC_BUILDER_CODE is set, this suffix is appended to the
 * calldata of every transaction the app sends, so onchain usage is attributed to Hold 2 Earn.
 * Extra trailing calldata is ignored by the contracts' ABI decoders, so it is safe on any call.
 * wagmi does not apply a createConfig-level suffix to connector wallets, so pass it on each write.
 */
export const DATA_SUFFIX = BUILDER_CODE ? Attribution.toDataSuffix({ codes: [BUILDER_CODE] }) : undefined;
