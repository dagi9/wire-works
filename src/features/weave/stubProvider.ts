import type { WeaveProvider, WeaveProviderRequest, WeaveRebuildRequest } from './provider';
import { WeaveProviderError } from './provider';

/**
 * E28 — the stub provider.
 *
 * The core ships this stub: a build without the weave fork answers with a
 * clear error instead of a crash or an empty panel. The message says what is
 * missing and where the fork plugs in.
 */
export const WEAVE_FORK_REQUIRED_MESSAGE =
  'This build has no weave engine — the weaving comes from the weave fork. Install the fork, or re-base it against src/features/weave/provider.ts and register it with registerWeaveProvider().';

export const weaveForkRequiredProvider: WeaveProvider = {
  id: 'stub',
  label: 'No weave engine in this build',
  techniques: [],
  generate(_request: WeaveProviderRequest): never {
    throw new WeaveProviderError('stub', WEAVE_FORK_REQUIRED_MESSAGE);
  },
  rebuild(_request: WeaveRebuildRequest): never {
    throw new WeaveProviderError('stub', WEAVE_FORK_REQUIRED_MESSAGE);
  }
};
