import "server-only";
import { createMerchantGateway, createMerchantState } from "./merchant-gateway";

// A single-process local session store, shared across Next route modules/HMR.
const root = globalThis as typeof globalThis & { berekaMerchantState?: ReturnType<typeof createMerchantState> };
export const merchantGateway = createMerchantGateway({ state: root.berekaMerchantState ??= createMerchantState(), config: () => ({
  mode: process.env.BEREKA_PORTAL_MODE,
  environment: process.env.BEREKA_CORE_ENVIRONMENT,
  baseUrl: process.env.BEREKA_CORE_BASE_URL,
  instanceId: process.env.BEREKA_CORE_SANDBOX_INSTANCE,
}) });
