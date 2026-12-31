import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, Modal, Select, Tag } from "antd";
import { LoadingState } from "./LoadingState";
import { TableText } from "./TableText";
import { InlineMeta } from "./InlineMeta";
import { OptionItem } from "./OptionItem";
import { StatusTag } from "./StatusTag";
import { SurfaceState } from "./SurfaceState";
import type { CiBuild } from "./ciBuilds";

type BuildOption = { value: string; version?: string; commit: string; detail?: string; detailItems?: string[]; current?: boolean };

export function CiBuildSelect({ label = "CI 构建", entries, value, loading, disabled, error, onChange, onOpenChange }: {
  label?: string; entries: BuildOption[]; value?: string; loading: boolean; disabled?: boolean; error?: string;
  onChange: (value: string) => void; onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const current = entries.find(entry => entry.value === value);
  if (loading && disabled && !entries.length && !error) return <div className="field">
    <span>{label}</span>
    <LoadingState variant="section" skeleton="field" />
  </div>;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <Select id={id} style={{ width: "100%" }} placeholder="选择构建" value={value} loading={loading} disabled={disabled}
      virtual={false}
      showSearch={{ filterOption: (query, option) => !!option?.search.toLowerCase().includes(query.trim().toLowerCase()) }}
      options={entries.map((entry) => ({ ...entry, label: `${entry.version ?? "构建"} ${entry.commit.slice(0, 8)}`,
        search: [entry.version, entry.commit, ...(entry.detailItems ?? []), entry.detail].filter(Boolean).join(" ") }))}
      optionRender={({ data: entry }) => <OptionItem
        primary={<span data-choice-full={[entry.version, entry.commit, ...(entry.detailItems ?? []), entry.detail].filter(Boolean).join(" ")}><CiBuildTags version={entry.version} commit={entry.commit} /></span>}
        description={(entry.detailItems?.length || entry.detail) &&
          <InlineMeta items={entry.detailItems?.length ? entry.detailItems : [entry.detail]} />}
        status={entry.current && <StatusTag tone="success">当前运行</StatusTag>} />}
      labelRender={({ label: selected }) => <span className="version-text" data-choice-full={current && `${current.version ?? "构建"} ${current.commit}`}>{selected}</span>}
      notFoundContent={loading ? "正在读取构建" : error ? "构建读取失败" : entries.length ? "没有匹配构建" : "当前来源暂无可用构建"}
      onOpenChange={onOpenChange} onChange={onChange} />
  </div>;
}

export function CiBuildTags({ version, commit, jobId }: { version?: string | null; commit?: string; jobId?: number }) {
  if (!version && !commit && !jobId) return <span className="version-text">—</span>;
  return <span className="tag-row">
    {version && <Tag variant="filled"><span className="version-text">{version}</span></Tag>}
    {commit && <Tag variant="outlined">
      <TableText kind="code" className="version-text" full={commit}>{commit.slice(0, 8)}</TableText>
    </Tag>}
    {jobId && <Tag variant="outlined" title="CI 作业"><span className="version-text">#{jobId}</span></Tag>}
  </span>;
}

export function CiBuildPicker({ title, scope, disabled, load, onSelect, trigger, errorMessage }: {
  title: string;
  scope: string | number;
  disabled?: boolean;
  load: () => Promise<CiBuild[]>;
  onSelect: (build: CiBuild) => void;
  trigger?: (open: () => void) => ReactNode;
  errorMessage?: (cause: unknown) => string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [builds, setBuilds] = useState<CiBuild[]>([]);
  const [job, setJob] = useState<string>();
  const [error, setError] = useState("");
  const generation = useRef(0);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  useEffect(() => {
    const invalidate = () => { generation.current++; setOpen(false); };
    window.addEventListener("platform:ci-sources-changed", invalidate);
    return () => { generation.current++; window.removeEventListener("platform:ci-sources-changed", invalidate); };
  }, []);
  const [openedScope, setOpenedScope] = useState<typeof scope>();
  const selected = builds.find(({ jobId }) => String(jobId) === job);

  async function read() {
    const ticket = ++generation.current;
    const current = () => ticket === generation.current && currentScope.current === scope;
    setBuilds([]); setJob(undefined); setError(""); setLoading(true);
    try { const next = await load(); if (current()) setBuilds(next); }
    catch (cause) {
      if (current()) setError(errorMessage?.(cause) || (cause instanceof Error ? cause.message : "CI 构建读取失败"));
    }
    finally { if (current()) setLoading(false); }
  }

  function show() {
    if (disabled) return;
    setOpenedScope(scope);
    setOpen(true);
    void read();
  }

  function close() { ++generation.current; setOpen(false); }

  return <>
    {trigger ? trigger(show) : <Button disabled={disabled} aria-label={`选择 ${title} CI 构建`} onClick={show}>选择 CI 构建</Button>}
    <Modal open={open && openedScope === scope} title={`选择 ${title} CI 构建`} width={480}
      onCancel={close}
      okText="核对构建" cancelText="取消"
      okButtonProps={{ disabled: !selected || loading || !!error || disabled }}
      onOk={() => {
        if (!selected || loading || error || disabled || openedScope !== scope) return;
        close(); onSelect(selected);
      }}>
      <CiBuildSelect entries={builds.map((build) => ({ value: String(build.jobId), version: build.version, commit: build.commit,
        detailItems: [build.ref, `作业 #${build.jobId}`, build.pipelineId && `流水线 #${build.pipelineId}`, build.createdAt?.slice(0, 10)]
          .filter((part): part is string => !!part) }))}
        loading={loading} disabled={loading} value={job} error={error} onChange={setJob} />
      {error && <SurfaceState kind="error" title={error} action={<Button onClick={() => void read()}>重新读取</Button>} />}
    </Modal>
  </>;
}
