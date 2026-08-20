#!/usr/bin/env node
// dsh-workspace-default-dir CLI: set/get/clear/patch/status for the picker's
// default initial directory (DSH_PICKER_INITIAL_DIR) and the backend patches.
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { healAll, readInitialDir, setInitialDir } from "../lib/patches.js";

const USAGE = `dsh-workspace-default-dir — set the default initial directory of dsh's
workspace directory picker (native + browse backends).

Usage:
  dsh-workspace-default-dir set <path>   set the default directory (persisted, user-level)
  dsh-workspace-default-dir get          print the current default directory (or unset)
  dsh-workspace-default-dir clear        remove the default directory setting
  dsh-workspace-default-dir patch        re-apply the picker patches now (idempotent)
  dsh-workspace-default-dir status       show patch state for the picker backends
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
  process.exit(any ? 1 : 0);
}

function cmdStatus() {
  const results = healAll();
  const current = readInitialDir();
  console.log("initial dir: " + (current === void 0 || current === "" ? "unset (pick opens at user home)" : current));
  for (const r of results) {
    console.log(r.status.padEnd(9) + " " + r.file);
  }
}

const args = process.argv.slice(2);
const cmd = args[0] ?? "help";
switch (cmd) {
  case "set": if (!args[1]) fail("set needs a path"); cmdSet(args[1]); break;
  case "get": cmdGet(); break;
  case "clear": cmdClear(); break;
  case "patch": cmdPatch(); break;
  case "status": cmdStatus(); break;
  case "help": case "-h": case "--help": default: console.log(USAGE); break;
}
