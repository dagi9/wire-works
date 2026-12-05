import type { WeaveProvider, WeaveProviderRequest } from './provider';
import { weaveForkRequiredProvider } from './stubProvider';
import { coreWeaveProvider } from './coreProvider';

/**
 * E28 — the registry of the weave providers.
 *
 * The registry is a **build-time** wiring point, not a document input: the
 * document never records which provider made a weave. The fork registers its
 * provider when the app starts; the core registers the built-in engine.
 *
 * With no provider registered the core answers with the stub, whose error
 * says what is missing.
 */

const providers: WeaveProvider[] = [];

/** Register a provider. The last registration answers first. */
export function registerWeaveProvider(provider: WeaveProvider): void {
  const index = providers.findIndex((candidate) => candidate.id === provider.id);
  if (index >= 0) providers.splice(index, 1);
  providers.unshift(provider);
}

/** Remove a provider by its id. */
export function unregisterWeaveProvider(id: string): boolean {
  const index = providers.findIndex((candidate) => candidate.id === id);
  if (index < 0) return false;
  providers.splice(index, 1);
  return true;
}

/** The registered providers, the one that answers first at the top. */
export function listWeaveProviders(): WeaveProvider[] {
  return [...providers];
}

/** Forget every registration — the core answers with the stub again. */
export function resetWeaveProviders(): void {
  providers.length = 0;
}

/**
 * The provider that answers a request.
 *
 * The first registered provider that knows the technique wins; with none, the
 * stub answers and says that the weave comes from the fork.
 */
export function resolveWeaveProvider(request?: WeaveProviderRequest): WeaveProvider {
  if (request) {
    for (const provider of providers) {
      if (provider.techniques.includes(request.technique)) return provider;
    }
    if (providers.length > 0) return providers[0];
  }
  return providers[0] ?? weaveForkRequiredProvider;
}

// The core ships the built-in engine, so a core build can open a document
// with a woven panel. A fork registers its own provider over this one; a
// build that wants the stub calls `resetWeaveProviders()`.
registerWeaveProvider(coreWeaveProvider);
