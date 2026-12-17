# Packaging and releases

koko wire works ships as an unsigned Windows x64 NSIS installer. The app remains local-first: projects and autosave data stay in the Electron profile, and export behavior is unchanged.

## Packaging configuration

The current `electron-builder.yml` configuration is authoritative:

- Application ID: `com.dagi9.wireworks`
- Product and shortcut name: `koko wire works`
- Target: assisted, per-user NSIS installer (`oneClick: false`, `perMachine: false`) for `x64`
- Installer name: `koko-wire-works-Setup-${version}-${arch}.${ext}`
- Output directory: `release/`
- Updater metadata target: GitHub Releases in `dagi9/wire-works` (the `publish:` block in `electron-builder.yml` remains authoritative)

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

Electron-builder also writes `release/win-unpacked/resources/app-update.yml` from the `publish:` configuration in `electron-builder.yml`, even when packaging runs with `--publish never`. The file points `electron-updater` at the GitHub provider, owner `dagi9`, and repository `wire-works`; the installed application explicitly uses the `latest` update channel.

The installer is currently unsigned because no code-signing certificate is configured. Windows SmartScreen will warn on first launch; the maker may need to choose **More info → Run anyway**. The package remains functional, but a production release should configure a trusted code-signing certificate before distribution.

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
5. `.github/workflows/release.yml` runs the bounded test command, packages with `npm run dist:win` (`electron-builder --publish never`), and then makes exactly one `gh release create` call for the pushed tag with the installer, `.blockmap`, and `latest.yml`.

The workflow uses the tag-scoped concurrency group `release-${{ github.ref }}` with `cancel-in-progress: false`, so two runs cannot publish the same tag concurrently. It verifies that the three expected assets exist on the created release and fails if `gh release create` fails or if a release for the tag already exists.

If an asset upload fails, GitHub CLI can leave one draft release for the tag. The corrected preflight detects that record and refuses the tag, preventing a second release record. Recovery requires deliberately completing the draft or removing it before retrying the tag.

Electron-builder's own publisher is deliberately disabled because version 26.18.0 has a publisher-cache race that can create two GitHub Release records for one tag. The `publish:` configuration remains in `electron-builder.yml` so packaging still generates `app-update.yml` and preserves updater metadata. The `release:win` script is a package-only alias for `dist:win`; no package script publishes to GitHub.

The GitHub Release uses the `latest` update channel: `electron-updater` reads `latest.yml` from that release, downloads updates in the background, and applies them on restart. The installer, its `.blockmap`, and `latest.yml` are attached to the same release. Release notes always state that the installer is unsigned, that Windows SmartScreen may require **More info → Run anyway**, that installation is per-user and assisted, and that updates use the `latest` channel.

The source repository and release artifacts are public, so end users do not need GitHub credentials to download them.
