# Desktop app.asar repair

The Windows desktop build does not use the native or browse picker backends.
Its preload exposes `__DSH_DIRECTORY_PICKER__`, and
`resources/app.asar/lib/main.js` calls:

```js
dialog.showOpenDialog(window, { properties: ["openDirectory", "createDirectory"] })
```

A host plugin cannot reach the Electron `dialog` object, so the only in-product
fix is to patch that call site inside `app.asar`.

## What the plugin does

- Reads the `lib/main.js` entry from `resources/app.asar` and verifies its
  SHA-256 against the asar header.
- Inserts a `defaultPath` expression and the two aliased `node:fs` imports, and
  trims only prose comments so the entry stays **exactly the same byte size**.
  The asar header hash is rewritten to match.
- Reads `~/.dsh/workspace-default-dir.json` at picker-open time, so changing the
  setting later needs no further asar edit.
- Keeps the original entry at `~/.dsh/workspace-default-dir-main.js.bak` and
  metadata at `~/.dsh/workspace-default-dir-desktop.json`.
- Re-applies the patch on the next host boot when an initial directory is set.
  If the call site or hash does not match, it refuses and logs a warning.

## Restart behavior

The Electron main process loads `lib/main.js` once at startup. The plugin runs
in the desktop host process, which starts later, so a newly patched `app.asar`
takes effect on the **next** DSH start. A desktop update replaces `app.asar`;
the first launch after the update patches it and the following launch uses the
patch.

## Commands

```bash
dsh-workspace-default-dir desktop-status
dsh-workspace-default-dir desktop-patch
dsh-workspace-default-dir desktop-restore
```

`desktop-restore` restores the backed-up entry and its header hash. It reports a
mismatch when no backup or hash is available.

## Limitations

- Windows desktop only.
- The patch is byte-size preserving, so DSH must keep the exact picker call and
  enough trimmable comment text. A mismatch is reported, never forced.
- The file is written while DSH runs, but Electron has already loaded `main.js`;
  activation waits for the next start.
