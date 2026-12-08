import type { ObjectId } from '../../domain/ids';
import type { WeaveObject } from '../../domain/objects';
import type { WeaveDraft } from './engine/draft/types';
import type { WeaveOverrides, WeaveRecipe, WeaveRecipeParams } from './engine/recipe';

/**
 * E28 — the weave provider contract.
 *
 * The weaving is the part of the app that is going to live in its own fork.
 * The core keeps the **contract** and the document model; the fork keeps the
 * **algorithm**. Nothing in the core calls the solver directly any more:
 * `weave.generate` asks a provider for a woven object, and the provider that
 * answers is the one that is registered.
 *
 * This file is the re-base point of the fork. It must not import the engine
 * at runtime — only the types, so that the fork can implement the contract
 * without carrying the core's algorithm with it.
 */

/** The techniques a provider can build. */
export type WeaveTechnique = 'weave' | 'shape' | 'cord' | 'whip';

/** Where the interlacement comes from. */
export type WeaveSource =
  | { kind: 'library'; patternId: string }
  | { kind: 'draft'; draft: WeaveDraft }
  | { kind: 'random'; seed: number };

/** The flat panel of the first generator (version 1). */
export interface WeavePanelRequest {
  widthMm: number;
  heightMm: number;
  warpCount: number;
  weftCount: number;
  wireDiameterMm: number;
  pattern: 'plain' | 'twill2';
}

/** What the core asks a provider for. */
export interface WeaveProviderRequest {
  /** The id the woven object gets. */
  weaveId: ObjectId;
  /** The name the maker gave the piece. */
  name?: string;
  /** The generator: 1 is the old flat panel, 2 is the engine. */
  version: 1 | 2;
  /** The technique: a woven panel, a twisted cord or a whip-stitch. */
  technique: WeaveTechnique;
  /** Where the interlacement comes from (version 2). */
  source?: WeaveSource;
  /** The recipe parameters (version 2). */
  params?: WeaveRecipeParams;
  /** The flat panel (version 1). */
  panel?: WeavePanelRequest;
}

/** What a provider answers. */
export interface WeaveProviderResult {
  /** The woven object the provider built. */
  object: WeaveObject;
  /** The name of the object. */
  name: string;
}

/** What the core asks a provider for when the maker changes the piece. */
export interface WeaveRebuildRequest {
  /** The woven object as it is in the document. */
  object: WeaveObject;
  /** The recipe with the new parameters. */
  recipe: WeaveRecipe;
  /** The hand-made changes on top of the recipe. */
  overrides: WeaveOverrides;
}

/**
 * A provider of woven panels.
 *
 * The fork implements this interface; the core registers the implementation
 * at start-up. The core ships a stub that answers with a clear error, so a
 * build without the fork says what is missing instead of failing silently.
 */
export interface WeaveProvider {
  /** The id of the provider ("core", "weave-fork", ...). */
  readonly id: string;
  /** The name the maker sees. */
  readonly label: string;
  /** The techniques this provider can build. */
  readonly techniques: readonly WeaveTechnique[];
  /** Build a woven object from scratch. */
  generate(request: WeaveProviderRequest): WeaveProviderResult;
  /** Rebuild an existing woven object from a recipe and the hand-made changes. */
  rebuild(request: WeaveRebuildRequest): WeaveProviderResult;
}

/** The error a provider raises when it cannot do the work. */
export class WeaveProviderError extends Error {
  readonly providerId: string;

  constructor(providerId: string, message: string) {
    super(message);
    this.name = 'WeaveProviderError';
    this.providerId = providerId;
  }
}
