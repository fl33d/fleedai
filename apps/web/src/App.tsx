import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Archive, ArrowDown, ArrowRight, Check,
  CheckCircle2, ChevronDown, ChevronRight, Clock3, Cpu, Database,
  FileUp, Fingerprint, Globe2, Layers3, LockKeyhole, PanelRightOpen,
  MessageSquare, Network, PanelLeftClose,
  PanelLeftOpen, Pin, Plus, RefreshCw, Search, Send, Settings2,
  ShieldCheck, Workflow, X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, type GatewayStatus, type MemoryItem, type ModelCard, type RunResult, type StatusResponse } from "./api";

type View = "chat" | "runs" | "memory" | "models" | "settings";
type Mode = "quick" | "normal" | "deep";
type SearchItem = { label: string; meta: string; view?: View; run?: RunResult };

const viewItems: Array<{ id: View; label: string; icon: typeof MessageSquare }> = [
  { id: "chat", label: "Workbench", icon: MessageSquare },
  { id: "runs", label: "All tasks", icon: Clock3 },
  { id: "memory", label: "Knowledge", icon: Database },
  { id: "models", label: "Models", icon: Cpu },
  { id: "settings", label: "Settings", icon: Settings2 },
];

function App() {
  const [view, setView] = useState<View>("chat");
  const [mode, setMode] = useState<Mode>("normal");
  const [strategy, setStrategy] = useState("smart");
  const [prompt, setPrompt] = useState("");
  const [includeMemory, setIncludeMemory] = useState(false);
  const [searchRequested, setSearchRequested] = useState(false);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [statusLoadFailed, setStatusLoadFailed] = useState(false);
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [imports, setImports] = useState<any[]>([]);
  const [modelCatalog, setModelCatalog] = useState<ModelCard[]>([]);
  const [modelGateways, setModelGateways] = useState<GatewayStatus[]>([]);
  const [modelCatalogLoading, setModelCatalogLoading] = useState(false);
  const [modelCatalogError, setModelCatalogError] = useState("");
  const [modelCatalogReload, setModelCatalogReload] = useState(0);
  const [modelSearch, setModelSearch] = useState("");
  const [modelFilters, setModelFilters] = useState<string[]>([]);
  const [minimumContext, setMinimumContext] = useState("0");
  const [currentRun, setCurrentRun] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const previousInspectorFocusRef = useRef<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState({ recents: true, folders: false, workspaces: false, models: false, knowledge: false });
  const [pinned, setPinned] = useState<string[]>([]);

  const gatewayReachable = status?.gateway?.reachable === true;
  const gatewayConfigured = status?.gateway?.configured === true;
  const gatewayChecking = status === null && !statusLoadFailed;
  const gatewayStatus = gatewayChecking
    ? "checking"
    : statusLoadFailed || status?.gateway?.reachable == null
      ? "unknown"
      : gatewayReachable
        ? "online"
        : gatewayConfigured
          ? "offline"
          : "unconfigured";
  const gatewayLabel = gatewayChecking
    ? "Checking"
    : statusLoadFailed || status?.gateway?.reachable == null
      ? "Status unknown"
      : gatewayReachable
        ? status?.gateway?.ready_models == null
          ? "Catalogue reachable"
          : String(status.gateway.ready_models) + " reported ready"
        : gatewayConfigured
          ? "Unreachable"
          : "Not configured";
  const gatewayDetail = gatewayChecking
    ? "Checking the configured gateway endpoints"
    : statusLoadFailed || status?.gateway?.reachable == null
      ? "The gateway state could not be verified"
      : gatewayReachable
        ? status?.gateway?.ready_models == null
          ? String(status?.gateway?.catalogued_models ?? 0) + " models catalogued; readiness unverified"
          : String(status.gateway.ready_models) + " models reported ready"
        : gatewayConfigured
          ? "Configured, but no endpoint is reachable"
          : "No model gateway is configured";
  const searchConfigured = Boolean(status?.search?.configured);
  const pendingCount = memories.length;
  const visibleModels = modelCatalog.filter((model) => {
    const search = modelSearch.trim().toLowerCase();
    const matchesSearch = !search || [
      model.name, model.model_id, model.provider, model.gateway_name, model.execution_status,
    ].some((value) => String(value || "").toLowerCase().includes(search));
    const matchesCapabilities = modelFilters.every((capability) => model.capabilities.includes(capability));
    const minimum = Number(minimumContext);
    const matchesContext = !minimum || (model.context_length ?? 0) >= minimum;
    return matchesSearch && matchesCapabilities && matchesContext;
  });
  const readyModelCount = modelCatalog.filter((model) => model.available === true).length;
  const unverifiedModelCount = modelCatalog.filter((model) => model.available === null).length;
  const reachableGatewayCount = modelGateways.filter((gateway) => gateway.reachable).length;

  async function refresh() {
    const [statusResult, runsResult, memoriesResult, importsResult] = await Promise.allSettled([
      api.status(), api.runs(), api.memories("pending"), api.imports(),
    ]);
    const failures: string[] = [];
    if (statusResult.status === "fulfilled") {
      setStatus(statusResult.value);
      setStatusLoadFailed(false);
    } else {
      setStatusLoadFailed(true);
      failures.push("Connection status could not be refreshed");
    }
    if (runsResult.status === "fulfilled") setRuns(runsResult.value.data);
    else failures.push("Task history could not be refreshed");
    if (memoriesResult.status === "fulfilled") setMemories(memoriesResult.value.data);
    else failures.push("Knowledge items could not be refreshed");
    if (importsResult.status === "fulfilled") setImports(importsResult.value.data);
    else failures.push("Imports could not be refreshed");
    setError(failures.length ? failures.join(" · ") : "");
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 12000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (view !== "models") return;
    let cancelled = false;
    setModelCatalogLoading(true);
    setModelCatalogError("");
    api.models().then((registry) => {
      if (cancelled) return;
      setModelCatalog(registry.data || []);
      setModelGateways(registry.gateways || []);
      setModelCatalogError("");
    }).catch((e) => {
      if (!cancelled) setModelCatalogError(e instanceof Error ? e.message : "Could not load the model catalogue");
    }).finally(() => {
      if (!cancelled) setModelCatalogLoading(false);
    });
    return () => { cancelled = true; };
  }, [view, modelCatalogReload]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("fleedai:pinned-runs");
      if (stored) setPinned(JSON.parse(stored) as string[]);
    } catch {
      setPinned([]);
    }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem("fleedai:pinned-runs", JSON.stringify(pinned)); } catch { /* Local pinning is optional. */ }
  }, [pinned]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        setQuery("");
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setRightPanelOpen(false);
        setMobileNav(false);
        if (window.matchMedia("(max-width: 760px)").matches) setSidebarCollapsed(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!rightPanelOpen) return;
    const panel = inspectorRef.current;
    if (!panel) return;

    previousInspectorFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.querySelector<HTMLElement>(".inspector-close")?.focus({ preventScroll: true });

    const onPanelKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        panel.focus();
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    panel.addEventListener("keydown", onPanelKeyDown);
    return () => {
      panel.removeEventListener("keydown", onPanelKeyDown);
      const returnFocus = previousInspectorFocusRef.current;
      previousInspectorFocusRef.current = null;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    };
  }, [rightPanelOpen]);

  function goTo(nextView: View) {
    setView(nextView);
    setMobileNav(false);
    setSearchOpen(false);
    setRightPanelOpen(false);
    if (window.matchMedia("(max-width: 760px)").matches) setSidebarCollapsed(true);
  }

  function newChat() {
    setCurrentRun(null);
    setPrompt("");
    setError("");
    setNotice("");
    setSearchRequested(false);
    goTo("chat");
  }

  function openRun(run: RunResult) {
    setCurrentRun(run);
    setPrompt("");
    goTo("chat");
  }

  function togglePinned(run: RunResult) {
    setPinned((current) => current.includes(run.id)
      ? current.filter((id) => id !== run.id)
      : [run.id, ...current]);
  }

  function toggleSection(key: keyof typeof expanded) {
    setExpanded((current) => ({ ...current, [key]: !current[key] }));
  }

  async function submitTask() {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError("");
    setNotice("");
    setCurrentRun(null);
    const taskPrompt = `${prompt.trim()}${searchRequested && searchConfigured ? "\n\nUse web research where relevant and include source URLs in the result." : ""}`;
    try {
      const result = await api.run({ prompt: taskPrompt, mode, model_strategy: strategy, include_memory: includeMemory });
      setCurrentRun(result);
      setPrompt("");
      if (result.status === "failed") setError(result.error || "The run failed");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The task could not be started");
    } finally {
      setRunning(false);
    }
  }

  async function importFile(file?: File) {
    if (!file) return;
    setBusyImport(true);
    setError("");
    setNotice("");
    try {
      const result = await api.importChatGPT(file);
      setNotice(result.status === "already_imported"
        ? "This exact export was already imported — no duplicates were added."
        : `Imported ${result.conversation_count} conversations and ${result.message_count} messages. ${result.candidate_count} memory candidates need your review. No models were called.`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The export could not be imported");
    } finally {
      setBusyImport(false);
    }
  }

  async function review(item: MemoryItem, approved: boolean, externalAllowed: boolean) {
    try {
      await api.reviewMemory(item.id, approved, externalAllowed);
      setMemories((items) => items.filter((memory) => memory.id !== item.id));
      setNotice(approved ? (externalAllowed ? "Memory approved for optional model use." : "Memory approved for this workspace. It will not be sent to models.") : "Memory candidate rejected.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update memory");
    }
  }

  const searchItems = useMemo<SearchItem[]>(() => [
    { label: "New task", meta: "Start a coding task", view: "chat" },
    { label: "Run history", meta: "Past tasks", view: "runs" },
    { label: "Memory & imports", meta: "Context library", view: "memory" },
    { label: "Model pool", meta: "Connected model catalogue", view: "models" },
    { label: "Settings", meta: "Gateway and privacy", view: "settings" },
    ...runs.map((run) => ({ label: run.prompt, meta: `${run.mode} · ${run.status}`, run })),
  ], [runs]);
  const filteredSearchItems = searchItems.filter((item) => `${item.label} ${item.meta}`.toLowerCase().includes(query.toLowerCase())).slice(0, 10);
  const pinnedRuns = runs.filter((run) => pinned.includes(run.id));
  const recentRuns = runs.filter((run) => !pinned.includes(run.id)).slice(0, 8);

  function chooseSearchItem(item: SearchItem) {
    if (item.run) openRun(item.run);
    else if (item.view) goTo(item.view);
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      {mobileNav && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => { setMobileNav(false); setSidebarCollapsed(true); }} />}

      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <div className="sidebar-inner">
          <div className="brand-row">
            <button className="brand-lockup" onClick={newChat} aria-label="New chat home">
              {!sidebarCollapsed && <span className="brand-word">Code</span>}
            </button>
            <button className="icon-button sidebar-collapse" onClick={() => {
              const opening = sidebarCollapsed;
              setSidebarCollapsed(!sidebarCollapsed);
              setMobileNav(window.matchMedia("(max-width: 760px)").matches && opening);
            }} aria-label={sidebarCollapsed ? "Expand dock" : "Collapse dock"} title={sidebarCollapsed ? "Expand dock" : "Collapse dock"}>
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <button className="icon-button mobile-close" onClick={() => { setSidebarCollapsed(true); setMobileNav(false); }} aria-label="Collapse dock"><X size={17} /></button>
          </div>

          <div className="sidebar-actions">
            <button className="new-chat-button" onClick={newChat} title="New task">
              <Plus size={16} /><span>New task</span>
              {!sidebarCollapsed && <kbd>⌘ N</kbd>}
            </button>
            <button className="quick-search-button" onClick={() => { setSearchOpen(true); setQuery(""); }} title="Quick search">
              <Search size={15} /><span>Search tasks...</span>
              {!sidebarCollapsed && <kbd>Ctrl K</kbd>}
            </button>
          </div>

          <div className="sidebar-section sidebar-primary-navigation" aria-label="Primary navigation">
            {!sidebarCollapsed && <div className="sidebar-section-label">WORKSPACE</div>}
            {viewItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return <button
                key={item.id}
                type="button"
                className={`sidebar-view-link ${active ? "active" : ""}`}
                data-view={item.id}
                onClick={() => goTo(item.id)}
                aria-current={active ? "page" : undefined}
                title={item.label}
              >
                <span className="sidebar-view-icon"><Icon size={15} aria-hidden="true" /></span>
                {!sidebarCollapsed && <span className="sidebar-view-label">{item.label}</span>}
                {!sidebarCollapsed && item.id === "memory" && pendingCount > 0 && <span className="sidebar-count">{pendingCount}</span>}
                <span className="sidebar-view-mark" aria-hidden="true" />
              </button>;
            })}
          </div>

          <div className="sidebar-section sidebar-recents">
            <button className="accordion-trigger" aria-expanded={expanded.recents} onClick={() => sidebarCollapsed ? goTo("runs") : toggleSection("recents")} title="Recent tasks">
              <Clock3 className="collapsed-recents-icon" size={15} />
              <span className="accordion-title">Recent tasks</span>
              {!sidebarCollapsed && <ChevronRight className={`accordion-chevron ${expanded.recents ? "is-open" : ""}`} size={13} />}
            </button>
            {!sidebarCollapsed && <div className={`accordion-content ${expanded.recents ? "is-open" : ""}`}>
              <div className="accordion-content-inner">
                {pinnedRuns.length > 0 && <>
                  <div className="nested-label">PINNED</div>
                  <ul className="chat-tree-list">
                    {pinnedRuns.map((run) => <RecentRun key={run.id} run={run} pinned onOpen={() => openRun(run)} onPin={() => togglePinned(run)} />)}
                  </ul>
                </>}
                <div className="nested-label">TASK HISTORY</div>
                <ul className="chat-tree-list">
                  {recentRuns.map((run) => <RecentRun key={run.id} run={run} pinned={false} onOpen={() => openRun(run)} onPin={() => togglePinned(run)} />)}
                </ul>
                {runs.length === 0 && <p className="sidebar-empty">Completed tasks will appear here.</p>}
              </div>
            </div>}
          </div>

          {!sidebarCollapsed && <div className="sidebar-divider" />}
          <div className="sidebar-section sidebar-runtime">
            {!sidebarCollapsed && <div className="sidebar-section-label">CONNECTION</div>}
            <SidebarAccordion icon={<Cpu size={15} />} title="Model gateway"
              expanded={expanded.models} onToggle={() => sidebarCollapsed ? goTo("settings") : toggleSection("models")}
              collapsed={sidebarCollapsed} badge={gatewayChecking ? "…" : statusLoadFailed ? "?" : gatewayReachable ? String(status?.gateway?.ready_models == null ? "—" : status.gateway.ready_models) : gatewayConfigured ? "!" : "off"}>
              <SidebarLeaf
                label={gatewayChecking ? "Checking gateway" : statusLoadFailed ? "Status unavailable" : gatewayReachable ? "Gateway online" : gatewayConfigured ? "Gateway unreachable" : "Gateway not configured"}
                detail={gatewayDetail}
                onClick={() => goTo("settings")}
              />
            </SidebarAccordion>
          </div>

        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="workspace-breadcrumb">
              <span className="breadcrumb-root">Code</span>
              <ChevronRight size={13} />
              <span className="breadcrumb-current">{currentRun ? currentRun.prompt : view === "chat" ? "New task" : viewItems.find((item) => item.id === view)?.label}</span>
            </div>
          </div>
          <div className="topbar-right">
            <div className={`connection-pill ${gatewayStatus}`} aria-live="polite" title={gatewayDetail}><i />{gatewayLabel}</div>
            {view === "chat" && <button className={`icon-button inspector-trigger ${rightPanelOpen ? "is-active" : ""}`} onClick={() => setRightPanelOpen((value) => !value)} aria-label={rightPanelOpen ? "Close task controls" : "Open task controls"} aria-expanded={rightPanelOpen} aria-controls="task-controls" title="Task controls">
              <PanelRightOpen size={16} />
            </button>}

          </div>
        </header>

        {error && <div className="global-alert alert-error"><X size={15} /><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
        {notice && <div className="global-alert alert-notice"><Check size={15} /><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={14} /></button></div>}

        {view === "chat" && <div className={`chat-layout ${currentRun ? "has-run" : "is-empty"}`}>
          <section className={`chat-scroll ${currentRun ? "has-result" : ""}`}>
            <div className="chat-content">
              {!currentRun ? <div className="welcome-block">
                <div className="welcome-kicker">
                  <span className={"welcome-pulse" + (gatewayReachable ? " is-online" : "")} aria-hidden="true" />
                  <span>AI CODING WORKFLOW</span>
                  <span className="welcome-status">IDE · In progress</span>
                </div>
                <h1>What are we building?</h1>
                <p className="welcome-description">Describe a coding problem. Code breaks down the work, routes it across configured models and brings the responses together.</p>
              </div> : <>
                <div className="conversation-prompt"><div><span className="message-role">YOU</span><p>{currentRun.prompt}</p></div></div>
                <RunPanel run={currentRun} />
              </>}
            </div>
          </section>

          <div className="composer-dock">
            <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void submitTask(); }}>
              <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void submitTask(); } }} placeholder="Describe a coding task, bug or implementation idea..." rows={2} aria-label="Message" />
              <div className="composer-toolbar">
                <div className="composer-tools">
                  <button type="button" className="tool-pill composer-options" onClick={() => setRightPanelOpen(true)} aria-label="Open task options">
                    <Settings2 size={14} /><span>Options</span>
                  </button>
                  {searchRequested && <span className="active-context-tag"><Globe2 size={11} /> Web</span>}
                  {includeMemory && <span className="active-context-tag"><Fingerprint size={11} /> Memory</span>}
                </div>
                <div className="composer-submit-side">
                  <span className="composer-hint">⌘ + Enter</span>
                  <button className="send-button" type="submit" disabled={!prompt.trim() || running} aria-label={running ? "Task running" : "Send message"}>
                    {running ? <span className="spinner" /> : <Send size={15} />}
                  </button>
                </div>
              </div>
            </form>
            <div className="composer-disclaimer"><span>Responses only · no repository files are changed</span></div>
          </div>

          {rightPanelOpen && <button className="inspector-scrim" onClick={() => setRightPanelOpen(false)} aria-label="Close task controls" />}
          <aside
            ref={inspectorRef}
            id="task-controls"
            className={`workspace-inspector ${rightPanelOpen ? "is-open" : ""}`} aria-label="Task controls" aria-hidden={!rightPanelOpen} aria-modal={rightPanelOpen} aria-labelledby="inspector-heading" role="dialog" tabIndex={-1}>
            <div className="drawer-head">
              <div><div className="inspector-topline">TASK CONTROLS</div><h2 id="inspector-heading">Options</h2></div>
              <button className="icon-button inspector-close" onClick={() => setRightPanelOpen(false)} aria-label="Close task controls"><X size={16} /></button>
            </div>

            <section className="inspector-section drawer-run-settings">
              <div className="inspector-label">RUN SETTINGS</div>
              <div className="drawer-setting-block">
                <span className="drawer-setting-title">Execution mode</span>
                <div className="drawer-mode-select" role="group" aria-label="Execution mode">
                  {(["quick", "normal", "deep"] as Mode[]).map((item) => <button type="button" key={item} className={mode === item ? "selected" : ""} onClick={() => setMode(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}
                </div>
              </div>
              <div className="drawer-setting-block">
                <span className="drawer-setting-title">Model routing</span>
                <div className="drawer-routing-list">
                  {(["smart", "balanced", "fast"] as const).map((option) => <button type="button" key={option} className={strategy === option ? "selected" : ""} onClick={() => setStrategy(option)}>
                    <span><strong>{strategyLabel(option)}</strong><small>{strategyDescription(option)}</small></span>
                    {strategy === option && <Check size={14} />}
                  </button>)}
                </div>
              </div>
              <div className="drawer-toggle-list">
                <label className={`drawer-toggle-row ${searchRequested ? "is-enabled" : ""}`}>
                  <span className="drawer-toggle-copy"><strong>Web search</strong><small>{searchConfigured ? "Use the configured search service" : "Not configured in this workspace"}</small></span>
                  <input type="checkbox" checked={searchRequested} disabled={!searchConfigured} onChange={(event) => setSearchRequested(event.target.checked)} />
                </label>
                {!searchConfigured && <button className="drawer-inline-link" onClick={() => goTo("settings")}>Configure web search <ArrowRight size={12} /></button>}
                <label className={`drawer-toggle-row ${includeMemory ? "is-enabled" : ""}`}>
                  <span className="drawer-toggle-copy"><strong>Approved memory</strong><small>Only reviewed memories approved for model use</small></span>
                  <input type="checkbox" checked={includeMemory} onChange={(event) => setIncludeMemory(event.target.checked)} />
                </label>
              </div>
            </section>
            <section className="inspector-section">
              <div className="inspector-label">CONNECTION</div>
              <div className="inspector-facts">
                <div><span>Gateway</span><strong className={`inspector-gateway ${gatewayStatus}`}>{gatewayLabel}</strong></div>
                <div><span>Reported ready</span><strong>{status?.gateway?.ready_models == null ? "—" : status.gateway.ready_models}</strong></div>
                <div><span>Web search</span><strong>{searchConfigured ? "Available" : "Not configured"}</strong></div>
              </div>
              <button className="drawer-inline-link" onClick={() => { void refresh(); }}>Refresh connection <RefreshCw size={12} /></button>
            </section>

            <section className="inspector-section inspector-lineage">
              <div className="inspector-label inspector-label-with-count"><span>LINEAGE</span><span>{currentRun?.worker_results?.length ?? 0}</span></div>
              {currentRun?.worker_results?.length ? <div className="inspector-agent-list">
                {currentRun.worker_results.map((worker, index) => <div className="inspector-agent" key={`${worker.worker}-${index}`}>
                  <span className="inspector-agent-mark"><Workflow size={13} /></span>
                  <span className="inspector-agent-copy"><strong>{worker.worker}</strong><small>{[worker.model, worker.provider || worker.gateway].filter(Boolean).join(" · ") || "Model details unavailable"}</small></span>
                  <span className="inspector-agent-state"><Check size={11} /></span>
                </div>)}
              </div> : <div className="inspector-empty">
                <span className="inspector-empty-mark"><Workflow size={14} /></span>
                <strong>{currentRun?.mode === "quick" ? "Single-model run" : currentRun ? "No worker responses" : "No workers assigned"}</strong>
                <p>{currentRun?.mode === "quick" ? "Quick mode uses one model response without worker assignments." : currentRun ? "No worker results were returned for this task." : "Worker contributions appear here after a multi-model task."}</p>
              </div>}
            </section>

            <section className="inspector-section inspector-process">
              <div className="inspector-label">PROCESS</div>
              {currentRun?.events?.length ? <div className="inspector-process-list">
                {currentRun.events.map((event, index) => <div className="inspector-process-row" key={`${event.stage}-${index}`}>
                  <span className={`inspector-process-dot ${event.status}`} />
                  <span><strong>{event.stage}</strong><small>{event.detail}</small></span>
                </div>)}
              </div> : <p className="inspector-process-empty">Run stages and model assignments will appear here after a task.</p>}
            </section>

          </aside>
        </div>}

        {view === "runs" && <div className="page-wrap"><section className="content-view">
          <div className="page-heading"><div className="eyebrow">ACTIVITY</div><h1>All tasks</h1><p>Completed task runs, model contributions and their combined responses.</p></div>
          <div className="history-list">{runs.length ? runs.map((run) => <button className="history-row" key={run.id} onClick={() => openRun(run)}><div className="history-icon"><Workflow size={16} /></div><div className="history-copy"><strong>{run.prompt.slice(0, 110)}</strong><span>{run.mode} · {new Date(run.created_at || Date.now()).toLocaleString()}</span></div><span className={`status-tag ${run.status}`}>{run.status}</span><ArrowRight size={15} /></button>) : <EmptyState title="No runs yet" text="Your completed tasks will appear here." />}</div>
        </section></div>}

        {view === "memory" && <div className="page-wrap"><section className="content-view">
          <div className="page-heading"><div className="eyebrow">CONTEXT LIBRARY</div><h1>Memory &amp; imports</h1><p>Review imported context and decide which memories can be included in tasks.</p></div>
          <div className="import-card"><div className="import-symbol"><Archive size={19} /></div><div className="import-copy"><strong>Import ChatGPT data export</strong><span>Choose the ZIP from your export email. The importer never calls a model.</span><small>Original archive retained separately from model context · duplicate ZIPs detected by SHA-256</small></div><label className="upload-button">{busyImport ? <><span className="spinner dark" /> Importing</> : <><FileUp size={14} /> Choose ZIP</>}<input type="file" accept=".zip,application/zip" disabled={busyImport} onChange={(event) => { void importFile(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label></div>
          <div className="memory-stats"><div className="stat-card"><span>Pending review</span><strong>{memories.length}</strong><small>Need your decision</small></div><div className="stat-card"><span>Imports</span><strong>{imports.length}</strong><small>Export archives indexed</small></div><div className="stat-card"><span>Model access</span><strong>Off</strong><small>Nothing shared by default</small></div></div>
          <div className="section-heading"><div><div className="eyebrow">REVIEW QUEUE</div><h2>Suggested memories</h2></div><span className="section-note">{memories.length} awaiting review</span></div>
          <div className="memory-list">{memories.length ? memories.map((item) => <article className="memory-card" key={item.id}><div className="memory-card-top"><span className="pending-dot" /> PENDING REVIEW <span className="memory-date">{item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}</span></div><h3>{item.title}</h3><p>{item.content}</p><div className="memory-actions"><button className="quiet-button" onClick={() => void review(item, false, false)}><X size={13} /> Reject</button><button className="approve-local" onClick={() => void review(item, true, false)}><Check size={13} /> Approve for workspace</button><button className="approve-external" onClick={() => { if (window.confirm("This memory may be included in a prompt to an external model, but only when you opt in on a task. Approve external use?")) void review(item, true, true); }}><Send size={12} /> Approve for model use</button></div></article>) : <EmptyState title="Nothing waiting for review" text="No pending candidates. Import an export to review possible memories." />}</div>
          {imports.length > 0 && <div className="section-block"><div className="section-heading"><div><div className="eyebrow">SOURCE ARCHIVES</div><h2>Imported exports</h2></div></div><div className="history-list">{imports.map((item) => <div className="history-row static-row" key={item.id}><div className="history-icon"><Archive size={16} /></div><div className="history-copy"><strong>{item.filename}</strong><span>{item.conversation_count} conversations · {item.message_count} messages</span></div><span className="status-tag completed">Stored</span></div>)}</div></div>}
        </section></div>}

        {view === "models" && <div className="page-wrap"><section className="content-view">
          <div className="page-heading"><div className="eyebrow">MODEL ROUTING</div><h1>Model pool</h1><p>One catalogue across connected gateways. Capability and provider details are shown only when reported.</p></div>
          <div className="model-pool-stats">
            <div className="stat-card"><span>Catalogued</span><strong>{modelCatalog.length}</strong><small>Listed by connected gateways</small></div>
            <div className="stat-card"><span>Reported ready</span><strong>{readyModelCount}</strong><small>{unverifiedModelCount} with unknown readiness</small></div>
            <div className="stat-card"><span>Connections</span><strong>{reachableGatewayCount}/{modelGateways.length}</strong><small>Reachable gateways</small></div>
          </div>
          <div className="model-pool-connections">
            {modelGateways.map((gateway) => <div className="model-gateway-row" key={gateway.id}>
              <span className={gateway.reachable ? "gateway-dot online" : "gateway-dot"} />
              <div><strong>{gateway.name}</strong><small>{gateway.id} · {gateway.model_count} catalogued</small></div>
              <span className="model-gateway-state">{gateway.reachable ? "Reachable" : !gateway.enabled ? "Disabled" : !gateway.configured ? "Credential missing" : gateway.error || "Unreachable"}</span>
            </div>)}
          </div>
          <div className="model-pool-toolbar">
            <input value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} placeholder="Search models or providers..." aria-label="Search model catalogue" />
            <div className="model-filter-group">
              <button type="button" className={modelFilters.includes("vision") ? "active" : ""} onClick={() => setModelFilters((items) => items.includes("vision") ? items.filter((item) => item !== "vision") : [...items, "vision"])}>Vision</button>
              <button type="button" className={modelFilters.includes("tools") ? "active" : ""} onClick={() => setModelFilters((items) => items.includes("tools") ? items.filter((item) => item !== "tools") : [...items, "tools"])}>Tools</button>
              <select value={minimumContext} onChange={(event) => setMinimumContext(event.target.value)} aria-label="Minimum context length">
                <option value="0">Any context</option>
                <option value="32768">32K+</option>
                <option value="131072">128K+</option>
                <option value="1048576">1M+</option>
              </select>
            </div>
          </div>
          <div className="model-pool-results-head"><strong>{visibleModels.length} of {modelCatalog.length} shown models</strong><button type="button" onClick={() => { setModelFilters([]); setMinimumContext("0"); setModelSearch(""); }}>Clear filters</button></div>
          {modelCatalogLoading ? <EmptyState title="Loading model catalogue" text="Discovering models across configured gateways." /> : modelCatalogError ? <><EmptyState title="Catalogue unavailable" text={modelCatalogError} /><button className="quiet-button" type="button" onClick={() => setModelCatalogReload((value) => value + 1)}>Retry catalogue</button></> : visibleModels.length ? <div className="model-catalog-list">
            {visibleModels.map((model) => <article className="model-catalog-card" key={model.id}>
              <div className="model-catalog-main">
                <div><strong>{model.name}</strong><small>{model.provider} · {model.gateway_name}</small></div>
                <span className={`model-status ${model.available === true ? "available" : model.available === false ? "unavailable" : "unknown"}`}>{model.available === true ? "Reported ready" : model.available === false ? (model.execution_status || "Unavailable") : "Readiness unknown"}</span>
              </div>
              <div className="model-catalog-meta">
                {model.context_length ? <span>{formatContext(model.context_length)} context</span> : <span>Context unknown</span>}
                {model.capabilities.map((capability) => <span key={capability}>{capability}</span>)}
                {model.reliability_score !== undefined && <span>Reliability {formatScore(model.reliability_score)}</span>}
                {model.speed_score !== undefined && <span>Speed {formatScore(model.speed_score)}</span>}
                {model.intelligence_score !== undefined && <span>Intelligence {formatScore(model.intelligence_score)}</span>}
                {model.score !== undefined && <span>Score {formatScore(model.score)}</span>}
                {model.limits !== undefined && <span>Limits {formatModelMeta(model.limits)}</span>}
                {model.pricing !== undefined && <span>Pricing {formatModelMeta(model.pricing)}</span>}
              </div>
              <div className="model-catalog-id">{model.id}</div>
            </article>)}
          </div> : modelCatalog.length === 0 ? <EmptyState title="No models catalogued" text="No model entries were returned by the configured gateways." /> : <EmptyState title="No models match these filters" text="Change the search or capability filters to see more models." />}
        </section></div>}


        {view === "settings" && <div className="page-wrap"><section className="content-view">
          <div className="page-heading"><div className="eyebrow">CONFIGURATION</div><h1>Settings</h1><p>Manage server-side model gateway configuration and review the current connection state.</p></div>
          <div className="settings-grid">
            <div className="settings-card"><div className="settings-card-head"><div className="info-icon"><Network size={16} /></div><div><h3>Model gateways</h3><span>{gatewayDetail}</span></div><span className={`connection-pill ${gatewayStatus}`}><i />{gatewayLabel}</span></div><div className="settings-details"><div><span>Base URL</span><code>{status?.gateway?.configured === true ? "Configured server-side" : status?.gateway?.configured === false ? "Not configured" : "Configuration unknown"}</code></div><div><span>Reported ready</span><strong>{status?.gateway?.ready_models == null ? "—" : status.gateway.ready_models}</strong></div><div><span>Credentials</span><strong>Server-side only</strong></div></div><p className="settings-help">Configure <code>FLEEDAI_GATEWAYS_JSON</code> and referenced provider key variables in the server environment. Credentials stay on the server and are never sent to the browser.</p></div>
            <div className="settings-card"><div className="settings-card-head"><div className="info-icon"><Search size={16} /></div><div><h3>Web search</h3><span>{searchConfigured ? "SearXNG endpoint configured" : "Optional connector"}</span></div><span className={`connection-pill ${searchConfigured ? "online" : "offline"}`}><i />{searchConfigured ? "Configured" : "Off"}</span></div><p className="settings-help">Set <code>FLEEDAI_SEARXNG_URL</code> to an existing SearXNG base URL in <code>.env</code>. The Web search composer control becomes available when this connector is configured.</p></div>
            <div className="settings-card"><div className="settings-card-head"><div className="info-icon"><LockKeyhole size={16} /></div><div><h3>Privacy boundaries</h3><span>Current safeguards</span></div><ShieldCheck className="verified-icon" size={17} /></div><ul className="privacy-list"><li><CheckCircle2 size={14} /> Application-level workspace isolation is in progress</li><li><CheckCircle2 size={14} /> Original archive never enters model prompts</li><li><CheckCircle2 size={14} /> Pending memories are excluded by default</li><li><CheckCircle2 size={14} /> External use requires explicit approval and task opt-in</li></ul></div>
            <div className="settings-card"><div className="settings-card-head"><div className="info-icon"><Database size={16} /></div><div><h3>Storage</h3><span>PostgreSQL + pgvector</span></div></div><p className="settings-help">Task runs, imported text and memory review state are stored in PostgreSQL. The vector extension is enabled; semantic embeddings are not yet generated.</p></div>
          </div>
        </section></div>}

      </main>

      {searchOpen && <div className="search-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}>
        <div className="search-dialog" role="dialog" aria-modal="true" aria-label="Quick search">
          <div className="search-input-wrap"><Search size={17} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks and navigation..." /><kbd>ESC</kbd></div>
          <div className="search-results">{filteredSearchItems.length ? filteredSearchItems.map((item, index) => <button key={`${item.label}-${index}`} onClick={() => chooseSearchItem(item)}><span className="search-result-icon">{item.run ? <MessageSquare size={15} /> : <Search size={15} />}</span><span className="search-result-copy"><strong>{item.label}</strong><small>{item.meta}</small></span><ArrowRight size={14} /></button>) : <p>No results found.</p>}</div>
          <div className="search-footer"><span><kbd>↵</kbd> Open</span><span><kbd>Esc</kbd> Close</span></div>
        </div>
      </div>}

    </div>
  );
}

function RecentRun({ run, pinned, onOpen, onPin }: { run: RunResult; pinned: boolean; onOpen: () => void; onPin: () => void }) {
  return <li className="recent-run group">
    <button className="recent-run-open" onClick={onOpen} title={run.prompt}>
      <span className="recent-run-title">{run.prompt || "Untitled task"}</span>
      <span className="recent-run-meta">{run.mode} · {run.status}</span>
    </button>
    <button className={`recent-pin ${pinned ? "is-pinned" : ""}`} onClick={(event) => { event.stopPropagation(); onPin(); }} aria-label={`${pinned ? "Unpin" : "Pin"} ${run.prompt}`} title={pinned ? "Unpin" : "Pin"}><Pin size={13} /></button>
  </li>;
}

function SidebarAccordion({ icon, title, expanded, onToggle, collapsed, badge, children }: { icon: ReactNode; title: string; expanded: boolean; onToggle: () => void; collapsed: boolean; badge?: string; children: ReactNode }) {
  return <div className="sidebar-accordion">
    <button className="sidebar-accordion-trigger" onClick={onToggle} aria-expanded={expanded} title={title}>
      <span className="sidebar-accordion-icon">{icon}</span>
      {!collapsed && <><span className="sidebar-accordion-title">{title}</span>{badge && <span className="sidebar-count">{badge}</span>}<ChevronRight className={`accordion-chevron ${expanded ? "is-open" : ""}`} size={13} /></>}
    </button>
    {!collapsed && <div className={`accordion-content ${expanded ? "is-open" : ""}`}><div className="accordion-content-inner">{children}</div></div>}
  </div>;
}

function SidebarLeaf({ label, detail, active, muted, onClick }: { label: string; detail?: string; active?: boolean; muted?: boolean; onClick?: () => void }) {
  return <button className={`sidebar-leaf ${active ? "active" : ""} ${muted ? "muted" : ""}`} onClick={onClick} disabled={muted}><span>{label}</span>{detail && <small>{detail}</small>}</button>;
}

function strategyLabel(strategy: string) {
  if (strategy === "balanced") return "Balanced";
  if (strategy === "fast") return "Fast routing";
  return "Smart routing";
}

function strategyDescription(strategy: string) {
  if (strategy === "balanced") return "Balance speed and capability";
  if (strategy === "fast") return "Prefer quicker responses";
  return "Choose a suitable model per task";
}


function formatContext(value: number) {
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1) + "M";
  if (value >= 1024) return Math.round(value / 1024) + "K";
  return String(value);
}

function formatScore(value: number) {
  return String(value);
}

function formatModelMeta(value: Record<string, unknown> | string | number) {
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 64 ? text.slice(0, 61) + "..." : text;
}

function renderableMarkdown(value: string) {
  return value.replace(/\\([`*_])/g, "$1");
}

function RunPanel({ run }: { run: RunResult }) {
  return <section className="run-panel">
    <div className="run-panel-head">
      <div><div className="eyebrow">TASK RESULT · {run.mode.toUpperCase()}</div><h2>{run.status === "completed" ? "Task completed" : "Task needs attention"}</h2></div>
      <span className={`status-tag ${run.status}`}>{run.status}</span>
    </div>

    {run.worker_results?.length > 0 && <section className="run-workers">
      <div className="team-heading"><div><div className="eyebrow">AGENT CONTRIBUTIONS</div><h3>Worker outputs</h3></div><span>{run.worker_results.length} contributors</span></div>
      <div className="agent-feed">
        {run.worker_results.map((worker, index) => <article className="agent-message" key={`${worker.worker}-${index}`}>
          <div className="agent-message-head">
            <span className="agent-avatar"><Workflow size={14} /></span>
            <span className="agent-identity"><strong>{worker.worker}</strong><small>{[worker.model, worker.provider || worker.gateway].filter(Boolean).join(" · ") || "Model details unavailable"}</small></span>
            <span className="agent-message-state"><CheckCircle2 size={11} /> Returned</span>
          </div>
          {worker.assignment && <p className="worker-assignment">{worker.assignment}</p>}
          <div className="worker-output"><ReactMarkdown remarkPlugins={[remarkGfm]}>{renderableMarkdown(worker.output)}</ReactMarkdown></div>
        </article>)}
      </div>
    </section>}

    <section className="final-response-card">
      <div className="final-response-head">
        <span className="final-response-mark"><Layers3 size={14} /></span>
        <span><strong>Code</strong><small>Combined response</small></span>
        <span className="final-response-label">FINAL</span>
      </div>
      {run.answer ? <div className="answer-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{renderableMarkdown(run.answer)}</ReactMarkdown></div> : <p className="run-error">{run.error || "No response was returned."}</p>}
    </section>

    {run.sources?.length > 0 && <div className="run-sources"><h3>Sources</h3>{run.sources.map((source, index) => <a key={`${source.url}-${index}`} href={source.url} target="_blank" rel="noreferrer"><Globe2 size={12} />{source.title}<ArrowDown size={11} /></a>)}</div>}
    {run.critique && <details className="critic-details"><summary>Critic review <ChevronDown size={13} /></summary><p>{run.critique}</p></details>}
  </section>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div className="empty-icon"><Archive size={17} /></div><strong>{title}</strong><span>{text}</span></div>;
}

export default App;
