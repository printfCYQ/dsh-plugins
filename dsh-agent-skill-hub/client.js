/**
 * Skill Hub panel, browser half: a native right-Sidebar page tab listing
 * every aggregated skill — the coding agents' global skills plus the current
 * session's workspace skills — searchable, grouped by source (workspace
 * groups first), with the SKILL.md body on selection. Data comes from the
 * host's `skillHub/*` Remote via the connection's low-level RPC (the same
 * channel ego-browser uses). The session's working directory is resolved
 * client-side and sent along, so the host can scan the workspace roots.
 */

window.__ModuleLoader__.load({
	id: "dsh-agent-skill-hub",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		var React = require("react");

		var NS = "skill-hub";
		var REMOTE_NAMESPACE = "skillHub";
		var PAGE_KIND = "dsh-agent-skill-hub:panel";
		var PAGE_ID = "dsh-agent-skill-hub/panel";

		var zh = {
			title: "Skills 总览",
			guideDesc: "浏览各 Coding Agent 的全局技能与当前工作区技能",
			refresh: "刷新",
			searchPlaceholder: "搜索技能…",
			empty: "没有匹配的技能",
			loading: "正在扫描技能目录…",
			errorTitle: "扫描失败",
			broken: "失效软链",
			symlink: "软链",
			entity: "",
			readError: "读取失败",
			copyPath: "复制路径",
			copied: "已复制",
			quote: "引用",
			quoteBusy: "输入框正忙，稍后再试",
			quoteNoSession: "当前无会话",
			quoteFailed: "引用失败",
			quotePlainTitle: "引用（未入目录：将以纯文本插入，不会变蓝）",
			quotePlain: "该技能未入会话目录，/名称 会以纯文本插入（不会变蓝）。要让该目录的技能可被 / 引用：设置 → Skill hub，打开它的「目录」开关后刷新页面。",
			scanLabel: "扫描",
			catalogLabel: "入目录",
			catalogHint: "「入目录」不影响面板列表：它决定该目录的技能是否进入会话技能目录——输入 /名称 变蓝、进斜杠菜单、点引用变 chip。拨动后刷新页面（或新开会话）生效；验证方式：开 codex 的「入目录」→ 刷新 → 输入 /test-codex-hello 变蓝。",
			switchesDesc: "两个开关管不同的事：「扫描」= 出现在面板与 list_skills 列表里；「入目录」= 输入 /名称 变蓝（斜杠菜单、引用变 chip）。面板列表只受「扫描」影响，不会因「入目录」变化。",
			builtinDesc: "每个目录两个开关：「扫描」控制是否出现在面板与 list_skills；「入目录」控制 /名称 是否变蓝。开启立即生效。",
			inCatalog: "已入目录",
			inCatalogHint: "已注册进当前会话的技能目录：输入 /名称 即可直接引用",
			invalidName: "名称不合规",
			invalidNameHint: "技能名只允许小写字母、数字和连字符。不合规的技能不会进入模型技能目录，无法被引用或通过 / 调用。",
			shadowed: "同名未生效",
			shadowedHint: "该名称在当前会话技能目录中可引用，但生效的是另一个同名副本；/名称 实际加载的不是本条目。",
			workspaceLabel: "工作区",
			workspaceCwdHint: "工作区根目录",
			nav: "dsh-agent-skill-hub",
			loading: "正在加载设置…",
			unavailable: "设置服务不可达，请改在 profile patch 中编辑。",
			readOnly: "设置服务当前不接受写入。",
			saving: "保存中…",
			saved: "已保存",
			builtinTitle: "目录开关",
			customTitle: "自定义目录",
			customDesc: "配置里的目录即全局目录，对所有会话生效；工作区技能目录另算，随会话工作目录变化。",
			pathLabel: "路径",
			labelLabel: "显示名",
			add: "添加",
			addDesc: "添加一个目录（允许 ~ 与绝对路径）；保存后立即生效。",
			remove: "删除",
			needsPath: "请先填写目录路径。",
			workspaceTitle: "工作区技能",
			workspaceDesc: "扫描当前会话工作目录下的 .agents/skills 与 .dsh/skills（随会话变化，与上面的全局目录分开）。",
			totalLabel: function(n) { return n + " 个技能"; }
		};
		var en = {
			title: "Global skills",
			guideDesc: "Browse every coding agent's global skills and the workspace skills",
			refresh: "Refresh",
			searchPlaceholder: "Search skills…",
			empty: "No matching skills",
			loading: "Scanning skill directories…",
			errorTitle: "Scan failed",
			broken: "broken link",
			symlink: "symlink",
			entity: "",
			readError: "Read failed",
			copyPath: "Copy path",
			copied: "Copied",
			quote: "Quote",
			quoteBusy: "Composer is busy; try again shortly",
			quoteNoSession: "No active session",
			quoteFailed: "Quote failed",
			quotePlainTitle: "Quote (not in catalog: inserts plain text, no chip)",
			quotePlain: "This skill is not in the session catalog; /name is inserted as plain text (no chip). To make this directory's skills /-invocable: Settings → Skill hub, switch its Catalog on, then refresh.",
			scanLabel: "Scan",
			catalogLabel: "In catalog",
			catalogHint: "The catalog switch does not change any list: it decides whether this directory's skills enter the session skill catalog — /name turns blue, joins the slash menu, and quoting yields a chip. Refresh the page (or start a new session) after toggling.",
			switchesDesc: "The two switches control different things: Scan = appears in the panel and list_skills; In catalog = /name turns blue (slash menu, chip on quote). The panel list only follows Scan — it will not change when you toggle In catalog.",
			inCatalog: "in catalog",
			inCatalogHint: "Registered into this session's skill catalog; typing /name quotes it directly",
			invalidName: "invalid name",
			invalidNameHint: "Skill names allow lowercase letters, digits and hyphens only. Invalid names never enter the model-facing skill catalog and cannot be quoted or slash-invoked.",
			shadowed: "shadowed",
			shadowedHint: "The name is invocable in this session's catalog, but another same-name copy is the effective one; /name does not load this entry.",
			workspaceLabel: "Workspace",
			workspaceCwdHint: "Workspace root",
			nav: "dsh-agent-skill-hub",
			loading: "Loading settings…",
			unavailable: "The settings service is not reachable; edit the profile patch instead.",
			readOnly: "The settings service is not accepting writes right now.",
			saving: "Saving…",
			saved: "Saved",
			builtinTitle: "Directory switches",
			builtinDesc: "Two switches per directory: Scan controls the panel and list_skills; In catalog controls whether /name turns blue. Changes apply immediately.",
			customTitle: "Custom directories",
			customDesc: "Directories configured here are global and apply to every session; the workspace skill directories are separate and follow each session's working directory.",
			pathLabel: "Path",
			labelLabel: "Label",
			add: "Add",
			addDesc: "Add one directory (~ or absolute paths allowed); changes apply immediately.",
			remove: "Remove",
			needsPath: "Enter a directory path first.",
			workspaceTitle: "Workspace skills",
			workspaceDesc: "Scan .agents/skills and .dsh/skills under the active session's working directory (session-bound, separate from the global directories above).",
			totalLabel: function(n) { return n + " skills"; }
		};
		var dictionaries = { zh, en };
		var currentLanguage = "en";
		function t(key) {
			var table = dictionaries[currentLanguage] || dictionaries.en;
			return table[key] !== undefined ? table[key] : en[key];
		}

		var rpcConnection = null;
		function skillHubRpc(endpoint, args) {
			var connection = rpcConnection;
			if (!connection || !connection.rpc || typeof connection.rpc.call !== "function") return Promise.reject(new Error("connection unavailable"));
			return connection.rpc.call("/api", REMOTE_NAMESPACE + "/" + endpoint, { args: args || {} }).then(function(result) {
				if (result && result.ok === true) return result.value;
				throw new Error(result && result.error ? String(result.error.message ?? result.error.code) : "rpc failed");
			});
		}

		/**
		 * Resolve the active session's working directory client-side, so the
		 * host can scan the workspace skill roots. The Gateway maps RPC args to
		 * Remote method parameters by name, and every declared key must be
		 * present — send `null` rather than omitting it.
		 */
		function resolveSessionCwd(ctx, sessionId) {
			try {
				var sessions = ctx.get("sessions");
				if (!sessions || !sessionId) return null;
				// 1) The session list snapshot carries a cwd per entry.
				try {
					var snapshot = sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : null;
					var entry = snapshot && snapshot.byId ? snapshot.byId[sessionId] : null;
					if (entry && typeof entry.cwd === "string" && entry.cwd !== "") return entry.cwd;
				} catch (error) {}
				// 2) The session object itself (scoped context or Session facade).
				try {
					var actx = sessions.scope(sessionId);
					var session = actx && sessions.sessionOf ? sessions.sessionOf(actx) : (actx && actx.session);
					if (session) {
						if (typeof session.cwd === "string" && session.cwd !== "") return session.cwd;
						if (typeof session.workingDirectory === "function") {
							var wd = session.workingDirectory();
							if (typeof wd === "string" && wd !== "") return wd;
						}
					}
				} catch (error) {}
			} catch (error) {}
			return null;
		}

		var PANEL_CSS = `
.sh-panel-root { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden;
  color: var(--dsw-alias-label-primary, #0f1115); background: var(--dsw-alias-bg-layer-1, #ffffff); }
.sh-toolbar { display: flex; align-items: center; gap: 8px; padding: 8px 12px; flex: none;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); }
.sh-toolbar input { flex: 1; min-width: 0; height: 28px; padding: 0 10px; border-radius: 8px;
  border: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); background: var(--dsw-alias-bg-layer-2, #f9fafb);
  color: inherit; outline: none; font-size: 13px; }
.sh-toolbar input:focus { border-color: var(--dsw-alias-brand-primary, #1f6feb); }
.sh-refresh { flex: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary, #81858c);
  cursor: pointer; font-size: 12px; padding: 4px 6px; border-radius: 6px; }
.sh-refresh:hover { background: var(--dsw-alias-bg-layer-2, #f9fafb); color: inherit; }
.sh-cwd { flex: none; display: flex; align-items: center; gap: 4px; padding: 8px 12px 0; font-size: 11px;
  color: var(--dsw-alias-state-idle-primary, #81858c); }
.sh-cwd-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; max-width: 100%; }
.sh-body { flex: 1; min-height: 0; display: flex; overflow: hidden; }
.sh-list { width: 46%; min-width: 220px; max-width: 380px; overflow: auto; border-right: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); }
.sh-agent-label { position: sticky; top: 0; z-index: 1; padding: 10px 12px 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em;
  text-transform: uppercase; color: var(--dsw-alias-state-idle-primary, #81858c);
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); }
.sh-agent-label:hover { color: var(--dsw-alias-label-secondary, #4a4f57); }
.sh-agent-label[data-workspace="true"] { color: var(--dsw-alias-state-success-primary, #12805c); }
.sh-caret { width: 0; height: 0; flex: none; border-left: 4px solid currentColor; border-top: 3px solid transparent;
  border-bottom: 3px solid transparent; }
.sh-caret[data-open="true"] { transform: rotate(90deg); }
.sh-item { padding: 6px 12px; cursor: pointer; }
.sh-item:hover { background: var(--dsw-alias-bg-layer-2, #f2f4f7); }
.sh-item[data-selected="true"] { background: var(--dsw-alias-bg-layer-2, #f2f4f7);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1f6feb) 12%, transparent); }
.sh-item-name { font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 6px; }
.sh-item-quote { margin-left: auto; flex: none; font-size: 11px; padding: 2px 8px; border-radius: 6px;
  border: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-secondary, #4a4f57); cursor: pointer; display: none; }
.sh-item:hover .sh-item-quote { display: inline-block; }
.sh-item[data-selected="true"] .sh-item-quote { background: var(--dsw-alias-bg-layer-1, #ffffff); }
.sh-item-quote:hover { color: var(--dsw-alias-brand-primary, #1f6feb); border-color: var(--dsw-alias-brand-primary, #1f6feb); }
.sh-item-agent { font-size: 11px; color: var(--dsw-alias-state-idle-primary, #81858c); }
.sh-badge { font-size: 10px; padding: 1px 6px; border-radius: 999px; flex: none;
  border: 0.5px solid var(--dsw-alias-border-l2, #e5e7eb); color: var(--dsw-alias-state-idle-primary, #81858c); }
.sh-badge[data-broken="true"] { color: var(--dsw-alias-state-error-primary, #d92d20);
  border-color: var(--dsw-alias-state-error-primary, #d92d20); }
.sh-badge-catalog { color: var(--dsw-alias-state-success-primary, #12805c);
					 background: rgba(18, 128, 92, 0.1);
					 background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #12805c) 12%, transparent); }
.sh-badge-invalid-name { color: var(--dsw-alias-state-warn-primary, #b54708);
					 background: rgba(181, 71, 8, 0.1);
					 background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #b54708) 12%, transparent); }
.sh-item-desc { font-size: 12px; color: var(--dsw-alias-label-secondary, #81858c); margin-top: 2px;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.sh-reader { flex: 1; min-width: 0; overflow: auto; padding: 12px 16px; }
.sh-reader h3 { margin: 0 0 4px; font-size: 15px; }
.sh-reader .sh-reader-path { font-size: 11px; color: var(--dsw-alias-state-idle-primary, #81858c); word-break: break-all; margin-bottom: 10px; }
.sh-quote-button { font-size: 12px; padding: 4px 10px; border-radius: 7px; cursor: pointer; margin-left: 8px;
  border: 0.5px solid var(--dsw-alias-brand-primary, #1f6feb); background: var(--dsw-alias-bg-layer-2, #f2f4f7);
  color: var(--dsw-alias-brand-primary, #1f6feb); }
.sh-reader pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.55;
  color: var(--dsw-alias-label-secondary, #4a4f57); margin: 0; }
.sh-empty, .sh-status { padding: 24px 16px; text-align: center; color: var(--dsw-alias-state-idle-primary, #81858c); font-size: 13px; }
.sh-status[data-error="true"] { color: var(--dsw-alias-state-error-primary, #d92d20); }
`;

		function useSkillData(ctx, sessionId) {
			var stateRef = React.useRef({ status: "loading", skills: [], rootStats: [], catalogAgents: [], workspace: null, error: null });
			var listenersRef = React.useRef(new Set());
			var setState = React.useCallback(function(patch) {
				stateRef.current = Object.assign({}, stateRef.current, patch);
				listenersRef.current.forEach(function(listener) {
					try { listener(); } catch (error) { console.error("[skill-hub] listener failed:", error); }
				});
			}, []);
			var load = React.useCallback(function() {
				setState({ status: "loading", error: null });
				var cwd = resolveSessionCwd(ctx, sessionId);
				skillHubRpc("list", { cwd: cwd }).then(function(value) {
					setState({ status: "ready", skills: value && value.skills || [], rootStats: value && value.rootStats || [],
						catalogAgents: value && value.catalogAgents || [], workspace: value && value.workspace || null });
				}).catch(function(error) {
					setState({ status: "error", error: String(error && error.message || error) });
				});
			}, [ctx, sessionId, setState]);
			var subscribe = React.useCallback(function(listener) {
				listenersRef.current.add(listener);
				return function() { listenersRef.current.delete(listener); };
			}, []);
			var getSnapshot = React.useCallback(function() { return stateRef.current; }, []);
			React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
			React.useEffect(function() { load(); }, [load]);
			React.useEffect(function() {
				var onReset = function() { load(); };
				window.addEventListener("focus", onReset);
				return function() { window.removeEventListener("focus", onReset); };
			}, [load]);
			return { state: stateRef.current, reload: load };
		}

		function readSkill(path, cwd, onDone) {
			return skillHubRpc("read", { globalSkillPath: path, cwd: cwd === undefined ? null : cwd }).then(function(value) {
				if (value && value.ok === true) onDone({ content: value.content, skill: value.skill });
				else onDone({ error: value && value.error || "read failed" });
			}).catch(function(error) {
				onDone({ error: String(error && error.message || error) });
			});
		}

		// Insert `/name ` into the current session's composer. The skill slash
		// spelling renders as a chip and injects the body on submit when the
		// session's own catalog knows the skill; otherwise it stays plain text
		// the agent can follow up on with the read_skill tool.
		// That catalog membership is what this plugin's catalog registration
		// (config catalogAgents / catalogWorkspace / catalogDirs) provides.
		function quoteToChat(ctx, sessionId, skillName) {
			if (!sessionId) return "no-session";
			var sessions = null, conversation = null;
			try {
				sessions = ctx.get("sessions");
				// The input registry lives on the `conversation` service
				// (ConversationController); `uiConversation` is the event/view
				// registry and carries no input face.
				conversation = ctx.get("conversation");
			} catch (error) {}
			if (!sessions || !conversation || !conversation.input || typeof conversation.input.for !== "function") return "no-session";
			var actx = null;
			try { actx = sessions.scope(sessionId); } catch (error) {}
			if (!actx) return "no-session";
			var input = null;
			try { input = conversation.input.for(actx); } catch (error) {}
			if (!input) return "no-session";
			var snapshot = null;
			try { snapshot = input.state.getSnapshot(); } catch (error) {}
			if (snapshot && snapshot.phase !== "plain") return "busy";
			var current = (snapshot && typeof snapshot.draft === "string") ? snapshot.draft : "";
			var insert = "/" + skillName + " ";
			var next = current.trim() === "" ? insert : current.replace(/\s+$/, "") + " " + insert;
			try {
				input.setDraft(next);
				if (typeof input.focus === "function") input.focus();
				return "ok";
			} catch (error) {
				return "failed";
			}
		}

		function isWorkspaceSkill(skill) {
			return typeof skill.agent === "string" && skill.agent.indexOf("workspace-") === 0;
		}

		// ---- Settings page (Settings → Skill hub): own authenticated HTTP
		// route over the settings service, same transport as dsh-secret-firewall.
		var SETTINGS_ROUTE = "skill-hub/api/settings";
		function routeUrl(path) {
			var prefix = globalThis.__DSH_REMOTE_CHANNEL_BOOT__ !== undefined ? "remote/" : "";
			return new URL(prefix + path.replace(/^\/+/, ""), new URL(".", document.baseURI));
		}
		function settingsRequest(method, body) {
			return fetch(routeUrl(SETTINGS_ROUTE), {
				method: method,
				headers: body !== undefined ? { "content-type": "application/json" } : undefined,
				body: body !== undefined ? JSON.stringify(body) : undefined,
			}).then(function(response) {
				return response.json().then(function(payload) {
					if (!response.ok || payload.ok === false) {
						throw new Error(payload && payload.error ? String(payload.error.message ?? payload.error.code) : "HTTP " + response.status);
					}
					return payload;
				});
			});
		}

		var SETTINGS_CSS = [
			".shset-page { color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; max-width: 640px; }",
			".shset-title { font-size: 15px; font-weight: 600; margin: 0 0 4px; }",
			".shset-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }",
			".shset-row-main { min-width: 0; }",
			".shset-row-title { font-weight: 600; }",
			".shset-row-desc { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 2px; }",
			".shset-path { font-size: 11px; color: var(--dsw-alias-state-idle-primary); word-break: break-all; margin-top: 2px; }",
			".shset-switch { flex: none; width: 38px; height: 22px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); position: relative; cursor: pointer; padding: 0; margin-top: 2px; }",
			".shset-switch[aria-checked=\"true\"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }",
			".shset-switch[disabled] { cursor: default; opacity: .6; }",
			".shset-switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: left .15s ease; }",
			".shset-switch[aria-checked=\"true\"] .shset-switch-knob { left: 18px; }",
			".shset-input { min-width: 0; font: inherit; font-size: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; padding: 4px 8px; }",
			".shset-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }",
			".shset-input[data-kind=\"path\"] { flex: 1; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }",
			".shset-input[data-kind=\"label\"] { width: 140px; flex: none; }",
			".shset-custom-fields { display: flex; align-items: center; gap: 6px; margin-top: 6px; min-width: 0; }",
			".shset-button { flex: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; border-radius: 7px; padding: 4px 10px; cursor: pointer; }",
			".shset-button:hover { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }",
			".shset-button[disabled] { cursor: default; opacity: .6; }",
			".shset-switches { display: flex; gap: 12px; align-items: center; flex: none; }",
			".shset-mini { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 10px; color: var(--dsw-alias-label-secondary); }",
			".sh-item-quote[data-plain=\"true\"] { opacity: .55; }",
			".shset-note { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-top: 8px; }",
			".shset-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; margin-top: 8px; }",
			".shset-ok { color: var(--dsw-alias-state-success-primary); font-size: 12px; margin-top: 8px; }",
		].join("\n");

		function SettingsSwitch(props) {
			return React.createElement("button", {
				type: "button",
				className: "shset-switch",
				role: "switch",
				"aria-checked": props.enabled ? "true" : "false",
				disabled: props.disabled === true,
				onClick: props.onToggle,
			}, React.createElement("span", { className: "shset-switch-knob" }));
		}

		function SettingsHubPage() {
			var viewState = React.useState(undefined);
			var view = viewState[0];
			var setView = viewState[1];
			var builtInsState = React.useState([]);
			var builtIns = builtInsState[0];
			var setBuiltIns = builtInsState[1];
			var catalogState = React.useState({ agents: [], dirs: [] });
			var catalogEffective = catalogState[0];
			var setCatalogEffective = catalogState[1];
			var failedState = React.useState(null);
			var failed = failedState[0];
			var setFailed = failedState[1];
			var busyState = React.useState(false);
			var busy = busyState[0];
			var setBusy = busyState[1];
			var savedAtState = React.useState(0);
			var savedAt = savedAtState[0];
			var setSavedAt = savedAtState[1];
			var errorState = React.useState(null);
			var error = errorState[0];
			var setError = errorState[1];
			var noticeState = React.useState(null);
			var notice = noticeState[0];
			var setNotice = noticeState[1];
			var addPathState = React.useState("");
			var addPath = addPathState[0];
			var setAddPath = addPathState[1];
			var addLabelState = React.useState("");
			var addLabel = addLabelState[0];
			var setAddLabel = addLabelState[1];
			var labelDraftsState = React.useState({});
			var labelDrafts = labelDraftsState[0];
			var setLabelDrafts = labelDraftsState[1];
			var pathDraftsState = React.useState({});
			var pathDrafts = pathDraftsState[0];
			var setPathDrafts = pathDraftsState[1];
			var viewRef = React.useRef(undefined);
			viewRef.current = view;

			var refresh = React.useCallback(function() {
				return settingsRequest("GET").then(function(payload) {
					setFailed(null);
					setView({ value: payload.view && payload.view.value || {}, revision: payload.view && payload.view.revision, writable: payload.view.writable !== false });
					setBuiltIns(Array.isArray(payload.builtIns) ? payload.builtIns : []);
					setCatalogEffective(payload.catalog && Array.isArray(payload.catalog.agents) ? { agents: payload.catalog.agents, dirs: Array.isArray(payload.catalog.dirs) ? payload.catalog.dirs : [] } : { agents: [], dirs: [] });
				}).catch(function(err) {
					setFailed(String(err && err.message || err));
				});
			}, []);
			React.useEffect(function() { refresh(); }, [refresh]);

			var savePatch = React.useCallback(function(patch) {
				var current = viewRef.current;
				if (current === undefined || current.writable === false) return Promise.resolve(false);
				setBusy(true);
				setError(null);
				return settingsRequest("POST", { patch: patch, expectedRevision: current.revision }).then(function(payload) {
					setView({ value: payload.view && payload.view.value || {}, revision: payload.view && payload.view.revision, writable: payload.view.writable !== false });
					setBuiltIns(Array.isArray(payload.builtIns) ? payload.builtIns : []);
					setCatalogEffective(payload.catalog && Array.isArray(payload.catalog.agents) ? { agents: payload.catalog.agents, dirs: Array.isArray(payload.catalog.dirs) ? payload.catalog.dirs : [] } : { agents: [], dirs: [] });
					setSavedAt(Date.now());
					return true;
				}).catch(function(err) {
					setError(String(err && err.message || err));
					return refresh().then(function() { return false; });
				}).finally(function() { setBusy(false); });
			}, [refresh]);
			var saveDirs = React.useCallback(function(nextEntries) {
				return savePatch({ dirs: nextEntries });
			}, [savePatch]);
			var catalogAgentsOf = function() {
				return catalogEffective.agents;
			};
			var catalogDirsOf = function() {
				return catalogEffective.dirs;
			};
			var toggleBuiltinCatalog = function(row) {
				var current = catalogAgentsOf();
				var has = current.some(function(id) { return id.toLowerCase() === row.id.toLowerCase(); });
				var next = has ? current.filter(function(id) { return id.toLowerCase() !== row.id.toLowerCase(); }) : current.concat([row.id]);
				void savePatch({ catalogAgents: next });
			};
			var toggleCustomCatalog = function(entry) {
				var current = catalogDirsOf();
				var has = current.some(function(dir) { return dir === entry.path; });
				var next = has ? current.filter(function(dir) { return dir !== entry.path; }) : current.concat([entry.path]);
				void savePatch({ catalogDirs: next });
			};

			// The server classifies every configured entry: `builtin` carries the
			// built-in root id it toggles, or null for a custom directory.
			var entries = Array.isArray(view && view.value && view.value.dirs) ? view.value.dirs.slice() : [];
			var writable = view !== undefined && view.writable === true;

			var flash = function(message) {
				setNotice(message);
				window.setTimeout(function() { setNotice(null); }, 2000);
			};
			var commit = function(nextEntries, doneMessage) {
				void saveDirs(nextEntries.map(function(entry) {
					return { path: entry.path, enabled: entry.enabled !== false, label: entry.label || "" };
				})).then(function(ok) { if (ok === true && doneMessage !== undefined) flash(doneMessage); });
			};

			var toggleBuiltin = function(row) {
				var kept = entries.filter(function(entry) { return entry.builtin !== row.id; });
				kept.push({ path: row.path, enabled: !row.enabled, label: "" });
				commit(kept);
			};
			var toggleCustom = function(index) {
				var next = entries.slice();
				if (next[index] !== undefined) next[index] = { path: next[index].path, enabled: !(next[index].enabled !== false), label: next[index].label || "" };
				commit(next);
			};
			var removeCustom = function(index) {
				commit(entries.filter(function(entry, i) { return i !== index; }));
			};
			var commitLabel = function(index) {
				var next = entries.slice();
				if (next[index] === undefined) return;
				var draft = labelDrafts["row:" + index];
				next[index] = { path: next[index].path, enabled: next[index].enabled !== false, label: typeof draft === "string" ? draft.trim() : (next[index].label || "") };
				setLabelDrafts(function(previous) { var copy = Object.assign({}, previous); delete copy["row:" + index]; return copy; });
				commit(next);
			};
			var commitPath = function(index) {
				var next = entries.slice();
				if (next[index] === undefined) return;
				var draft = pathDrafts["row:" + index];
				var value = typeof draft === "string" ? draft.trim() : next[index].path;
				setPathDrafts(function(previous) { var copy = Object.assign({}, previous); delete copy["row:" + index]; return copy; });
				if (value === "" || value === next[index].path) return;
				next[index] = { path: value, enabled: next[index].enabled !== false, label: next[index].label || "" };
				commit(next);
			};
			var addDirectory = function() {
				var path = addPath.trim();
				if (path === "") { flash(t("needsPath")); return; }
				var next = entries.slice();
				next.push({ path: path, enabled: true, label: addLabel.trim() });
				setAddPath("");
				setAddLabel("");
				commit(next);
			};

			var children = [];
			children.push(React.createElement("style", null, SETTINGS_CSS));
			children.push(React.createElement("h2", { className: "shset-title" }, t("nav")));
			children.push(React.createElement("div", { className: "shset-note" }, t("switchesDesc")));
			if (failed !== null && view === undefined) {
				children.push(React.createElement("p", { className: "shset-error" }, t("unavailable") + " " + failed));
				return React.createElement("div", { className: "shset-page" }, children);
			}
			if (view === undefined) {
				children.push(React.createElement("p", { className: "shset-note" }, t("loading")));
				return React.createElement("div", { className: "shset-page" }, children);
			}

			// Built-in directory switches.
			children.push(React.createElement("div", { className: "shset-row" },
				React.createElement("div", { className: "shset-row-main" },
					React.createElement("div", { className: "shset-row-title" }, t("builtinTitle")),
					React.createElement("div", { className: "shset-row-desc" }, t("builtinDesc")))
			));
			for (var b = 0; b < builtIns.length; b++) {
				(function(row) {
					var inCatalog = catalogAgentsOf().some(function(id) { return id.toLowerCase() === row.id.toLowerCase(); });
					children.push(React.createElement("div", { className: "shset-row", key: "builtin:" + row.id + ":" + row.path },
						React.createElement("div", { className: "shset-row-main" },
							React.createElement("div", { className: "shset-row-title" }, row.label),
							React.createElement("div", { className: "shset-path" }, row.path)),
						React.createElement("div", { className: "shset-switches" },
							React.createElement("label", { className: "shset-mini" },
								React.createElement(SettingsSwitch, { enabled: row.enabled === true, disabled: busy || !writable, onToggle: function() { toggleBuiltin(row); } }),
								React.createElement("span", null, t("scanLabel"))),
							React.createElement("label", { className: "shset-mini", title: t("catalogHint") },
								React.createElement(SettingsSwitch, { enabled: inCatalog, disabled: busy || !writable, onToggle: function() { toggleBuiltinCatalog(row); } }),
								React.createElement("span", null, t("catalogLabel")))
						)
					));
				})(builtIns[b]);
			}

			// Custom directories from the config entries.
			children.push(React.createElement("div", { className: "shset-row" },
				React.createElement("div", { className: "shset-row-main" },
					React.createElement("div", { className: "shset-row-title" }, t("customTitle")),
					React.createElement("div", { className: "shset-row-desc" }, t("customDesc")))
			));
			var customCount = 0;
			for (var e = 0; e < entries.length; e++) {
				(function(entry, index) {
					if (entry.builtin !== null && entry.builtin !== undefined) return;
					customCount += 1;
					var labelValue = labelDrafts["row:" + index] !== undefined ? labelDrafts["row:" + index] : (entry.label || "");
					var pathValue = pathDrafts["row:" + index] !== undefined ? pathDrafts["row:" + index] : entry.path;
					var inCatalogDir = catalogDirsOf().some(function(dir) { return dir === entry.path; });
					var fields = React.createElement("div", { className: "shset-custom-fields" },
						React.createElement(SettingsSwitch, { enabled: entry.enabled !== false, disabled: busy || !writable, onToggle: function() { toggleCustom(index); } }),
						React.createElement("label", { className: "shset-mini", title: t("catalogHint") },
							React.createElement(SettingsSwitch, { enabled: inCatalogDir, disabled: busy || !writable, onToggle: function() { toggleCustomCatalog(entry); } }),
							React.createElement("span", null, t("catalogLabel"))),
						React.createElement("input", {
							className: "shset-input", "data-kind": "path", spellCheck: false,
							value: pathValue, placeholder: t("pathLabel"), disabled: busy || !writable,
							onChange: function(event) { setPathDrafts(function(previous) { return Object.assign({}, previous, { ["row:" + index]: event.target.value }); }); },
							onBlur: function() { commitPath(index); },
						}),
						React.createElement("input", {
							className: "shset-input", "data-kind": "label", spellCheck: false,
							value: labelValue, placeholder: t("labelLabel"), disabled: busy || !writable,
							onChange: function(event) { setLabelDrafts(function(previous) { return Object.assign({}, previous, { ["row:" + index]: event.target.value }); }); },
							onBlur: function() { commitLabel(index); },
						}),
						React.createElement("button", { type: "button", className: "shset-button", disabled: busy || !writable, onClick: function() { removeCustom(index); } }, t("remove"))
					);
					var main = React.createElement("div", { className: "shset-row-main" }, fields);
					children.push(React.createElement("div", { className: "shset-row", key: "custom:" + index + ":" + entry.path }, main));
				})(entries[e], e);
			}

			// Add-one-directory form.
			children.push(React.createElement("div", { className: "shset-row" },
				React.createElement("div", { className: "shset-row-main" },
					React.createElement("div", { className: "shset-row-title" }, t("add")),
					React.createElement("div", { className: "shset-row-desc" }, t("addDesc")),
					React.createElement("div", { className: "shset-custom-fields" },
						React.createElement("input", {
							className: "shset-input", "data-kind": "path", spellCheck: false,
							value: addPath, placeholder: t("pathLabel"), disabled: busy || !writable,
							onChange: function(event) { setAddPath(event.target.value); },
						}),
						React.createElement("input", {
							className: "shset-input", "data-kind": "label", spellCheck: false,
							value: addLabel, placeholder: t("labelLabel"), disabled: busy || !writable,
							onChange: function(event) { setAddLabel(event.target.value); },
						}),
						React.createElement("button", { type: "button", className: "shset-button", disabled: busy || !writable, onClick: addDirectory }, t("add")))),
				null
			));

			// Workspace master switch (workspace directories are separate).
			var workspaceEnabled = view.value.workspaceScan !== false;
			children.push(React.createElement("div", { className: "shset-row" },
				React.createElement("div", { className: "shset-row-main" },
					React.createElement("div", { className: "shset-row-title" }, t("workspaceTitle")),
					React.createElement("div", { className: "shset-row-desc" }, t("workspaceDesc"))),
				React.createElement(SettingsSwitch, {
					enabled: workspaceEnabled, disabled: busy || !writable,
					onToggle: function() {
						var current = viewRef.current;
						if (current === undefined || current.writable === false) return;
						setBusy(true);
						setError(null);
						settingsRequest("POST", { patch: { workspaceScan: !workspaceEnabled }, expectedRevision: current.revision }).then(function(payload) {
							setView({ value: payload.view && payload.view.value || {}, revision: payload.view && payload.view.revision, writable: payload.view.writable !== false });
							setSavedAt(Date.now());
						}).catch(function(err) { setError(String(err && err.message || err)); return refresh(); }).finally(function() { setBusy(false); });
					}
				})
			));

			children.push(React.createElement("div", { className: "shset-note" },
				view.writable === false ? t("readOnly") : (busy ? t("saving") : (error !== null ? React.createElement("span", { className: "shset-error" }, error) : (savedAt > 0 ? React.createElement("span", { className: "shset-ok" }, t("saved")) : null)))));
			if (notice !== null) children.push(React.createElement("div", { className: "shset-note" }, notice));
			if (customCount === 0) children.push(React.createElement("div", { className: "shset-note" }, "—"));

			return React.createElement("div", { className: "shset-page" }, children);
		}

		function SkillHubPanel(props) {
			var ctx = props.ctx;
			var sessionId = props.sessionId;
			var data = useSkillData(ctx, sessionId);
			var queryState = React.useState("");
			var query = queryState[0];
			var setQuery = queryState[1];
			var selectedState = React.useState(null);
			var selected = selectedState[0];
			var setSelected = selectedState[1];
			var bodyState = React.useState({ status: "idle" });
			var body = bodyState[0];
			var setBody = bodyState[1];
			var copiedState = React.useState(false);
			var copied = copiedState[0];
			var setCopied = copiedState[1];
			var collapsedState = React.useState(null);
			var collapsedRef = collapsedState[0];
			var setCollapsed = collapsedState[1];
			var noticeState = React.useState(null);
			var notice = noticeState[0];
			var setNotice = noticeState[1];

			var collapsed = collapsedRef === null ? new Set() : collapsedRef;
			var toggleAgent = React.useCallback(function(label) {
				setCollapsed(function(previous) {
					var source = previous === null ? new Set() : new Set(previous);
					if (source.has(label)) source.delete(label); else source.add(label);
					return source;
				});
			}, [setCollapsed]);

			var quote = React.useCallback(function(skill) {
				var outcome = quoteToChat(ctx, sessionId, skill.name);
				var failure = outcome === "busy" ? t("quoteBusy")
					: outcome === "no-session" ? t("quoteNoSession")
					: outcome === "ok" ? null
					: t("quoteFailed");
				var effective = outcome === "ok" && skill.inCatalog === true && skill.winsCatalog !== false;
				var message = failure !== null ? failure : (effective ? null : t("quotePlain"));
				setNotice(message);
				if (message !== null) window.setTimeout(function() { setNotice(null); }, failure !== null ? 2000 : 5000);
			}, [ctx, sessionId, setNotice]);

			var skills = data.state.skills;
			var workspaceCwd = data.state.workspace && typeof data.state.workspace.cwd === "string" && data.state.workspace.cwd !== ""
				? data.state.workspace.cwd : null;
			var filtered = React.useMemo(function() {
				var needle = query.trim().toLowerCase();
				if (needle === "") return skills;
				return skills.filter(function(skill) {
					return skill.name.toLowerCase().indexOf(needle) !== -1
						|| skill.description.toLowerCase().indexOf(needle) !== -1
						|| skill.agentLabel.toLowerCase().indexOf(needle) !== -1;
				});
			}, [skills, query]);

			var byAgent = React.useMemo(function() {
				var map = new Map();
				for (var i = 0; i < filtered.length; i++) {
					var skill = filtered[i];
					var bucket = map.get(skill.agentLabel);
					if (bucket === undefined) { bucket = { agentId: skill.agent, skills: [] }; map.set(skill.agentLabel, bucket); }
					bucket.skills.push(skill);
				}
				// Workspace sources first, then the global agents in scan order.
				var entries = Array.from(map.entries());
				entries.sort(function(left, right) {
					var lw = isWorkspaceSkill(left[1].skills[0]) ? 0 : 1;
					var rw = isWorkspaceSkill(right[1].skills[0]) ? 0 : 1;
					return lw - rw;
				});
				return entries;
			}, [filtered]);

			var select = React.useCallback(function(skill) {
				setSelected(skill);
				setBody({ status: "loading" });
				readSkill(skill.path, workspaceCwd, function(result) {
					setBody(result.error !== undefined ? { status: "error", error: result.error } : { status: "ready", content: result.content });
				});
			}, [setSelected, setBody, workspaceCwd]);

			var copyPath = React.useCallback(function() {
				if (selected === null) return;
				var done = function() { setCopied(true); window.setTimeout(function() { setCopied(false); }, 1200); };
				if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(selected.path).then(done, done);
				else done();
			}, [selected, setCopied]);

			var items = [];
			byAgent.forEach(function(pair) {
				var label = pair[0];
				var bucket = pair[1];
				var isWorkspace = isWorkspaceSkill(bucket.skills[0]);
				var isCollapsed = collapsed.has(label);
					// 「已入目录」badge: group-level when every row is invocable AND
					// effective (no same-name shadowing); per-row otherwise.
					// `inCatalog` comes from the live registry (undefined = registry
					// unknown → hide); `winsCatalog` marks the copy the registry
					// actually serves for the name.
					var allInCatalog = bucket.skills.every(function(skill) {
						return skill.inCatalog === true && skill.winsCatalog !== false;
					});
				items.push(React.createElement("div", {
					key: "agent:" + label,
					className: "sh-agent-label",
					"data-workspace": isWorkspace ? "true" : "false",
					title: isWorkspace && workspaceCwd !== null ? t("workspaceCwdHint") + ": " + workspaceCwd : undefined,
					onClick: function() { toggleAgent(label); }
				},
					React.createElement("span", { className: "sh-caret", "data-open": isCollapsed ? "false" : "true" }),
					React.createElement("span", null, label + " (" + bucket.skills.length + ")"),
					allInCatalog
						? React.createElement("span", { className: "sh-badge sh-badge-catalog", title: t("inCatalogHint") }, t("inCatalog"))
						: null
				));
				if (!isCollapsed) for (var i = 0; i < bucket.skills.length; i++) {
					(function(skill) {
						var badge = null;
						if (skill.status === "broken") badge = React.createElement("span", { className: "sh-badge", "data-broken": "true" }, t("broken"));
						else if (skill.status === "symlink") badge = React.createElement("span", { className: "sh-badge" }, t("symlink"));
						var catalogBadge = null;
						if (!allInCatalog && skill.inCatalog === true) {
							catalogBadge = skill.winsCatalog === false
								? React.createElement("span", { className: "sh-badge", title: t("shadowedHint") }, t("shadowed"))
								: React.createElement("span", { className: "sh-badge sh-badge-catalog", title: t("inCatalogHint") }, t("inCatalog"));
						}
						var nameBadge = skill.nameValid === false
							? React.createElement("span", { className: "sh-badge sh-badge-invalid-name", title: t("invalidNameHint") }, t("invalidName"))
							: null;
						items.push(React.createElement("div", {
							key: skill.path,
							className: "sh-item",
							"data-selected": selected !== null && selected.path === skill.path ? "true" : "false",
							onClick: function() { select(skill); }
						},
							React.createElement("div", { className: "sh-item-name" },
								React.createElement("span", null, skill.name),
								badge,
								catalogBadge,
								nameBadge,
								React.createElement("button", {
									className: "sh-item-quote",
									title: skill.inCatalog === true && skill.winsCatalog !== false ? t("quote") : t("quotePlainTitle"),
									"data-plain": skill.inCatalog === true && skill.winsCatalog !== false ? "false" : "true",
									onClick: function(event) {
										event.stopPropagation();
										quote(skill);
									}
								}, t("quote"))
							),
							skill.description !== ""
								? React.createElement("div", { className: "sh-item-desc" }, skill.description)
								: null
						));
					})(bucket.skills[i]);
				}
			});

			var reader = null;
			if (selected === null) {
				reader = React.createElement("div", { className: "sh-empty" }, t("searchPlaceholder"));
			} else if (body.status === "loading") {
				reader = React.createElement("div", { className: "sh-status" }, t("loading"));
			} else if (body.status === "error") {
				reader = React.createElement("div", { className: "sh-status", "data-error": "true" }, t("readError") + ": " + body.error);
			} else {
				reader = React.createElement("div", { className: "sh-reader" },
					React.createElement("h3", null,
						selected.name,
						React.createElement("button", {
							className: "sh-quote-button",
							onClick: function() { quote(selected); }
						}, t("quote"))
					),
					React.createElement("div", { className: "sh-reader-path" },
						React.createElement("span", null, selected.path + " · "),
						React.createElement("button", { className: "sh-refresh", onClick: copyPath }, copied ? t("copied") : t("copyPath"))
					),
					React.createElement("pre", null, body.content !== undefined ? body.content : "")
				);
			}

			var statusLine = null;
			if (data.state.status === "loading") statusLine = React.createElement("div", { className: "sh-status" }, t("loading"));
			else if (data.state.status === "error") statusLine = React.createElement("div", { className: "sh-status", "data-error": "true" }, t("errorTitle") + ": " + data.state.error);
			else if (filtered.length === 0) statusLine = React.createElement("div", { className: "sh-empty" }, t("empty"));

			var cwdLine = null;
			if (workspaceCwd !== null) {
				cwdLine = React.createElement("div", { className: "sh-cwd", title: t("workspaceCwdHint") + ": " + workspaceCwd },
					React.createElement("span", null, t("workspaceLabel")),
					React.createElement("span", { className: "sh-cwd-path" }, workspaceCwd)
				);
			}

			return React.createElement("div", { className: "sh-panel-root" },
				React.createElement("style", null, PANEL_CSS),
				React.createElement("div", { className: "sh-toolbar" },
					React.createElement("input", {
						value: query,
						placeholder: t("searchPlaceholder"),
						onChange: function(event) { setQuery(event.target.value); }
					}),
					React.createElement("button", { className: "sh-refresh", onClick: data.reload }, t("refresh"))
				),
				cwdLine,
				React.createElement("div", { className: "sh-body" },
					React.createElement("div", { className: "sh-list" },
						statusLine,
						notice !== null ? React.createElement("div", { className: "sh-status" }, notice) : null,
						items,
						data.state.status === "ready" && filtered.length > 0
							? React.createElement("div", { className: "sh-agent-label" }, t("totalLabel")(filtered.length))
							: null
					),
					reader
				)
			);
		}

		function PanelIcon(props) {
			var size = props && typeof props.size === "number" ? props.size : 16;
			return React.createElement("svg", {
				width: size, height: size, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true
			}, React.createElement("path", {
				d: "M8 1.5 1.8 5 8 8.5 14.2 5 8 1.5z",
				fill: "currentColor", opacity: 0.9
			}), React.createElement("path", {
				d: "M2 8.2l6 3.3 6-3.3M2 11.4l6 3.3 6-3.3",
				stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round", opacity: 0.65, fill: "none"
			}));
		}

		var guideIcon = function(size) { return PanelIcon({ size: size }); };

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, dictionaries), "skill-hub: dictionaries");
			try {
				// subscribe() 只在语言变化时回调;初次必须显式读快照,否则面板永远停在 en。
				// active 可能是 zh / zh-CN 一类 tag,归一化到字典键。
				var syncLanguage = function() {
					try {
						var active = ctx.locale.getSnapshot().active;
						currentLanguage = typeof active === "string" && active.indexOf("zh") === 0 ? "zh"
							: (typeof active === "string" && dictionaries[active] !== undefined ? active : "en");
					} catch (error) {}
				};
				var observed = ctx.locale.subscribe(syncLanguage);
				syncLanguage();
				if (observed && typeof observed === "function") ctx.effect(() => observed, "skill-hub: locale watch");
			} catch (error) {}
			// Connection arrives with the page; capture it lazily on first use.
			ctx.effect(() => {
				var service = null;
				try { service = ctx.get("connection"); } catch (error) {}
				var adopt = function(candidate) {
					if (candidate && candidate.rpc && typeof candidate.rpc.call === "function") rpcConnection = candidate;
				};
				adopt(service);
				if (!rpcConnection && typeof ctx.inject === "function") {
					ctx.inject(["connection"], function(connectionCtx) {
						try { adopt(connectionCtx.get("connection")); } catch (error) {}
					});
				}
				return function() { rpcConnection = null; };
			}, "skill-hub: connection capture");

			// Stage one: the tab type. Stage two: the keyed body seat.
			ctx.effect(() => {
				if (typeof ctx.inject !== "function") return;
				var disposers = [];
				ctx.inject(["sidebarRight", "sidebarRightTabs"], function(nativeCtx) {
					var tabs = nativeCtx.get("sidebarRightTabs");
					var sidebar = nativeCtx.get("sidebarRight");
					if (!tabs || !sidebar) return;
					disposers.push(tabs.register({
						id: PAGE_ID,
						kind: PAGE_KIND,
						keepMounted: true,
						priority: "extension",
						title: function() { return t("title"); },
						guide: [{
							id: "skill-hub",
							order: 80,
							title: function() { return t("title"); },
							description: function() { return t("guideDesc"); },
							icon: guideIcon
						}]
					}));
					disposers.push(ctx.slots.register({
						name: "sidebar.right.pane.tab",
						key: PAGE_ID,
						inject: function(sessionId) { return { ctx: ctx, sessionId: sessionId }; }
					}, SkillHubPanel));
				});
				return function() {
					for (var i = disposers.length - 1; i >= 0; i--) {
						try { disposers[i](); } catch (error) {}
					}
				};
			}, "skill-hub: panel tab");

			// Settings → Skill hub: section row + nav icon (same slot family as
			// dsh-secret-firewall; the page talks to the host's own HTTP route).
			ctx.effect(() => {
				ctx.slots.inject("settings.section.icon", () => ctx.slots.register({
					name: "settings.section.icon",
					id: "dsh-agent-skill-hub",
					order: 130,
					label: () => t("nav"),
				}, ({ size }) => PanelIcon({ size })));
				ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: "dsh-agent-skill-hub",
					order: 130,
					label: () => t("nav"),
				}, SettingsHubPage));
			}, "skill-hub: settings section");
		}

		var inject = ["slots", "locale", "sessions", "uiConversation"];
		var name = "skill-hub";
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
