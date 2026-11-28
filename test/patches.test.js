import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { EDIT_DEFS, dshRootFromInstallDir, isAsarPath, patchFile } from "../lib/patches.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, "fixtures");

mkdirSync(fixtures, { recursive: true });
// Build portable fixtures from the edit table. The old test copied machine-local
// files from the author's npm install, so it only ran on one computer.
for (const [name, edits] of [["native", EDIT_DEFS.native], ["browse", EDIT_DEFS.browse]]) {
  writeFileSync(join(fixtures, name + ".patched"), edits.map(([, newStr]) => newStr).join("\n"), "utf8");
}

function reverseFile(name, edits) {
  let src = readFileSync(join(fixtures, name + ".patched"), "utf8");
  for (const [oldStr, newStr] of [...edits].reverse()) {
    src = src.split(newStr).join(oldStr);
  }
  return src;
}

test("native edit pairs round-trip and are idempotent", () => {
  const stock = reverseFile("native", EDIT_DEFS.native);
  assert.ok(!stock.includes("SLOT_SET_FOLDER"), "stock lacks SLOT_SET_FOLDER");
  assert.ok(!stock.includes("IID_ISHELL_ITEM"), "stock lacks IID_ISHELL_ITEM");
  assert.ok(!stock.includes("DSH_PICKER_INITIAL_DIR"), "stock lacks env marker");

  const stockFile = join(fixtures, "native.stock");
  writeFileSync(stockFile, stock, "utf8");
  const r1 = patchFile(stockFile, EDIT_DEFS.native);
  assert.equal(r1.status, "patched", JSON.stringify(r1));
  const patched = readFileSync(stockFile, "utf8");
  assert.ok(patched.includes("SLOT_SET_FOLDER = 12"));
  assert.ok(patched.includes("IID_ISHELL_ITEM"));
  assert.ok(patched.includes("SHCreateItemFromParsingName"));
  assert.ok(patched.includes("setFolder: (item)"));
  assert.ok(patched.includes("process.env.DSH_PICKER_INITIAL_DIR"));
  assert.ok(patched.includes("HKCU"), "registry hive");
  assert.ok(patched.includes("execFileSync(\"reg\", [\"query\""), "reg query call");

  const r2 = patchFile(stockFile, EDIT_DEFS.native);
  assert.equal(r2.status, "already", JSON.stringify(r2));
  assert.equal(readFileSync(stockFile, "utf8"), patched, "idempotent");
});

test("browse edit pairs round-trip and are idempotent", () => {
  const stock = reverseFile("browse", EDIT_DEFS.browse);
  assert.ok(!stock.includes("configuredInitialDir"), "stock lacks helper");

  const stockFile = join(fixtures, "browse.stock");
  writeFileSync(stockFile, stock, "utf8");
  const r1 = patchFile(stockFile, EDIT_DEFS.browse);
  assert.equal(r1.status, "patched", JSON.stringify(r1));
  const patched = readFileSync(stockFile, "utf8");
  assert.ok(patched.includes("configuredInitialDir()"));
  assert.ok(patched.includes("resolve(path ?? configuredInitialDir() ?? home)"));

  const r2 = patchFile(stockFile, EDIT_DEFS.browse);
  assert.equal(r2.status, "already", JSON.stringify(r2));
  assert.equal(readFileSync(stockFile, "utf8"), patched, "idempotent");
});

test("edit pairs are internally consistent", () => {
  const all = [...EDIT_DEFS.native, ...EDIT_DEFS.browse];
  const news = all.map(([, n]) => n);
  assert.equal(new Set(news).size, news.length, "new strings unique");
  for (const [o] of all) assert.ok(o.length > 0, "old strings non-empty");
});

test("dshRootFromInstallDir resolves the desktop install root", () => {
  const root = mkdtempSync(join(tmpdir(), "wsd-root-"));
  writeFileSync(join(root, "package.json"), "{}\n", "utf8");
  const install = join(root, "node_modules", "@deepseek-ai", "dsh");
  assert.equal(dshRootFromInstallDir({ DSH_INSTALL_DIR: install }), root);
  assert.equal(dshRootFromInstallDir({}), null);
  assert.equal(dshRootFromInstallDir({ DSH_INSTALL_DIR: join(root, "node_modules") }), null);
});

test("isAsarPath distinguishes asar members from unpacked files", () => {
  assert.equal(isAsarPath("C:\\x\\app.asar\\dsh\\lib\\main.js"), true);
  assert.equal(isAsarPath("C:/x/app.asar"), true);
  assert.equal(isAsarPath("C:\\x\\app.asar.unpacked\\dsh\\lib\\main.js"), false);
  assert.equal(isAsarPath("C:\\x\\dsh\\lib\\main.js"), false);
});
