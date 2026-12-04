# Packaging and releases

Wire Works CAD ships as a signed-independent Windows x64 NSIS installer. The app remains local-first: all projects and autosave data stay in the Electron profile, and exporting is unchanged.

## Build a local installer

```powershell
npm install
npm run dist:win
```

Output is written to `release/`:

- `Wire-Works-CAD-Setup-<version>-x64.exe`
- `latest.yml` (used by `electron-updater`)
- `.blockmap` files for differential updates

The installer is unsigned. Windows SmartScreen may warn on first launch. The app is still functional, but a commercial release should use a trusted code-signing certificate.

## Smoke-test the installer

1. Run `release\Wire-Works-CAD-Setup-<version>-x64.exe`.
2. Launch **Wire Works CAD** from the Start Menu or desktop shortcut.
3. Verify the viewport renders, OpenCASCADE loads, and a small sketch can be saved/exported.
4. Restart the app and confirm the autosave is restored.
5. Check the status bar for the desktop build version and update status.

## Publish a release

The repository is configured for `electron-builder` to publish to GitHub Releases:

```yaml
publish:
  provider: github
  owner: dagi9
  repo: wire-works
  releaseType: release
```

Release workflow:

1. Update `version` in `package.json` (for example, `1.0.1`).
2. Commit, tag `v1.0.1`, and push the tag.
3. Let `.github/workflows/release.yml` build and run `npm run release:win`.
4. Or run locally with a GitHub token:

```powershell
$env:GH_TOKEN = '<github-token-with-repo-scope>'
npm run release:win
```

`latest.yml` and the installer must be attached to the same GitHub Release. Installed copies check that release feed, download updates in the background, and apply them on restart. The source repository and release artifacts are public, so end users do not need GitHub credentials.
