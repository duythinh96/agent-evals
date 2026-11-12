import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Beaker,
  BookOpen,
  Box,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  FileCode2,
  FlaskConical,
  FolderInput,
  GitCompareArrows,
  KeyRound,
  Layers3,
  LayoutDashboard,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  Skill,
  Suite,
  Run,
  Plan,
  Profile,
  Case,
  Result,
} from "../../../packages/contracts/index.js";
import "./style.css";
const token =
  document.querySelector<HTMLMetaElement>('meta[name="evaluation-session"]')
    ?.content ?? "";
async function api<T = any>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({ error: r.statusText }));
    throw Error(data.error ?? r.statusText);
  }
  return r.json();
}
const pct = (n: number | null | undefined) =>
  n == null ? "—" : `${Math.round(n * 100)}%`;
const dollars = (n: number | null | undefined) =>
  n == null ? "Chưa rõ" : `$${n.toFixed(n < 0.01 ? 5 : 3)}`;
const date = (s: string) =>
  new Date(s).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const statusLabel: Record<string, string> = {
  completed: "Hoàn tất",
  running: "Đang chạy",
  queued: "Đang chờ",
  cancelled: "Đã hủy",
  interrupted: "Bị gián đoạn",
  failed: "Lỗi chạy",
  blocked: "Chưa sẵn sàng",
  pass: "Pass",
  fail: "Fail",
  unscored: "Chưa chấm",
  infra_error: "Lỗi hạ tầng",
  agent_limit: "Vượt giới hạn",
};
function Badge({
  value,
  children,
}: {
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <span className={`badge ${value}`}>
      {["completed", "pass"].includes(value) ? (
        <Check size={12} />
      ) : ["running", "queued"].includes(value) ? (
        <Loader2 size={12} className="spin" />
      ) : null}
      {children ?? statusLabel[value] ?? value}
    </span>
  );
}
function Empty({
  icon: Icon = FlaskConical,
  title,
  description,
  action,
}: {
  icon?: any;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={27} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
function Modal({
  title,
  subtitle,
  children,
  close,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${wide ? "wide" : ""}`}
      >
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={close} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function App() {
  const [state, setState] = useState<any>({
      skills: [],
      suites: [],
      profiles: [],
      runs: [],
    }),
    [page, setPage] = useState("Overview"),
    [modal, setModal] = useState<string | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [run, setRun] = useState<Run | null>(null),
    [skill, setSkill] = useState<Skill | null>(null),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = async () => {
    try {
      setState(await api("/state"));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!run || !["running", "queued"].includes(run.status)) return;
    const timer = setInterval(
      () =>
        api<Run>(`/runs/${run.id}`)
          .then(setRun)
          .catch((e) => setError(String(e))),
      1000,
    );
    return () => clearInterval(timer);
  }, [run?.id, run?.status]);
  const work = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const demo = () =>
    work(async () => {
      const d = await api("/demo", {});
      await refresh();
      setPage("Skills");
      setSkill(d.skill);
      setNotice("Đã thêm skill và 5 case mẫu. Chưa chạy model.");
    });
  const openRun = async (id: string) =>
    work(async () => {
      setRun(await api(`/runs/${id}`));
      setPage("Run detail");
    });
  const nav = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Skills", icon: Layers3 },
    { name: "Test suites", icon: CheckCheck },
    { name: "Runs", icon: Activity },
    { name: "Providers", icon: KeyRound },
  ];
  const filteredSkills = state.skills.filter((s: Skill) =>
    (s.name + " " + s.description).toLowerCase().includes(query.toLowerCase()),
  );
  const nativeRuns = state.runs.filter(
      (r: Run) => r.executionBackend !== "mock",
    ),
    totalCost = state.runs.every((r: Run) => r.metrics.costUsd !== null)
      ? state.runs.reduce(
          (a: number, r: Run) => a + (r.metrics.costUsd ?? 0),
          0,
        )
      : null;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <FlaskConical size={22} />
          </span>
          <div>
            skill<span className="brand-light">lab</span>
            <small>PRIVATE EVALUATOR</small>
          </div>
        </div>
        <button className="workspace">
          <span className="avatar">P</span>
          <span>
            Private workspace<small>Local environment</small>
          </span>
          <ChevronDown size={15} />
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map((n) => (
            <button
              key={n.name}
              onClick={() => {
                setPage(n.name);
                setQuery("");
              }}
              className={page === n.name ? "active" : ""}
            >
              <n.icon size={18} />
              {n.name}
              {n.name === "Skills" && (
                <span className="nav-count">{state.skills.length}</span>
              )}
              {n.name === "Runs" &&
                state.runs.some((r: Run) => r.status === "running") && (
                  <i className="live-dot" />
                )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <ShieldCheck size={20} />
            <strong>Chạy riêng. Đo rõ.</strong>
            <p>Skill và kết quả được lưu tại máy của bạn.</p>
            <button onClick={() => setPage("Settings")}>
              Cấu hình dữ liệu <ArrowUpRight size={14} />
            </button>
          </div>
          <button
            className={`settings-nav ${page === "Settings" ? "active" : ""}`}
            onClick={() => setPage("Settings")}
          >
            <Settings2 size={18} /> Settings
          </button>
          <div className="user">
            <span className="user-icon">L</span>
            <div>
              Local operator<small>Single-user workspace</small>
            </div>
            <span className="online-dot" />
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <div>
            <span className="local-pill">
              <span className="online-dot" /> Local mode
            </span>
            <span className="separator" />
            <span className="top-note">No cloud sync</span>
          </div>
        </header>
        <div className="content">
          {(error || notice) && (
            <div
              role="alert"
              className={`alert ${error ? "error" : "success"}`}
            >
              <span>{error || notice}</span>
              <button
                className="icon-button"
                onClick={() => {
                  setError("");
                  setNotice("");
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {loading ? (
            <div className="loading">
              <Loader2 className="spin" />
              Đang mở workspace…
            </div>
          ) : page === "Overview" ? (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR EVALUATION WORKSPACE</span>
                  <h1>Đánh giá bằng bằng chứng.</h1>
                  <p>
                    Biết skill hoạt động ra sao, cải thiện điều gì và tốn bao
                    nhiêu.
                  </p>
                </div>
                <button
                  className="button primary"
                  onClick={() => setModal("run")}
                >
                  <Plus size={17} />
                  Tạo lượt đánh giá
                </button>
              </div>
              <section className="hero">
                <div>
                  <span className="hero-label">
                    <span /> BUILT FOR PRIVATE SKILLS
                  </span>
                  <h2>
                    Một skill tốt cần
                    <br />
                    nhiều hơn một câu trả lời tốt.
                  </h2>
                  <p>
                    Chạy tình huống thật trong môi trường riêng.
                    <br />
                    Đối chiếu với baseline. Tìm bằng chứng trong từng trial.
                  </p>
                  <div className="hero-actions">
                    <button
                      className="button light"
                      disabled={busy}
                      onClick={demo}
                    >
                      Mở bộ test mẫu <ArrowRight size={16} />
                    </button>
                    <span>Không API key · Không inference</span>
                  </div>
                </div>
                <div className="hero-visual" aria-hidden="true">
                  <div className="visual-grid" />
                  <div className="experiment-card">
                    <div className="experiment-header">
                      <span>
                        <FileCode2 size={15} /> csv-summary
                      </span>
                      <span className="outline-tag">EXPERIMENT</span>
                    </div>
                    <div className="experiment-flow">
                      <span>Task + fixtures</span>
                      <div className="branch-line" />
                      <div className="arms">
                        <div>
                          <Layers3 size={17} />
                          With skill
                        </div>
                        <div>
                          <Box size={17} />
                          No skill
                        </div>
                      </div>
                      <div className="branch-line" />
                      <span className="evidence-node">
                        <GitCompareArrows size={15} /> Compare evidence
                      </span>
                    </div>
                    <div className="experiment-footer">
                      <span className="online-dot" /> Same task. Same model.
                      Fresh workspace.
                    </div>
                  </div>
                </div>
              </section>
              <div className="stats-grid">
                <Stat
                  icon={Layers3}
                  label="PRIVATE SKILLS"
                  value={state.skills.length}
                  note="Snapshot có version & hash"
                />
                <Stat
                  icon={CheckCheck}
                  label="TEST CASES"
                  value={state.suites.reduce(
                    (a: number, s: Suite) => a + s.cases.length,
                    0,
                  )}
                  note={`${state.suites.length} bộ test trong workspace`}
                />
                <Stat
                  icon={Activity}
                  label="EVALUATION RUNS"
                  value={state.runs.length}
                  note={`${nativeRuns.length} native · ${state.runs.length - nativeRuns.length} mock`}
                />
                <Stat
                  icon={Zap}
                  label="RECORDED SPEND"
                  value={state.runs.length ? dollars(totalCost) : "$0.00"}
                  note="Unknown usage không tính thành $0"
                />
              </div>
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>
                      Lượt đánh giá gần đây{" "}
                      <span className="counter">{state.runs.length}</span>
                    </h2>
                    <button
                      className="text-button"
                      onClick={() => setPage("Runs")}
                    >
                      Xem tất cả <ArrowUpRight size={14} />
                    </button>
                  </div>
                  {state.runs.length ? (
                    <RunsTable runs={state.runs.slice(0, 5)} open={openRun} />
                  ) : (
                    <Empty
                      title="Bắt đầu với một câu hỏi có thể kiểm tra."
                      description="Thêm skill, xác định kết quả mong đợi và chạy lượt đánh giá đầu tiên."
                      action={
                        <button
                          className="button secondary"
                          onClick={() => setModal("import")}
                        >
                          <Plus size={16} />
                          Thêm skill
                        </button>
                      }
                    />
                  )}
                </section>
                <section className="panel getting-started">
                  <div className="panel-heading">
                    <h2>Từ skill đến evidence</h2>
                    <span className="muted">3 bước</span>
                  </div>
                  {[
                    {
                      title: "Thêm skill riêng của bạn",
                      description: "Nhập thư mục hoặc nội dung SKILL.md.",
                      done: state.skills.length > 0,
                      action: () => setModal("import"),
                    },
                    {
                      title: "Định nghĩa điều cần kiểm tra",
                      description: "Prompt, input và kết quả mong đợi.",
                      done: state.suites.length > 0,
                      action: () => setPage("Test suites"),
                    },
                    {
                      title: "Chạy & đối chiếu kết quả",
                      description: "Quick Check trước, Benchmark sau.",
                      done: state.runs.length > 0,
                      action: () => setModal("run"),
                    },
                  ].map((s, i) => (
                    <button
                      className="step-row"
                      onClick={s.action}
                      key={s.title}
                    >
                      <span className={`step-number ${s.done ? "done" : ""}`}>
                        {s.done ? <Check size={15} /> : i + 1}
                      </span>
                      <div>
                        <strong>{s.title}</strong>
                        <p>{s.description}</p>
                      </div>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                  <div className="small-note">
                    <Terminal size={16} />
                    <span>
                      Codex · Claude Code · Pi
                      <br />
                      <small>
                        Native routes cần Docker và provider profile.
                      </small>
                    </span>
                  </div>
                </section>
              </div>
            </>
          ) : page === "Skills" ? (
            <>
              <PageHeader
                eyebrow="SKILL LIBRARY"
                title="Private skills"
                description="Snapshot nguyên thư mục, giữ resources và theo dõi từng phiên bản."
                button={
                  <button
                    className="button primary"
                    onClick={() => setModal("import")}
                  >
                    <Plus size={16} />
                    Thêm skill
                  </button>
                }
              />
              <div className="toolbar">
                <label className="search">
                  <Search size={17} />
                  <input
                    aria-label="Tìm skill"
                    placeholder="Tìm theo tên hoặc mô tả…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <span className="muted">
                  {filteredSkills.length} skills · local storage
                </span>
              </div>
              {!state.skills.length ? (
                <section className="panel">
                  <Empty
                    icon={Layers3}
                    title="Thư viện đang trống"
                    description="Nhập private skill của bạn hoặc dùng bộ mẫu để khám phá luồng đánh giá."
                    action={
                      <button className="button secondary" onClick={demo}>
                        Mở bộ test mẫu <ArrowRight size={15} />
                      </button>
                    }
                  />
                </section>
              ) : (
                <div className="skill-grid">
                  {filteredSkills.map((s: Skill) => (
                    <button
                      className="skill-card"
                      key={s.id}
                      onClick={() => setSkill(s)}
                    >
                      <div className="skill-card-top">
                        <span className="skill-icon">
                          <FileCode2 size={23} />
                        </span>
                        <span className="outline-tag">PRIVATE</span>
                      </div>
                      <h2>{s.name}</h2>
                      <p>{s.description}</p>
                      <div className="skill-meta">
                        <span>{s.files.length} files</span>
                        <code>{s.hash.slice(0, 9)}</code>
                      </div>
                      <div className="skill-card-footer">
                        <span>{date(s.createdAt)}</span>
                        <ArrowUpRight size={16} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : page === "Test suites" ? (
            <>
              <PageHeader
                eyebrow="DEFINE SUCCESS"
                title="Test suites"
                description="Mỗi case là một yêu cầu rõ ràng và một kết quả có thể kiểm chứng."
                button={
                  <button
                    className="button primary"
                    disabled={!state.skills.length}
                    onClick={() => setModal("suite")}
                  >
                    <Plus size={16} />
                    Tạo bộ test
                  </button>
                }
              />
              {state.suites.length ? (
                <div className="suite-list">
                  {state.suites.map((s: Suite) => (
                    <SuiteCard
                      key={s.id}
                      suite={s}
                      skill={state.skills.find(
                        (k: Skill) => k.id === s.skillId,
                      )}
                      edit={() => setModal(`suite:${s.id}`)}
                      run={() => setModal(`run:${s.skillId}:${s.id}`)}
                    />
                  ))}
                </div>
              ) : (
                <section className="panel">
                  <Empty
                    icon={CheckCheck}
                    title="Chưa có bộ test"
                    description="Thêm skill trước, sau đó viết những tình huống skill cần xử lý."
                    action={
                      <button className="button secondary" onClick={demo}>
                        Mở bộ test mẫu
                      </button>
                    }
                  />
                </section>
              )}
            </>
          ) : page === "Providers" ? (
            <>
              <PageHeader
                eyebrow="MODEL CONNECTIONS"
                title="Providers & API keys"
                description="Chọn profile cho agent và judge. Key chỉ giữ trong bộ nhớ của phiên app."
                button={
                  <button
                    className="button primary"
                    onClick={() => setModal("profile")}
                  >
                    <Plus size={16} />
                    Thêm provider
                  </button>
                }
              />
              <div className="info-banner">
                <ShieldCheck size={19} />
                <p>
                  Live inference gửi nội dung cần thiết đến provider bạn chọn.
                  Skill và report không được public hoặc đồng bộ cloud.
                </p>
              </div>
              <div className="profile-grid">
                {state.profiles.map((p: Profile) => (
                  <section className="panel profile-card" key={p.id}>
                    <div className="profile-top">
                      <span className="provider-icon">
                        {p.provider === "openai" ? "O" : "A"}
                      </span>
                      <Badge value={p.available ? "pass" : "blocked"}>
                        {p.available ? "Key đã nạp" : "Cần nhập lại key"}
                      </Badge>
                    </div>
                    <h2>{p.name}</h2>
                    <p>
                      {p.provider === "openai" ? "OpenAI" : "Anthropic"} API
                    </p>
                    <div className="profile-data">
                      <span>Model</span>
                      <code>{p.model}</code>
                      <span>Credential</span>
                      <code>{p.maskedKey}</code>
                      <span>Input / output</span>
                      <strong>
                        ${p.inputUsdPerMillion} / ${p.outputUsdPerMillion} per
                        1M
                      </strong>
                    </div>
                    <button
                      className="text-button danger"
                      onClick={() =>
                        work(async () => {
                          await api(`/profiles/${p.id}`, undefined, "DELETE");
                          await refresh();
                        })
                      }
                    >
                      <Trash2 size={14} />
                      Xóa profile
                    </button>
                  </section>
                ))}
              </div>
              {!state.profiles.length && (
                <section className="panel">
                  <Empty
                    icon={KeyRound}
                    title="Chỉ cần một kết nối để bắt đầu"
                    description="Mock không cần key. Chạy Codex dùng OpenAI; Claude Code dùng Anthropic; Pi có thể dùng cả hai."
                    action={
                      <button
                        className="button secondary"
                        onClick={() => setModal("profile")}
                      >
                        Thêm provider <ArrowRight size={15} />
                      </button>
                    }
                  />
                </section>
              )}
            </>
          ) : page === "Runs" ? (
            <>
              <PageHeader
                eyebrow="EXPERIMENT HISTORY"
                title="Evaluation runs"
                description="Mỗi lượt chạy giữ nguyên skill, suite, model và cấu hình đã chọn."
                button={
                  <button
                    className="button primary"
                    onClick={() => setModal("run")}
                  >
                    <Plus size={16} />
                    Tạo lượt đánh giá
                  </button>
                }
              />
              <section className="panel">
                {state.runs.length ? (
                  <RunsTable runs={state.runs} open={openRun} />
                ) : (
                  <Empty
                    icon={Activity}
                    title="Chưa có lượt đánh giá"
                    description="Kết quả, trace và chi phí sẽ được ghi tại đây sau mỗi lượt chạy."
                  />
                )}
              </section>
            </>
          ) : page === "Run detail" && run ? (
            <RunDetail
              run={run}
              refresh={async () => setRun(await api(`/runs/${run.id}`))}
              back={() => setPage("Runs")}
              work={work}
            />
          ) : page === "Settings" ? (
            <>
              <PageHeader
                eyebrow="WORKSPACE SETTINGS"
                title="Riêng tư theo mặc định"
                description="Cấu hình môi trường local và hiểu rõ dữ liệu đi đâu."
              />
              <section className="panel settings-panel">
                <h2>Môi trường chạy</h2>
                <div className="setting-row">
                  <div>
                    <strong>Skill import root</strong>
                    <p>Chỉ nhập thư mục bên trong root do operator cấu hình.</p>
                  </div>
                  <code>{state.importRoot}</code>
                </div>
                <div className="setting-row">
                  <div>
                    <strong>Docker runtime</strong>
                    <p>
                      Native trials chạy trong container mới, network riêng.
                    </p>
                  </div>
                  <button
                    className="button secondary"
                    onClick={() =>
                      work(async () => {
                        const d = await api("/diagnostics");
                        setNotice(d.message);
                        await refresh();
                      })
                    }
                  >
                    Kiểm tra Docker
                  </button>
                </div>
                <div className="setting-row">
                  <div>
                    <strong>API keys</strong>
                    <p>
                      Session-memory only. Sau restart, thêm lại key trước khi
                      chạy live.
                    </p>
                  </div>
                  <span className="outline-tag">NO PLAINTEXT STORAGE</span>
                </div>
                <div className="setting-row">
                  <div>
                    <strong>Dependency grader</strong>
                    <p>
                      Promptfoo chỉ dùng cho assertions được cho phép; không tự
                      chạy agent.
                    </p>
                  </div>
                  <code>promptfoo 0.125.1</code>
                </div>
                <div className="setting-row">
                  <div>
                    <strong>Xóa dữ liệu run</strong>
                    <p>
                      Trong trang chi tiết run, xóa report và artifacts của run
                      đã dừng.
                    </p>
                  </div>
                  <Trash2 size={18} />
                </div>
              </section>
              <div className="info-banner">
                <BookOpen size={19} />
                <p>
                  Chạy <code>npm run setup:runtime</code> để build image CLI.
                  Đổi <code>SKILL_IMPORT_ROOT</code> khi khởi động để nhập thư
                  mục skill ngoài project.
                </p>
              </div>
            </>
          ) : null}
          <footer className="footer">
            <span>
              <ShieldCheck size={13} /> Private by default
            </span>
            <span>
              Skill Lab <span> / </span> Evidence over assumptions
            </span>
          </footer>
        </div>
      </main>
      {modal === "import" && (
        <ImportModal
          close={() => setModal(null)}
          submit={async (body) => {
            await api("/skills", body);
            await refresh();
            setModal(null);
            setPage("Skills");
          }}
        />
      )}
      {modal === "profile" && (
        <ProfileModal
          close={() => setModal(null)}
          submit={async (body) => {
            await api("/profiles", body);
            await refresh();
            setModal(null);
          }}
        />
      )}
      {modal?.startsWith("suite") && (
        <SuiteModal
          skills={state.skills}
          existing={state.suites.find(
            (s: Suite) => s.id === modal.split(":")[1],
          )}
          close={() => setModal(null)}
          submit={async (body) => {
            await api("/suites", body);
            await refresh();
            setModal(null);
          }}
        />
      )}
      {modal?.startsWith("run") && (
        <RunModal
          state={state}
          initialSkill={modal.split(":")[1]}
          initialSuite={modal.split(":")[2]}
          close={() => setModal(null)}
          submit={async (body) => {
            const r = await api("/runs", body);
            setModal(null);
            await refresh();
            await openRun(r.id);
          }}
        />
      )}
      {skill && (
        <Modal
          title={skill.name}
          subtitle={`Snapshot ${skill.hash.slice(0, 16)} · ${skill.files.length} files`}
          close={() => setSkill(null)}
          wide
        >
          <div className="modal-body">
            <div className="file-tags">
              {skill.files.map((f) => (
                <span key={f.path}>
                  <FileCode2 size={13} />
                  {f.path}
                </span>
              ))}
            </div>
            {skill.findings.map((f, i) => (
              <div className="info-banner" key={i}>
                {f.message}
              </div>
            ))}
            <pre className="code-block">{skill.content}</pre>
            <div className="modal-actions">
              <button
                className="button secondary"
                onClick={() => {
                  setSkill(null);
                  setModal("suite");
                }}
              >
                Tạo bộ test
              </button>
              <button
                className="button primary"
                onClick={() => {
                  setModal(`run:${skill.id}`);
                  setSkill(null);
                }}
              >
                <Play size={15} />
                Đánh giá skill
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
function PageHeader({
  eyebrow,
  title,
  description,
  button,
}: {
  eyebrow: string;
  title: string;
  description: string;
  button?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {button}
    </div>
  );
}
function Stat({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: any;
  label: string;
  value: any;
  note: string;
}) {
  return (
    <div className="stat">
      <div>
        <span>{label}</span>
        <Icon size={17} />
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </div>
  );
}
function RunsTable({ runs, open }: { runs: any[]; open: (id: string) => any }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>EXPERIMENT</th>
            <th>BACKEND</th>
            <th>TRẠNG THÁI</th>
            <th>PASS RATE</th>
            <th>CHI PHÍ</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.id}
              onClick={() => open(r.id)}
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && open(r.id)}
            >
              <td>
                <strong>{r.name}</strong>
                <small>{date(r.createdAt)}</small>
              </td>
              <td>
                <span
                  className={`backend ${r.executionBackend === "mock" ? "mock" : ""}`}
                >
                  <Terminal size={12} />
                  {r.executionBackend}
                </span>
              </td>
              <td>
                <Badge value={r.status} />
              </td>
              <td>{pct(r.metrics.successRate)}</td>
              <td>{dollars(r.metrics.costUsd)}</td>
              <td>
                <ArrowUpRight size={15} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function SuiteCard({
  suite: s,
  skill,
  edit,
  run,
}: {
  suite: Suite;
  skill: Skill;
  edit: () => void;
  run: () => void;
}) {
  return (
    <section className="panel suite-card">
      <div className="suite-header">
        <span className="skill-icon">
          <CheckCheck size={22} />
        </span>
        <div>
          <h2>{s.name}</h2>
          <p>
            {skill?.name} <span>·</span> {s.cases.length} cases <span>·</span>{" "}
            {s.split ?? "development"}
          </p>
        </div>
        <Badge value={s.approved ? "pass" : "blocked"}>
          {s.approved ? "Đã duyệt" : "Draft"}
        </Badge>
        <button className="button secondary" onClick={edit}>
          Chỉnh sửa
        </button>
        <button className="button primary" onClick={run}>
          <Play size={14} />
          Chạy test
        </button>
      </div>
      <div className="case-chips">
        {s.cases.map((c) => (
          <span key={c.id}>
            <span
              className={`tiny-dot ${c.expectedActivation === false ? "negative" : ""}`}
            />
            {c.name}
          </span>
        ))}
      </div>
    </section>
  );
}
function FormError({ error }: { error: string }) {
  return error ? (
    <div className="form-error" role="alert">
      {error}
    </div>
  ) : null;
}
function ImportModal({
  close,
  submit,
}: {
  close: () => void;
  submit: (b: any) => Promise<void>;
}) {
  const [mode, setMode] = useState("path"),
    [path, setPath] = useState(""),
    [content, setContent] = useState(
      "---\nname: my-skill\ndescription: Describe what the skill does and when to use it.\n---\n\n# Instructions\n",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Thêm private skill"
      subtitle="Tạo snapshot riêng; không inference hoặc upload ra cloud."
      close={close}
    >
      <form
        className="modal-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await submit(mode === "path" ? { path } : { content });
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="segmented">
          <button
            type="button"
            className={mode === "path" ? "selected" : ""}
            onClick={() => setMode("path")}
          >
            <FolderInput size={15} />
            Thư mục local
          </button>
          <button
            type="button"
            className={mode === "text" ? "selected" : ""}
            onClick={() => setMode("text")}
          >
            <Code2 size={15} />
            SKILL.md
          </button>
        </div>
        {mode === "path" ? (
          <Field
            label="Đường dẫn thư mục"
            hint="Đường dẫn trên máy chạy service, nằm trong SKILL_IMPORT_ROOT. Scripts và resources được snapshot cùng skill."
          >
            <input
              required
              placeholder="/path/to/your/private-skill"
              value={path}
              onChange={(e) => setPath(e.target.value)}
            />
          </Field>
        ) : (
          <Field label="Nội dung SKILL.md">
            <textarea
              className="mono"
              rows={13}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </Field>
        )}
        <FormError error={error} />
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={close}>
            Hủy
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
            Tạo snapshot
          </button>
        </div>
      </form>
    </Modal>
  );
}
function ProfileModal({
  close,
  submit,
}: {
  close: () => void;
  submit: (b: any) => Promise<void>;
}) {
  const [form, setForm] = useState({
      name: "",
      provider: "openai",
      model: "",
      apiKey: "",
      inputUsdPerMillion: "",
      outputUsdPerMillion: "",
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm({ ...form, [k]: v });
  return (
    <Modal
      title="Thêm provider profile"
      subtitle="Key chỉ tồn tại trong bộ nhớ của service, không trả lại giao diện."
      close={close}
    >
      <form
        className="modal-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await submit({
              ...form,
              inputUsdPerMillion: Number(form.inputUsdPerMillion),
              outputUsdPerMillion: Number(form.outputUsdPerMillion),
            });
            setForm({ ...form, apiKey: "" });
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <Field label="Tên profile">
            <input
              required
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Work API"
            />
          </Field>
          <Field label="Provider">
            <select
              value={form.provider}
              onChange={(e) => set("provider", e.target.value)}
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </Field>
        </div>
        <Field
          label="Model ID"
          hint="Chọn model được CLI/provider hỗ trợ; không tự fallback sang model khác."
        >
          <input
            required
            value={form.model}
            onChange={(e) => set("model", e.target.value)}
            placeholder="Exact provider model ID"
          />
        </Field>
        <Field label="API key">
          <input
            required
            type="password"
            autoComplete="off"
            minLength={8}
            value={form.apiKey}
            onChange={(e) => set("apiKey", e.target.value)}
            placeholder="Chỉ nhập key tại đây"
          />
        </Field>
        <div className="form-grid">
          <Field label="Input / 1M tokens (USD)">
            <input
              type="number"
              min="0.000001"
              step="any"
              required
              value={form.inputUsdPerMillion}
              onChange={(e) => set("inputUsdPerMillion", e.target.value)}
            />
          </Field>
          <Field label="Output / 1M tokens (USD)">
            <input
              type="number"
              min="0.000001"
              step="any"
              required
              value={form.outputUsdPerMillion}
              onChange={(e) => set("outputUsdPerMillion", e.target.value)}
            />
          </Field>
        </div>
        <p className="form-help">
          Nhập giá hiện tại từ provider để dự toán và giới hạn ngân sách. Không
          gọi model khi lưu profile.
        </p>
        <FormError error={error} />
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={close}>
            Hủy
          </button>
          <button className="button primary" disabled={busy}>
            <KeyRound size={15} />
            Lưu profile
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SuiteModal({
  skills,
  existing,
  close,
  submit,
}: {
  skills: Skill[];
  existing?: Suite;
  close: () => void;
  submit: (b: any) => Promise<void>;
}) {
  const [name, setName] = useState(existing?.name ?? "My evaluation suite"),
    [skillId, setSkillId] = useState(existing?.skillId ?? skills[0]?.id ?? ""),
    [cases, setCases] = useState<any[]>(existing?.cases ?? []),
    [approved, setApproved] = useState(existing?.approved ?? false),
    [split, setSplit] = useState(existing?.split ?? "development"),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(0),
    [busy, setBusy] = useState(false);
  const update = (k: string, v: any) => {
    const copy = [...cases];
    copy[selected] = { ...copy[selected], [k]: v };
    setCases(copy);
    setApproved(false);
  };
  const add = () => {
    setCases([
      ...cases,
      {
        id: crypto.randomUUID(),
        name: `Case ${cases.length + 1}`,
        prompt: "",
        expectedActivation: true,
        mode: "auto",
        outputPath: "result.json",
        expectedText: "{}",
      },
    ]);
    setSelected(cases.length);
    setApproved(false);
  };
  const current = cases[selected];
  return (
    <Modal
      title={existing ? "Chỉnh sửa bộ test" : "Tạo bộ test"}
      subtitle="Định nghĩa kết quả trước khi chạy. Grader không tin lời agent tự khai."
      close={close}
      wide
    >
      <form
        className="modal-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            const normalized = cases.map((c) => {
              const { expectedText, advancedText, ...rest } = c;
              const advanced = advancedText?.trim()
                ? JSON.parse(advancedText)
                : {};
              return {
                ...rest,
                ...(advancedText === undefined
                  ? {}
                  : {
                      fixtures: advanced.fixtures,
                      assertions: advanced.assertions,
                      commandGrader: advanced.commandGrader,
                    }),
                expected:
                  expectedText === undefined
                    ? c.expected
                    : expectedText.trim()
                      ? JSON.parse(expectedText)
                      : undefined,
              };
            });
            await submit({
              schemaVersion: 1,
              id: existing?.id ?? crypto.randomUUID(),
              name,
              skillId,
              cases: normalized,
              approved,
              split,
            });
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <Field label="Tên bộ test">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Skill">
            <select
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
            >
              {skills.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name} · {s.hash.slice(0, 6)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="suite-editor">
          <div className="case-nav">
            {cases.map((c, i) => (
              <button
                type="button"
                key={c.id}
                onClick={() => setSelected(i)}
                className={i === selected ? "selected" : ""}
              >
                <span>{i + 1}</span>
                {c.name}
              </button>
            ))}
            <button type="button" className="add-case" onClick={add}>
              <Plus size={15} />
              Thêm case
            </button>
          </div>
          {current ? (
            <div className="case-editor">
              <div className="form-grid">
                <Field label="Tên case">
                  <input
                    required
                    value={current.name}
                    onChange={(e) => update("name", e.target.value)}
                  />
                </Field>
                <Field label="Cách kích hoạt">
                  <select
                    value={current.mode ?? "auto"}
                    onChange={(e) => update("mode", e.target.value)}
                  >
                    <option value="auto">Auto-discovery</option>
                    <option value="explicit">Explicit invocation</option>
                  </select>
                </Field>
              </div>
              <Field label="Yêu cầu cho agent">
                <textarea
                  required
                  rows={4}
                  value={current.prompt}
                  onChange={(e) => update("prompt", e.target.value)}
                  placeholder="Read /workspace/input/data.csv and write /workspace/output/result.json…"
                />
              </Field>
              <div className="form-grid">
                <Field label="Input CSV (không bắt buộc)">
                  <textarea
                    className="mono"
                    rows={6}
                    value={current.input ?? ""}
                    onChange={(e) =>
                      update("input", e.target.value || undefined)
                    }
                    placeholder="item,amount_cents,note"
                  />
                </Field>
                <Field
                  label="Expected JSON"
                  hint="Để trống nếu không được tạo output file."
                >
                  <textarea
                    className="mono"
                    rows={6}
                    value={
                      current.expectedText ??
                      (current.expected
                        ? JSON.stringify(current.expected, null, 2)
                        : "")
                    }
                    onChange={(e) => update("expectedText", e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Output path (trong /workspace/output)">
                <input
                  required
                  value={current.outputPath ?? "result.json"}
                  onChange={(e) => update("outputPath", e.target.value)}
                />
              </Field>
              <details className="advanced">
                <summary>Advanced checks & fixtures</summary>
                <Field
                  label="Fixtures, text assertions, command grader (JSON)"
                  hint="Text checks: contains/equals/regex qua Promptfoo. Command chạy trong container riêng, network tắt; output ở /artifacts."
                >
                  <textarea
                    className="mono"
                    rows={8}
                    value={
                      current.advancedText ??
                      JSON.stringify(
                        {
                          fixtures: current.fixtures ?? [],
                          assertions: current.assertions ?? [],
                          commandGrader: current.commandGrader,
                        },
                        null,
                        2,
                      )
                    }
                    onChange={(e) => update("advancedText", e.target.value)}
                  />
                </Field>
              </details>
              <div className="case-options">
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={current.expectedActivation ?? false}
                    onChange={(e) =>
                      update("expectedActivation", e.target.checked)
                    }
                  />
                  Nên kích hoạt skill
                </label>
                <button
                  type="button"
                  className="text-button danger"
                  onClick={() => {
                    setCases(cases.filter((_, i) => i !== selected));
                    setSelected(0);
                  }}
                >
                  <Trash2 size={14} />
                  Xóa case
                </button>
              </div>
            </div>
          ) : (
            <Empty
              title="Viết tình huống đầu tiên"
              description="Một yêu cầu cụ thể, input và kết quả mong đợi."
              action={
                <button
                  type="button"
                  className="button secondary"
                  onClick={add}
                >
                  Thêm case
                </button>
              }
            />
          )}
        </div>
        <div className="form-grid">
          <Field label="Dataset split">
            <select
              value={split}
              onChange={(e) => setSplit(e.target.value as any)}
            >
              <option value="development">Development</option>
              <option value="holdout">Holdout</option>
            </select>
          </Field>
          <label className="checkbox approval">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            Tôi đã duyệt prompt và expected outputs
          </label>
        </div>
        <FormError error={error} />
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={close}>
            Hủy
          </button>
          <button className="button primary" disabled={busy || !cases.length}>
            <Check size={15} />
            Lưu bộ test
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RunModal({
  state,
  initialSkill,
  initialSuite,
  close,
  submit,
}: {
  state: any;
  initialSkill?: string;
  initialSuite?: string;
  close: () => void;
  submit: (b: any) => Promise<void>;
}) {
  const [form, setForm] = useState<any>({
      skillId: initialSkill ?? state.skills[0]?.id ?? "",
      suiteId: initialSuite ?? "",
      backend: "mock",
      mode: "quick",
      profileId: "",
      judgeProfileId: "",
      previousSkillId: "",
      budgetUsd: 1,
      repetitions: 3,
      timeoutSeconds: 120,
    }),
    [preview, setPreview] = useState<Plan | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [docker, setDocker] = useState<any>(null);
  const suites = state.suites.filter((s: Suite) => s.skillId === form.skillId);
  useEffect(() => {
    if (!suites.some((s: Suite) => s.id === form.suiteId))
      setForm((f: any) => ({ ...f, suiteId: suites[0]?.id ?? "" }));
  }, [form.skillId]);
  const set = (k: string, v: any) => {
    setForm((f: any) => ({ ...f, [k]: v }));
    setPreview(null);
    setError("");
  };
  const profile = state.profiles.find((p: Profile) => p.id === form.profileId);
  const body = () => ({
    ...form,
    profileId: form.profileId || undefined,
    judgeProfileId: form.judgeProfileId || undefined,
    previousSkillId: form.previousSkillId || undefined,
    model: profile?.model,
  });
  return (
    <Modal
      title="Tạo lượt đánh giá"
      subtitle="Preview chỉ lập kế hoạch. Inference bắt đầu khi bạn bấm Run."
      close={close}
      wide
    >
      <div className="modal-body">
        {!state.skills.length || !state.suites.length ? (
          <Empty
            title="Cần skill và bộ test trước"
            description="Thêm skill và soạn test suite, hoặc mở bộ mẫu từ Overview."
          />
        ) : (
          <>
            <div className="form-grid">
              <Field label="Skill snapshot">
                <select
                  value={form.skillId}
                  onChange={(e) => set("skillId", e.target.value)}
                >
                  {state.skills.map((s: Skill) => (
                    <option value={s.id} key={s.id}>
                      {s.name} · {s.hash.slice(0, 6)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Test suite">
                <select
                  value={form.suiteId}
                  onChange={(e) => set("suiteId", e.target.value)}
                >
                  {suites.map((s: Suite) => (
                    <option value={s.id} key={s.id}>
                      {s.name} · {s.cases.length} cases
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mode-cards">
              <button
                className={form.mode === "quick" ? "selected" : ""}
                onClick={() => set("mode", "quick")}
              >
                <Zap size={20} />
                <strong>Quick Check</strong>
                <span>3 case · candidate · 1 trial</span>
                <small>Diagnostic, không kết luận lift.</small>
              </button>
              <button
                className={form.mode === "benchmark" ? "selected" : ""}
                onClick={() => set("mode", "benchmark")}
              >
                <GitCompareArrows size={20} />
                <strong>Benchmark</strong>
                <span>Tất cả case · with / without skill</span>
                <small>Lặp trials và đối chiếu baseline.</small>
              </button>
            </div>
            <div className="form-grid">
              <Field label="Execution backend">
                <select
                  value={form.backend}
                  onChange={(e) => set("backend", e.target.value)}
                >
                  <option value="mock">
                    Mock · synthetic CSV simulator · $0
                  </option>
                  <option value="codex">Codex CLI · OpenAI</option>
                  <option value="claude">Claude Code · Anthropic</option>
                  <option value="pi">Pi · OpenAI / Anthropic</option>
                </select>
              </Field>
              {form.mode === "benchmark" && (
                <Field label="Trials mỗi case / arm">
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.repetitions}
                    onChange={(e) => set("repetitions", Number(e.target.value))}
                  />
                </Field>
              )}
            </div>
            {form.backend !== "mock" ? (
              <>
                <div className="form-grid">
                  <Field label="Agent profile">
                    <select
                      value={form.profileId}
                      onChange={(e) => set("profileId", e.target.value)}
                    >
                      <option value="">Chọn profile đã nạp key</option>
                      {state.profiles
                        .filter((p: Profile) => p.available)
                        .map((p: Profile) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.model}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Ngân sách tối đa (USD)">
                    <input
                      type="number"
                      min={0.01}
                      max={10000}
                      step=".01"
                      value={form.budgetUsd}
                      onChange={(e) => set("budgetUsd", Number(e.target.value))}
                    />
                  </Field>
                </div>
                <div className="form-grid">
                  <Field label="Timeout mỗi trial (giây)">
                    <input
                      type="number"
                      min={10}
                      max={3600}
                      value={form.timeoutSeconds}
                      onChange={(e) =>
                        set("timeoutSeconds", Number(e.target.value))
                      }
                    />
                  </Field>
                  <Field label="Judge profile (tùy chọn)">
                    <select
                      value={form.judgeProfileId}
                      onChange={(e) => set("judgeProfileId", e.target.value)}
                    >
                      <option value="">Tắt · deterministic grading</option>
                      {state.profiles
                        .filter((p: Profile) => p.available)
                        .map((p: Profile) => (
                          <option value={p.id} key={p.id}>
                            {p.name} · advisory
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
                <button
                  className="text-button"
                  onClick={async () => {
                    try {
                      setDocker(await api("/diagnostics"));
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  <Terminal size={14} />
                  Kiểm tra Docker trước khi chạy
                </button>
                {docker && <div className="info-banner">{docker.message}</div>}
                <p className="form-help">
                  Mỗi trial có thể gọi model nhiều lần. Relay giới hạn request
                  và ngân sách; chi phí invoice có thể có độ trễ. Nội dung
                  inference sẽ tới provider đã chọn.
                </p>
              </>
            ) : (
              <div className="info-banner">
                <Beaker size={18} />
                <p>
                  Mock kiểm luồng app bằng simulator cố định. Kết quả này không
                  chứng minh chất lượng skill hoặc model.
                </p>
              </div>
            )}
            {form.mode === "benchmark" && (
              <Field label="So thêm với phiên bản trước (tùy chọn)">
                <select
                  value={form.previousSkillId}
                  onChange={(e) => set("previousSkillId", e.target.value)}
                >
                  <option value="">Không thêm arm previous</option>
                  {state.skills
                    .filter(
                      (s: Skill) =>
                        s.id !== form.skillId &&
                        s.name ===
                          state.skills.find((v: Skill) => v.id === form.skillId)
                            ?.name,
                    )
                    .map((s: Skill) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.hash.slice(0, 8)}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <FormError error={error} />
            {preview && (
              <div className="preview-plan">
                <div>
                  <strong>{preview.trials.length} trial</strong>
                  <span>
                    {form.backend} · {form.mode} ·{" "}
                    {form.backend === "mock"
                      ? "$0 inference"
                      : `budget ${dollars(form.budgetUsd)}`}
                  </span>
                </div>
                <p>
                  Suite hash <code>{preview.suiteHash.slice(0, 14)}</code> ·{" "}
                  {preview.claimsLift ? "Paired comparison" : "Diagnostic only"}
                </p>
                {preview.blockers.map((b) => (
                  <p className="form-error" key={b}>
                    {b}
                  </p>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={busy || !form.suiteId}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    setPreview(await api("/preview", body()));
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Xem kế hoạch chạy
              </button>
              <button
                className="button primary"
                disabled={busy || !preview || !!preview.blockers.length}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await submit({ ...body(), previewHash: preview!.hash });
                  } catch (e) {
                    setError((e as Error).message);
                    setBusy(false);
                  }
                }}
              >
                {busy ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Play size={15} />
                )}
                Bắt đầu chạy
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function RunDetail({
  run,
  refresh,
  back,
  work,
}: {
  run: Run;
  refresh: () => Promise<void>;
  back: () => void;
  work: (fn: () => Promise<any>) => any;
}) {
  const [tab, setTab] = useState("results"),
    [selected, setSelected] = useState<string | null>(null),
    [reason, setReason] = useState(""),
    [reviewVerdict, setReviewVerdict] = useState("pass");
  const trial = run.results.find((r) => r.id === selected) ?? run.results[0];
  const m = run.metrics;
  const active = ["running", "queued"].includes(run.status);
  const download = async (format: string) => {
    const r = await fetch(`/api/runs/${run.id}/export?format=${format}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!r.ok) throw Error("Export thất bại");
    const u = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = u;
    a.download = `evaluation-${run.id}.${format === "markdown" ? "md" : format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  return (
    <>
      <button className="text-button back" onClick={back}>
        ← Lịch sử đánh giá
      </button>
      <div className="page-heading">
        <div>
          <span className="eyebrow">EVALUATION / {run.id.slice(0, 8)}</span>
          <h1>{run.plan.skill.name}</h1>
          <p>
            {run.plan.suite.name} ·{" "}
            {run.plan.input.mode === "quick" ? "Quick Check" : "Benchmark"} ·{" "}
            {date(run.createdAt)}
          </p>
        </div>
        <div className="button-row">
          <Badge value={run.status} />
          {active ? (
            <button
              className="button secondary danger"
              onClick={() =>
                work(async () => {
                  await api(`/runs/${run.id}/cancel`, {});
                  await refresh();
                })
              }
            >
              <Square size={14} />
              Dừng run
            </button>
          ) : (
            <button
              className="button secondary"
              onClick={() => work(() => download("json"))}
            >
              <ArrowDownToLine size={15} />
              Export JSON
            </button>
          )}
        </div>
      </div>
      {run.executionBackend === "mock" && (
        <div className="info-banner">
          <Beaker size={18} />
          <p>
            <strong>Mock execution.</strong> Dữ liệu simulator dùng kiểm app;
            không dùng kết quả này để kết luận skill hữu ích hơn.
          </p>
        </div>
      )}
      {run.error && <div className="alert error">{run.error}</div>}
      <div className="stats-grid">
        <Stat
          icon={CheckCheck}
          label="OUTCOME PASS RATE"
          value={pct(m.successRate)}
          note={`${m.arms.candidate?.passed ?? 0} pass / ${m.arms.candidate?.scored ?? 0} candidate scored`}
        />
        <Stat
          icon={Activity}
          label="SCORING COVERAGE"
          value={pct(m.coverage)}
          note={`${run.results.length} / ${m.scheduled} trials hoàn tất`}
        />
        <Stat
          icon={GitCompareArrows}
          label="OBSERVED LIFT"
          value={
            m.liftPp == null
              ? "—"
              : `${m.liftPp >= 0 ? "+" : ""}${m.liftPp.toFixed(1)} pp`
          }
          note={
            m.pairedCases
              ? `${m.pairedCases} paired cases · ${m.ci ? "CI có sẵn" : "exploratory, chưa đủ CI"}`
              : "Không có paired baseline"
          }
        />
        <Stat
          icon={Zap}
          label="RECORDED SPEND"
          value={dollars(m.costUsd)}
          note={`${(m.durationMs / 1000).toFixed(1)}s tổng trial time`}
        />
      </div>
      <div className="tabs">
        <button
          className={tab === "results" ? "selected" : ""}
          onClick={() => setTab("results")}
        >
          Kết quả từng trial <span>{run.results.length}</span>
        </button>
        <button
          className={tab === "trace" ? "selected" : ""}
          onClick={() => setTab("trace")}
        >
          Trace & evidence
        </button>
        <button
          className={tab === "manifest" ? "selected" : ""}
          onClick={() => setTab("manifest")}
        >
          Frozen manifest
        </button>
      </div>
      {tab === "manifest" ? (
        <section className="panel manifest-panel">
          <div className="panel-heading">
            <h2>Cấu hình có thể kiểm chứng</h2>
            <button
              className="text-button"
              onClick={() => work(() => download("html"))}
            >
              Export HTML <ArrowDownToLine size={14} />
            </button>
          </div>
          <pre className="code-block">{JSON.stringify(run.plan, null, 2)}</pre>
        </section>
      ) : (
        <div className="results-layout">
          <section className="panel trials-panel">
            {run.results.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>CASE / ARM</th>
                      <th>OUTCOME</th>
                      <th>TIME</th>
                    </tr>
                  </thead>
                  <tbody>
                    {run.results.map((r) => (
                      <tr
                        className={trial?.id === r.id ? "selected-row" : ""}
                        key={r.id}
                        onClick={() => setSelected(r.id)}
                      >
                        <td>
                          <strong>
                            {run.plan.suite.cases.find((c) => c.id === r.caseId)
                              ?.name ?? r.caseId}
                          </strong>
                          <small>
                            {r.arm} · trial {r.repetition + 1}
                          </small>
                        </td>
                        <td>
                          <Badge value={r.status} />
                        </td>
                        <td>{(r.durationMs / 1000).toFixed(1)}s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="Đang chuẩn bị workspace"
                description="Evidence sẽ xuất hiện sau khi trial đầu tiên hoàn tất."
              />
            )}
          </section>
          <section className="panel evidence-panel">
            <div className="panel-heading">
              <h2>
                {tab === "trace" ? "Execution trace" : "Artifact & checks"}
              </h2>
              <span className="outline-tag">{run.executionBackend}</span>
            </div>
            {trial ? (
              <div className="evidence-body">
                {trial.error && <div className="form-error">{trial.error}</div>}
                {tab === "trace" ? (
                  <div className="trace-list">
                    {trial.events.map((e) => (
                      <div className="trace-event" key={e.seq}>
                        <div>
                          <span>{String(e.seq).padStart(2, "0")}</span>
                          <strong>{e.type}</strong>
                          <small>{e.certainty ?? "unknown"}</small>
                        </div>
                        <pre>{e.text}</pre>
                      </div>
                    ))}
                    {!trial.events.length && (
                      <p className="muted">
                        Không có event đầy đủ; không suy activation từ dữ liệu
                        thiếu.
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <h3 className="section-label">OUTPUT ARTIFACT</h3>
                    <pre className="code-block">
                      {trial.output ?? "(Không tạo output file)"}
                    </pre>
                    <h3 className="section-label">GRADER VERDICTS</h3>
                    {trial.scores.map((s) => (
                      <div className="score-row" key={s.criterion}>
                        <div>
                          <strong>{s.criterion}</strong>
                          <Badge value={s.verdict} />
                        </div>
                        <p>{s.reason}</p>
                      </div>
                    ))}
                    <details className="review-box">
                      <summary>Thêm nhận xét của người duyệt</summary>
                      <Field label="Kết luận review">
                        <select
                          value={reviewVerdict}
                          onChange={(e) => setReviewVerdict(e.target.value)}
                        >
                          <option value="pass">Pass</option>
                          <option value="fail">Fail</option>
                          <option value="unscored">Unscored</option>
                        </select>
                      </Field>
                      <Field label="Lý do">
                        <textarea
                          rows={2}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </Field>
                      <button
                        className="button secondary"
                        disabled={!reason.trim() || !trial.scores.length}
                        onClick={() =>
                          work(async () => {
                            await api(`/runs/${run.id}/review`, {
                              trialId: trial.id,
                              criterion: trial.scores[0].criterion,
                              verdict: reviewVerdict,
                              reason,
                            });
                            setReason("");
                            await refresh();
                          })
                        }
                      >
                        Lưu annotation
                      </button>
                      <p className="form-help">
                        Review bổ sung, không ghi đè verdict ban đầu.
                      </p>
                    </details>
                  </>
                )}
              </div>
            ) : (
              <div className="empty">Chưa có trial.</div>
            )}
          </section>
        </div>
      )}
      <div className="run-bottom">
        <span className="muted">
          Conclusion: <strong>{m.conclusion}</strong> · {m.errors} errors ·{" "}
          {m.unscored} unscored · activation unknown: {m.activation.unknown}
        </span>
        {!active && (
          <button
            className="text-button danger"
            onClick={() => {
              if (window.confirm("Xóa report và artifacts của run này?"))
                void work(async () => {
                  await api(`/runs/${run.id}`, undefined, "DELETE");
                  back();
                });
            }}
          >
            <Trash2 size={14} />
            Xóa run
          </button>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
