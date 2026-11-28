#!/usr/bin/env node
// dsh-workspace-default-dir CLI: set/get/clear/patch/status for the picker's
// default initial directory (DSH_PICKER_INITIAL_DIR) and the backend patches.
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { healAll, readInitialDir, setInitialDir } from "../lib/patches.js";
import { desktopStatus, healDesktop, patchDesktopMain, restoreDesktopMain } from "../lib/desktop.js";

const USAGE = `dsh-workspace-default-dir — set the default initial directory of dsh's
workspace directory picker (native + browse backends).

Usage:
  dsh-workspace-default-dir set <path>   set the default directory (persisted, user-level)
  dsh-workspace-default-dir get          print the current default directory (or unset)
  dsh-workspace-default-dir clear        remove the default directory setting
  dsh-workspace-default-dir patch        re-apply the picker patches now (idempotent)
  dsh-workspace-default-dir status       show patch state for the picker backends
  dsh-workspace-default-dir desktop-patch    patch the desktop app.asar main.js (restart DSH after)
  dsh-workspace-default-dir desktop-status   show desktop app.asar patch state
  dsh-workspace-default-dir desktop-restore  restore the pre-patch desktop main.js
  dsh-workspace-default-dir help         show this help

Notes:
  - On Windows the setting is persisted with setx (HKCU\\Environment). The patched
    pickers read it from the process env first, then fall back to the registry, so a
    dsh launched from Explorer (stale environment) still picks it up.
  - After 'set' or after upgrading dsh, restart dsh web once for the browse backend
    to load the patched module (the native dialog re-reads its worker per open).
`;

function fail(msg) {
  console.error("error: " + msg);
  process.exit(1);
}

function cmdSet(value) {
  const target = resolve(value);
  if (!existsSync(target)) fail("directory does not exist: " + target);
  if (!statSync(target).isDirectory()) fail("not a directory: " + target);
  setInitialDir(target).then((sidecar) => {
    console.log("DSH_PICKER_INITIAL_DIR = " + target);
    console.log("sidecar: " + sidecar);
    console.log("Restart dsh web once for the browse backend to pick it up.");
  }).catch((e) => fail(String(e && e.message || e)));
}

function cmdGet() {
  const value = readInitialDir();
  console.log(value === void 0 || value === "" ? "unset" : value);
}

function cmdClear() {
  setInitialDir("").then((sidecar) => {
    console.log("DSH_PICKER_INITIAL_DIR cleared (sidecar: " + sidecar + ")");
    console.log("Restart dsh web once to revert the picker to its default location.");
  }).catch((e) => fail(String(e && e.message || e)));
}

function cmdPatch() {
  const results = healAll();
  let any = false;
  for (const r of results) {
    console.log(r.status.padEnd(9) + " " + r.file);
    if (r.status !== "already" && r.status !== "missing") any = true;
  }
  if (results.length === 0) console.log("no picker files found — is dsh installed?");
  const current = readInitialDir();
  if (current !== void 0 && current !== "") {
    const desktop = healDesktop();
    console.log(desktop.status.padEnd(9) + " desktop app.asar");
    if (desktop.detail) console.log("  " + desktop.detail);
    if (desktop.status === "mismatch" || desktop.status === "error") any = true;
  }
  process.exit(any ? 1 : 0);
}

function cmdStatus() {
  const results = healAll();
  const current = readInitialDir();
  console.log("initial dir: " + (current === void 0 || current === "" ? "unset (pick opens at user home)" : current));
  for (const r of results) {
    console.log(r.status.padEnd(9) + " " + r.file);
  }
  const desktop = desktopStatus();
  console.log("desktop:   " + (desktop.supported ? (desktop.patched ? "patched" : "unpatched") : "not a desktop install"));
  if (desktop.reason) console.log("  " + desktop.reason);
}

function cmdDesktopStatus() {
  console.log(JSON.stringify(desktopStatus(), null, 2));
}

function cmdDesktopPatch() {
  const result = patchDesktopMain();
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.status === "patched" || result.status === "already" ? 0 : 1);
}

function cmdDesktopRestore() {
  const result = restoreDesktopMain();
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.status === "restored" ? 0 : 1);
}

const args = process.argv.slice(2);
const cmd = args[0] ?? "help";
switch (cmd) {
  case "set": if (!args[1]) fail("set needs a path"); cmdSet(args[1]); break;
  case "get": cmdGet(); break;
  case "clear": cmdClear(); break;
  case "patch": cmdPatch(); break;
  case "status": cmdStatus(); break;
  case "desktop-status": cmdDesktopStatus(); break;
  case "desktop-patch": cmdDesktopPatch(); break;
  case "desktop-restore": cmdDesktopRestore(); break;
  case "help": case "-h": case "--help": default: console.log(USAGE); break;
}
