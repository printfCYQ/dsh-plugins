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
	id: "dsh-skill-hub",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		var React = require("react");

		var NS = "skill-hub";
		var REMOTE_NAMESPACE = "skillHub";
		var PAGE_KIND = "dsh-skill-hub:panel";
		var PAGE_ID = "dsh-skill-hub/panel";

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
			inCatalog: "已入目录",
			inCatalogHint: "已注册进当前会话的技能目录：输入 /名称 即可直接引用",
			invalidName: "名称不合规",
			invalidNameHint: "技能名只允许小写字母、数字和连字符。不合规的技能不会进入模型技能目录，无法被引用或通过 / 调用。",
			shadowed: "同名未生效",
			shadowedHint: "该名称在当前会话技能目录中可引用，但生效的是另一个同名副本；/名称 实际加载的不是本条目。",
			workspaceLabel: "工作区",
			workspaceCwdHint: "工作区根目录",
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
			inCatalog: "in catalog",
			inCatalogHint: "Registered into this session's skill catalog; typing /name quotes it directly",
			invalidName: "invalid name",
			invalidNameHint: "Skill names allow lowercase letters, digits and hyphens only. Invalid names never enter the model-facing skill catalog and cannot be quoted or slash-invoked.",
			shadowed: "shadowed",
			shadowedHint: "The name is invocable in this session's catalog, but another same-name copy is the effective one; /name does not load this entry.",
			workspaceLabel: "Workspace",
			workspaceCwdHint: "Workspace root",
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
				var message = outcome === "ok" ? null
					: outcome === "busy" ? t("quoteBusy")
					: outcome === "no-session" ? t("quoteNoSession")
					: t("quoteFailed");
				setNotice(message);
				if (message !== null) window.setTimeout(function() { setNotice(null); }, 2000);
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
									title: t("quote"),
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
		}

		var inject = ["slots", "locale", "sessions", "uiConversation"];
		var name = "skill-hub";
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
