window.__ModuleLoader__.load({
	id: "dsh-workspace-default-dir",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region \0dsh-css:packages/dsh-workspace-default-dir/src/client/card.module.css.mjs
		const css = ".WuV4AG_section{max-width:640px;color:var(--dsw-alias-label-primary);flex-direction:column;gap:12px;display:flex}.WuV4AG_heading{margin:0;font-size:18px;font-weight:600}.WuV4AG_description{color:var(--dsw-alias-label-tertiary);margin:0;font-size:13px;line-height:1.5}.WuV4AG_current{margin:0;font-size:13px;line-height:1.5}.WuV4AG_currentValue{color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}.WuV4AG_row{align-items:center;gap:8px;display:flex}.WuV4AG_input{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);min-width:0;height:34px;font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;flex:1;padding:0 12px;font-size:13px;line-height:1.5}.WuV4AG_input:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}.WuV4AG_label{font-size:13px;font-weight:500;line-height:1.5}.WuV4AG_hint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}.WuV4AG_button{appearance:none;font:inherit;cursor:pointer;border:1px solid #0000;border-radius:8px;padding:5px 14px;font-size:13px;line-height:1.5}.WuV4AG_save{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}.WuV4AG_clear{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:0 0}.WuV4AG_button:disabled{opacity:.4;cursor:default}.WuV4AG_status{margin:0;font-size:12px;line-height:1.5}.WuV4AG_ok{color:var(--dsw-alias-state-success,#2e9e5b)}.WuV4AG_error{color:var(--dsw-alias-label-error)}";
		const tagId = "dsh-workspace-default-dir/card.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-workspace-default-dir";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var card_module_css_default = {
			"button": "WuV4AG_button",
			"clear": "WuV4AG_clear",
			"current": "WuV4AG_current",
			"currentValue": "WuV4AG_currentValue",
			"description": "WuV4AG_description",
			"error": "WuV4AG_error",
			"heading": "WuV4AG_heading",
			"hint": "WuV4AG_hint",
			"input": "WuV4AG_input",
			"label": "WuV4AG_label",
			"ok": "WuV4AG_ok",
			"row": "WuV4AG_row",
			"save": "WuV4AG_save",
			"section": "WuV4AG_section",
			"status": "WuV4AG_status"
		};
		//#endregion
		//#region src/client/Card.tsx
		/**
		* The workspace-default-dir settings card: one path input bound to the host
		* /api/workspace-default-dir route. Rendered as a first-level settings page
		* (settings.section), the same shape dsh-pet uses.
		*/
		/** API base shared with the host half. */
		const API = "/api/workspace-default-dir";
		/** Error carrying the route's JSON error message. */
		var ApiError = class extends Error {
			constructor(message) {
				super(message);
				this.name = "ApiError";
			}
		};
		/** Read a JSON response, surfacing the route's error text. */
		async function readJson(response) {
			let body;
			try {
				body = await response.json();
			} catch {
				throw new ApiError(`HTTP ${response.status}: invalid JSON`);
			}
			if (!response.ok) throw new ApiError(typeof body === "object" && body !== null && typeof body.error === "string" ? body.error : `HTTP ${response.status}`);
			return body;
		}
		/** Default face implementation over the host route. */
		function routeFace() {
			return {
				async get() {
					return (await readJson(await fetch(API, { method: "GET" }))).initialDir ?? "";
				},
				async set(value) {
					const data = await readJson(await fetch(API, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ initialDir: value })
					}));
					if (data.desktop && data.desktop.ok === false) throw new ApiError("desktop patch failed: " + (data.desktop.detail ?? data.desktop.status));
				}
			};
		}
		/**
		* Render the settings card.
		* @param props - locale copy plus injected face functions.
		* @returns the section.
		*/
		function WorkspaceDefaultDirSection(props) {
			const { t } = props;
			const { get, set } = props;
			const [value, setValue] = (0, react.useState)("");
			const [busy, setBusy] = (0, react.useState)(false);
			const [message, setMessage] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				let alive = true;
				get().then((current) => {
					if (!alive) return;
					setValue(current);
				}, (reason) => {
					if (!alive) return;
					setError(reason instanceof Error ? reason.message : String(reason));
				});
				return () => {
					alive = false;
				};
			}, [get]);
			const save = async () => {
				setBusy(true);
				setError(null);
				setMessage(null);
				try {
					await set(value.trim());
					setMessage(value.trim() === "" ? t("cleared") : t("saved"));
				} catch (reason) {
					const message = reason instanceof Error ? reason.message : String(reason);
					setError(message.includes("HTTP") || message.includes("not an existing") ? t("errorInvalid") : t("errorGeneric") + ": " + message);
				} finally {
					setBusy(false);
				}
			};
			const clear = async () => {
				setBusy(true);
				setError(null);
				setMessage(null);
				try {
					await set("");
					setValue("");
					setMessage(t("cleared"));
				} catch (reason) {
					setError(t("errorGeneric") + ": " + String(reason instanceof Error ? reason.message : reason));
				} finally {
					setBusy(false);
				}
			};
			const current = value.trim() === "" ? t("currentUnset") : value;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: card_module_css_default.section,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: card_module_css_default.heading,
						children: t("title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: card_module_css_default.description,
						children: t("description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						className: card_module_css_default.current,
						children: [
							t("current"),
							": ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: card_module_css_default.currentValue,
								children: current
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
						className: card_module_css_default.label,
						htmlFor: "workspace-default-dir-path",
						children: t("inputLabel")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: card_module_css_default.row,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: "workspace-default-dir-path",
								className: card_module_css_default.input,
								value,
								onChange: (event) => {
									setValue(event.target.value);
									setMessage(null);
									setError(null);
								},
								placeholder: "E:\\\\python_project",
								disabled: busy
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${card_module_css_default.button} ${card_module_css_default.save}`,
								onClick: () => void save(),
								disabled: busy,
								children: t("save")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${card_module_css_default.button} ${card_module_css_default.clear}`,
								onClick: () => void clear(),
								disabled: busy,
								children: t("clear")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: card_module_css_default.hint,
						children: t("inputHint")
					}),
					message !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${card_module_css_default.status} ${card_module_css_default.ok}`,
						children: message
					}) : null,
					error !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${card_module_css_default.status} ${card_module_css_default.error}`,
						children: error
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: card_module_css_default.hint,
						children: t("restartHint")
					})
				]
			});
		}
		//#endregion
		//#region src/client/locales.ts
		/** Locale copy for the workspace-default-dir settings card. zh is the key source, en mirrors it. */
		const zh = {
			title: "工作区默认目录",
			description: "「添加工作区」目录选择器默认打开的路径。保存后下次打开选择器即生效，无需重启。",
			current: "当前生效",
			currentUnset: "未设置（打开用户主目录）",
			inputLabel: "默认目录路径",
			inputHint: "例如 E:\\python_project。留空并保存表示清除设置。",
			save: "保存",
			clear: "清除",
			saved: "已保存",
			cleared: "已清除",
			errorInvalid: "目录不存在或不是绝对路径",
			errorGeneric: "保存失败",
			restartHint: "注：browse 选择器（局域网模式）的代码补丁在 dsh 重启后加载；原生对话框即时生效。"
		};
		const en = {
			title: "Workspace default directory",
			description: "The directory the workspace directory picker (\"Add workspace\") opens at. Saved on the next picker open — no restart needed.",
			current: "Currently active",
			currentUnset: "unset (opens at user home)",
			inputLabel: "Default directory path",
			inputHint: "e.g. E:\\python_project. Save empty to clear.",
			save: "Save",
			clear: "Clear",
			saved: "Saved",
			cleared: "Cleared",
			errorInvalid: "Directory does not exist or is not an absolute path",
			errorGeneric: "Save failed",
			restartHint: "Note: the browse picker (LAN mode) loads its patched module after a dsh restart; the native dialog applies immediately."
		};
		//#endregion
		//#region src/client/index.ts
		/** Locale namespace this plugin owns. */
		const NS = "workspace-default-dir";
		/** Required services. */
		const inject = ["slots", "locale"];
		/**
		* Mount the settings card.
		* @param ctx - client root context.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "workspace-default-dir: dictionaries");
			const face = routeFace();
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: NS,
				order: 140,
				label: () => ctx.locale.bind(NS)("title"),
				locale: NS,
				inject: () => face
			}, WorkspaceDefaultDirSection));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map