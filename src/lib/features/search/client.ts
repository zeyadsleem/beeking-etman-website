import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { searchContract } from "./contract";

// oRPC's fetch link constructs `new URL(url)` — a relative path throws
// "Invalid URL" in the browser and suggestions silently never load.
const link = new RPCLink({
  url: `${globalThis.location?.origin ?? "http://localhost"}/api/rpc`,
});

export const searchClient: ContractRouterClient<typeof searchContract> = createORPCClient(link);
