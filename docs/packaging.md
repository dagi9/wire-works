# Packaging and releases

koko wire works ships as an unsigned Windows x64 NSIS installer. The app remains local-first: projects and autosave data stay in the Electron profile, and export behavior is unchanged.

## Packaging configuration

The current `electron-builder.yml` configuration is authoritative:

- Application ID: `com.dagi9.wireworks`
- Product and shortcut name: `koko wire works`
- Target: assisted, per-user NSIS installer (`oneClick: false`, `perMachine: false`) for `x64`
- Installer name: `koko-wire-works-Setup-${version}-${arch}.${ext}`
- Output directory: `release/`
- Publish target: GitHub Releases in `dagi9/wire-works`

These compatibility and product identifiers do not change between releases.

## Build a local installer

```powershell
npm ci
npm run dist:win
```

The release directory contains:

- `koko-wire-works-Setup-<version>-x64.exe`
- `koko-wire-works-Setup-<version>-x64.exe.blockmap`
- `latest.yml` (used by `electron-updater`)

The installer is currently unsigned because no code-signing certificate is configured. Windows SmartScreen may warn on first launch. The package remains functional, but a production release should configure a trusted code-signing certificate before distribution.

## Smoke-test the installer

1. Run `release\koko-wire-works-Setup-<version>-x64.exe`.
2. Launch **koko wire works** from the Start Menu or desktop shortcut.
3. Verify the viewport renders, OpenCASCADE loads, and a small sketch can be saved and exported.
4. Restart the app and confirm autosave is restored.
5. Check the status bar for the desktop build version and update status.

## Publish a release

The release workflow is:

1. Choose `X.Y.Z` and run `npm version X.Y.Z --no-git-tag-version`. This bumps `package.json` and synchronizes the root version in `package-lock.json` without creating a commit or tag.
2. Commit the versioned tree.
3. Push the version commit to `main`: `git push origin main`.
4. Create and push the release tag: `git tag vX.Y.Z` followed by `git push origin vX.Y.Z`.
5. `.github/workflows/release.yml` runs the bounded test command and then publishes with `npm run release:win`.

The GitHub Release for the tag contains the installer, its `.blockmap`, and `latest.yml`. The release uses the `latest` update channel: `electron-updater` reads `latest.yml` from that release, downloads updates in the background, and applies them on restart. The installer and its update metadata must be attached to the same release.

Publish through the tag-triggered CI workflow. Do not run `npm run release:win` locally for this release path: that script publishes with `--publish always` and can create a duplicate GitHub Release record for the same tag. If CI fails for an environmental reason, `npm run dist:win` is the local fallback for producing installer artefacts without publishing.

The source repository and release artifacts are public, so end users do not need GitHub credentials to download them.
