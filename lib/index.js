import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { desktopStatus, healDesktop } from "./desktop.js";
//#region src/patches.ts
const EDIT_DEFS = {
	"native": [
		["const SLOT_RELEASE = 2;\nconst SLOT_SHOW = 3;\nconst SLOT_SET_OPTIONS = 9;\nconst SLOT_SET_TITLE = 17;\nconst SLOT_GET_RESULT = 20;", "const SLOT_RELEASE = 2;\nconst SLOT_SHOW = 3;\nconst SLOT_SET_OPTIONS = 9;\nconst SLOT_SET_FOLDER = 12;\nconst SLOT_SET_TITLE = 17;\nconst SLOT_GET_RESULT = 20;"],
		["const CLSID_FILE_OPEN_DIALOG = guidBytes(\"dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7\");\nconst IID_IFILE_OPEN_DIALOG = guidBytes(\"d57c7288-d4ad-4768-be02-9d969532d960\");", "const CLSID_FILE_OPEN_DIALOG = guidBytes(\"dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7\");\nconst IID_IFILE_OPEN_DIALOG = guidBytes(\"d57c7288-d4ad-4768-be02-9d969532d960\");\nconst IID_ISHELL_ITEM = guidBytes(\"43826d1e-e718-42ee-bc55-a1e261c37bfe\");"],
		["	const ole32 = koffi.load(\"ole32.dll\");\n	const user32 = koffi.load(\"user32.dll\");\n	const kernel32 = koffi.load(\"kernel32.dll\");", "	const ole32 = koffi.load(\"ole32.dll\");\n	const user32 = koffi.load(\"user32.dll\");\n	const kernel32 = koffi.load(\"kernel32.dll\");\n	const shell32 = koffi.load(\"shell32.dll\");"],
		["	const protoRelease = koffi.proto(\"uint32 __stdcall DshComRelease(void *self)\");", "	const protoRelease = koffi.proto(\"uint32 __stdcall DshComRelease(void *self)\");\n	const protoSetFolder = koffi.proto(\"int32 __stdcall DshDialogSetFolder(void *self, void *item)\");\n	const createItemFromParsingName = shell32.func(\"__stdcall\", \"SHCreateItemFromParsingName\", \"int32\", [\"str16\", \"void *\", \"void *\", \"void *\"]);"],
		["		currentThreadId: () => getCurrentThreadId(),\n		createFolderDialog: () => {", "		currentThreadId: () => getCurrentThreadId(),\n		createShellItem: (path) => {\n			const out = Buffer.alloc(pointerSize);\n			const created = createItemFromParsingName(path, null, IID_ISHELL_ITEM, out);\n			if (created < 0) throw new Error(`SHCreateItemFromParsingName(${JSON.stringify(path)}) failed: HRESULT 0x${(created >>> 0).toString(16)}`);\n			return koffi.decode(out, \"void *\");\n		},\n		releaseShellItem: (item) => method(item, SLOT_RELEASE, protoRelease)(),\n		createFolderDialog: () => {"],
		["				setTitle: (title) => method(dialog, SLOT_SET_TITLE, protoSetTitle)(title),", "				setTitle: (title) => method(dialog, SLOT_SET_TITLE, protoSetTitle)(title),\n				setFolder: (item) => method(dialog, SLOT_SET_FOLDER, protoSetFolder)(item),"],
		["function runFolderDialog(bindings, title, onShowing) {", "function runFolderDialog(bindings, title, initialPath, onShowing) {"],
		["			check(dialog.setOptions(104), \"SetOptions\");\n			check(dialog.setTitle(title), \"SetTitle\");\n			onShowing(bindings.currentThreadId());", "			check(dialog.setOptions(104), \"SetOptions\");\n			check(dialog.setTitle(title), \"SetTitle\");\n			if (initialPath !== void 0 && initialPath !== \"\") {\n				try {\n					const item = bindings.createShellItem(initialPath);\n					try {\n						check(dialog.setFolder(item), \"SetFolder\");\n					} finally {\n						bindings.releaseShellItem(item);\n					}\n				} catch {\n					// DSH_PICKER_INITIAL_DIR set but unusable — open the picker at its default location.\n				}\n			}\n			onShowing(bindings.currentThreadId());"],
		["(async () => {\n	try {\n		post({\n			kind: \"done\",\n			path: runFolderDialog(await loadWin32DialogBindings(), title, (threadId) => {", "(async () => {\n	try {\n		let initialDir = process.env.DSH_PICKER_INITIAL_DIR;\n		if (initialDir === void 0 || initialDir === \"\") {\n			try {\n				// Fallback: read the user-level env var straight from the registry, so a\n				// dsh web launched from Explorer (which keeps a stale environment after\n				// setx) still picks the configured initial directory.\n				const { execFileSync } = await import(\"node:child_process\");\n				const regOut = execFileSync(\"reg\", [\"query\", \"HKCU\\\\Environment\", \"/v\", \"DSH_PICKER_INITIAL_DIR\"], { encoding: \"utf8\", windowsHide: true });\n				const m = /DSH_PICKER_INITIAL_DIR\\s+REG_SZ\\s+(.+)/i.exec(regOut);\n				if (m !== null && m[1].trim() !== \"\") initialDir = m[1].trim();\n			} catch {\n				initialDir = void 0;\n			}\n		}\n		post({\n			kind: \"done\",\n			path: runFolderDialog(await loadWin32DialogBindings(), title, initialDir, (threadId) => {"]
	],
	"browse": [
		["import { mkdir, opendir, stat } from \"node:fs/promises\";\nimport { homedir } from \"node:os\";", "import { execFileSync } from \"node:child_process\";\nimport { mkdir, opendir, stat } from \"node:fs/promises\";\nimport { homedir } from \"node:os\";"],
		["/**\n* One listing row for a dirent, following symlinks to directories; null for\n* non-directories and broken/cyclic links (skipped silently — the browser\n* shows what can be entered, and a broken link cannot).\n*/", "/**\n* The configured initial directory for the picker: process env first, then the\n* user-level registry value (so a host launched from Explorer — which keeps a\n* stale environment after setx — still picks it up). Undefined when unset.\n* @returns the initial directory, or undefined to keep the host home default.\n*/\nfunction configuredInitialDir() {\n	const fromEnv = process.env.DSH_PICKER_INITIAL_DIR;\n	if (fromEnv !== void 0 && fromEnv !== \"\") return fromEnv;\n	try {\n		const out = execFileSync(\"reg\", [\"query\", \"HKCU\\\\Environment\", \"/v\", \"DSH_PICKER_INITIAL_DIR\"], { encoding: \"utf8\", windowsHide: true });\n		const m = /DSH_PICKER_INITIAL_DIR\\s+REG_SZ\\s+(.+)/i.exec(out);\n		if (m !== null && m[1].trim() !== \"\") return m[1].trim();\n	} catch {\n		return void 0;\n	}\n	return void 0;\n}\n/**\n* One listing row for a dirent, following symlinks to directories; null for\n* non-directories and broken/cyclic links (skipped silently — the browser\n* shows what can be entered, and a broken link cannot).\n*/"],
		["		const target = resolve(path ?? home);", "		const target = resolve(path ?? configuredInitialDir() ?? home);"]
	]
};
/** @returns the dsh package root when this process is a dsh host (argv[1] = <dsh>/lib/bin.js), else null. */
function dshRootFromArgv(argv = process.argv) {
	try {
		if (argv.length < 2) return null;
		const bin = argv[1];
		if (typeof bin !== "string") return null;
		basenameOf(bin);
		const dir = dirname(bin);
		if (basenameOf(dir) !== "lib") return null;
		const root = dirname(dir);
		return existsSync(join(root, "package.json")) ? root : null;
	} catch {
		return null;
	}
}
function basenameOf(p) {
	return p.split(/[\\/]/).pop() ?? "";
}
/**
* @returns the dsh package root derived from DSH_INSTALL_DIR, else null.
* The desktop shell starts the host with an Electron flag at argv[1], so
* dshRootFromArgv cannot see <root>/lib/bin.js there.
*/
function dshRootFromInstallDir(env = process.env) {
	try {
		const install = env.DSH_INSTALL_DIR;
		if (typeof install !== "string" || install === "") return null;
		const match = /^(.*)[\\/]node_modules[\\/]/.exec(install);
		if (match === null) return null;
		const root = match[1];
		return existsSync(join(root, "package.json")) ? root : null;
	} catch {
		return null;
	}
}
/** Whether a path lives inside an asar archive (read-only for fs writes). */
function isAsarPath(file) {
	return /\.asar(?:[\\/]|$)/i.test(file);
}
/** Candidate npm global roots that may contain @deepseek-ai/dsh. */
function candidateGlobalRoots() {
	const roots = [];
	if (process.env.APPDATA) roots.push(join(process.env.APPDATA, "npm", "node_modules"));
	try {
		const line = (execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["root", "-g"], { encoding: "utf8" }) || "").trim().split(/\r?\n/).pop()?.trim();
		if (line) roots.push(line);
	} catch {}
	if (process.platform !== "win32") roots.push("/usr/local/lib/node_modules");
	return [...new Set(roots)].filter(Boolean);
}
/** Picker file paths inside one dsh install root. */
function pickerFilesOf(dshRoot) {
	return {
		native: join(dshRoot, "node_modules", "@deepseek-ai", "dsh-host-directory-picker-native", "lib", "worker.cjs"),
		browse: join(dshRoot, "node_modules", "@deepseek-ai", "dsh-host-directory-picker-browse", "lib", "index.js")
	};
}
/** Discover every existing picker file across plausible installs. */
function discoverPickerFiles() {
	const found = {
		native: [],
		browse: []
	};
	const roots = [];
	const fromArgv = dshRootFromArgv();
	if (fromArgv) roots.push(fromArgv);
	const fromInstall = dshRootFromInstallDir();
	if (fromInstall) roots.push(fromInstall);
	const patchable = roots.some((root) => {
		const files = pickerFilesOf(root);
		return !isAsarPath(files.native) && !isAsarPath(files.browse) && (existsSync(files.native) || existsSync(files.browse));
	});
	const asarRoot = roots.some((root) => isAsarPath(pickerFilesOf(root).native));
	if (!patchable && !asarRoot) for (const globalRoot of candidateGlobalRoots()) roots.push(join(globalRoot, "@deepseek-ai", "dsh"));
	for (const root of [...new Set(roots.filter(Boolean))]) {
		const files = pickerFilesOf(root);
		if (isAsarPath(files.native) || isAsarPath(files.browse)) continue;
		if (existsSync(files.native)) found.native.push(files.native);
		if (existsSync(files.browse)) found.browse.push(files.browse);
	}
	return found;
}
/**
* Apply one edit pair idempotently. Returns "applied" | "already" | "mismatch".
* The new content wins when both are present (old may be a prefix of new).
*/
function applyEdit(src, oldStr, newStr) {
	if (src.includes(newStr)) return "already";
	if (src.includes(oldStr)) {
		if (src.split(oldStr).length - 1 !== 1) return "mismatch";
		return {
			src: src.replace(oldStr, newStr),
			result: "applied"
		};
	}
	return "mismatch";
}
/** Patch one file with a list of edit pairs. Returns { status, file, detail }. */
function patchFile(file, edits) {
	let src;
	try {
		src = readFileSync(file, "utf8");
	} catch {
		return {
			file,
			status: "missing"
		};
	}
	let changed = false;
	let detail = [];
	for (const [oldStr, newStr] of edits) {
		const r = applyEdit(src, oldStr, newStr);
		if (typeof r === "object") {
			src = r.src;
			changed = true;
			detail.push("applied");
		} else if (r === "already") detail.push("already");
		else return {
			file,
			status: "mismatch",
			detail: detail.concat("mismatch")
		};
	}
	if (changed) try {
		writeFileSync(file, src, "utf8");
		return {
			file,
			status: "patched",
			detail
		};
	} catch (e) {
		return {
			file,
			status: "error",
			detail: String(e && e.message || e)
		};
	}
	return {
		file,
		status: "already",
		detail
	};
}
/** Heal every discovered picker file. Never throws (boot-safe). */
function healAll() {
	const found = discoverPickerFiles();
	const results = [];
	for (const file of found.native) results.push(patchFile(file, EDIT_DEFS.native));
	for (const file of found.browse) results.push(patchFile(file, EDIT_DEFS.browse));
	return results;
}
/** Read the current DSH_PICKER_INITIAL_DIR (env -> user registry). */
function readInitialDir() {
	const fromEnv = process.env.DSH_PICKER_INITIAL_DIR;
	if (fromEnv !== void 0 && fromEnv !== "") return fromEnv;
	if (process.platform === "win32") try {
		const out = execFileSync("reg", [
			"query",
			"HKCU\\Environment",
			"/v",
			"DSH_PICKER_INITIAL_DIR"
		], {
			encoding: "utf8",
			windowsHide: true
		});
		const m = /DSH_PICKER_INITIAL_DIR\s+REG_SZ\s+(.+)/i.exec(out);
		if (m !== null && m[1].trim() !== "") return m[1].trim();
	} catch {}
}
/** Persist the user-level environment variable (Windows: setx writes the registry AND broadcasts). */
async function setInitialDir(value) {
	if (process.platform === "win32") execFileSync("setx", ["DSH_PICKER_INITIAL_DIR", value ?? ""], {
		stdio: "ignore",
		windowsHide: true
	});
	const fs = await import("node:fs");
	const os = await import("node:os");
	const file = (await import("node:path")).join(os.homedir(), ".dsh", "workspace-default-dir.json");
	fs.writeFileSync(file, JSON.stringify({
		initialDir: value ?? null,
		updatedAt: (/* @__PURE__ */ new Date()).toISOString()
	}, null, 2) + "\n", "utf8");
	return file;
}
//#endregion
//#region src/index.ts
/**
* dsh-workspace-default-dir — host half.
*
* 1. Self-heals the directory-picker backends (native worker.cjs + browse
*    index.js) so both honor DSH_PICKER_INITIAL_DIR; idempotent, never throws.
* 2. Serves /api/workspace-default-dir (GET current value, POST persist) for
*    the GUI settings card. Persisting writes the user-level environment
*    variable (setx on Windows) plus a ~/.dsh/workspace-default-dir.json
*    sidecar; the patched pickers read env -> HKCU\\Environment registry, so
*    the change applies on the next picker open without a dsh restart.
*/
/** API path family. */
const API_BASE = "/api/workspace-default-dir";
/** Response helper. */
function writeJson(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"referrer-policy": "no-referrer"
	});
	res.end(payload);
}
/** Read a small JSON request body. */
async function readJsonBody(req) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		const buffer = chunk;
		size += buffer.length;
		if (size > 64 * 1024) return void 0;
		chunks.push(buffer);
	}
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return typeof parsed === "object" && parsed !== null ? parsed : void 0;
	} catch {
		return;
	}
}
/** Whether a value is a plausible absolute directory path. */
function isAbsolutePath(value) {
	return /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)/.test(value);
}
/**
* The plugin's public entry.
* @param ctx - host plugin context.
* @param config - resolved composition config (unused; self-heal + routes only).
*/
function apply(ctx) {
	try {
		const results = healAll();
		for (const result of results) if (result.status === "patched") ctx.logger.info("[workspace-default-dir] patched %s", result.file);
		else if (result.status === "mismatch") ctx.logger.warn("[workspace-default-dir] cannot patch %s — dsh version changed? run `dsh-workspace-default-dir patch`", result.file);
		else if (result.status === "error") ctx.logger.warn("[workspace-default-dir] patch failed for %s: %s", result.file, result.detail ?? "unknown");
	} catch (error) {
		ctx.logger.warn("[workspace-default-dir] self-heal skipped: %s", String(error));
	}
	const initial = readInitialDir();
	if (initial !== void 0 && initial !== "" && process.env.DSH_WORKSPACE_DEFAULT_DIR_NO_DESKTOP !== "1") {
		const desktop = healDesktop();
		if (desktop.status === "patched") ctx.logger.info("[workspace-default-dir] patched desktop app.asar; restart DSH once to apply");
		else if (desktop.status === "mismatch" || desktop.status === "error") ctx.logger.warn("[workspace-default-dir] desktop app.asar not patched: %s", desktop.detail ?? desktop.status);
	}
	ctx.inject(["webServer"], (sctx) => {
		sctx.effect(() => {
			const disposers = [sctx.webServer.register({
				kind: "exact",
				path: API_BASE,
				handler: (req, res) => {
					if (req.method !== "GET" && req.method !== "POST") {
						res.writeHead(405, { "content-type": "text/plain" });
						res.end("method not allowed");
						return;
					}
					if (req.method === "GET") {
						writeJson(res, 200, { initialDir: readInitialDir() ?? "", desktop: desktopStatus() });
						return;
					}
					(async () => {
						try {
							const body = await readJsonBody(req);
							const raw = typeof body === "object" && body !== null ? body.initialDir : void 0;
							if (typeof raw !== "string") {
								writeJson(res, 400, { error: "initialDir must be a string" });
								return;
							}
							const value = raw.trim();
							if (value !== "" && (!isAbsolutePath(value) || !existsSyncPath(value))) {
								writeJson(res, 400, { error: "not an existing absolute directory: " + value });
								return;
							}
							await setInitialDir(value);
							const desktop = value === "" ? desktopStatus() : (() => {
								const result = healDesktop();
								return { ...result, ok: result.status === "patched" || result.status === "already" || result.status === "unavailable" };
							})();
							writeJson(res, 200, { initialDir: value, desktop });
						} catch (error) {
							writeJson(res, 500, { error: String(error && typeof error === "object" && "message" in error ? error.message : error) });
						}
					})();
				}
			})];
			return () => {
				for (const dispose of disposers) dispose();
			};
		}, "workspace-default-dir: routes");
	});
}
/** Exists-and-directory check. */
function existsSyncPath(value) {
	try {
		return existsSync(value) && statSync(value).isDirectory();
	} catch {
		return false;
	}
}
//#endregion
export { API_BASE, apply };
