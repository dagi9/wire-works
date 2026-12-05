/**
 * E28 — the weave boundary.
 *
 * The core of the app knows the **contract** of a weave, not the algorithm:
 * `weave.generate` asks a provider for a woven object, and the provider that
 * answers is the one that is registered.
 *
 * - `provider.ts` — the contract. This is the re-base point of the fork.
 * - `registry.ts` — the wiring: which provider answers.
 * - `stubProvider.ts` — what the core answers with when no engine is there.
 * - `coreProvider.ts` — the built-in engine, behind the contract.
 * - `engine/` — the algorithm itself, quarantined in one folder.
 *
 * The document model (`WeaveObject`) stays in `src/domain/objects.ts`: a
 * document with a woven panel has to open in the core and in the fork.
 */
export type {
  WeaveProvider,
  WeaveProviderRequest,
  WeaveProviderResult,
  WeaveRebuildRequest,
  WeavePanelRequest,
  WeaveSource,
  WeaveTechnique
} from './provider';
export { WeaveProviderError } from './provider';
export {
  registerWeaveProvider,
  unregisterWeaveProvider,
  listWeaveProviders,
  resetWeaveProviders,
  resolveWeaveProvider
} from './registry';
export { weaveForkRequiredProvider, WEAVE_FORK_REQUIRED_MESSAGE } from './stubProvider';
export { coreWeaveProvider } from './coreProvider';
