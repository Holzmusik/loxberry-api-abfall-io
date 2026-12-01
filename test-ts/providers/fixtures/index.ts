import type { ContractFixture } from "../contract-harness.js";

/**
 * Recorded upstream answers per provider id. Every registered provider MUST have at least one
 * fixture that walks to a complete address (enforced by provider-contract.spec.ts).
 * Use public example addresses only.
 */
export const CONTRACT_FIXTURES: Record<string, ContractFixture[]> = {};
