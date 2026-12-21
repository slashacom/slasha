import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { CopyOutline18 } from '~/components/icons/nucleo/CopyOutline18';
import { EyeOutline18 } from '~/components/icons/nucleo/EyeOutline18';
import { EyeSlashOutline18 } from '~/components/icons/nucleo/EyeSlashOutline18';
import { XmarkOutline18 } from '~/components/icons/nucleo/XmarkOutline18';
import type { LogRecord } from '~/models/logs';
import { cn } from '~/utils/classname';
import { httpGet } from '~/utils/http';
import type { LogItem } from './use-log-feed';
import { buildLogUrl } from './use-log-feed';
import {
  fieldToken,
  formatClock,
  formatFullTime,
  formatLogLine,
  formatLogPrefix,
  formatSource,
  isErrorLevel,
  parseMessage,
  stringifyValue,
} from './log-utils';

type LogDrawerProps = {
  item: LogItem;
  contextUrl?: string;
  sourceNames?: Record<string, string>;
  onClose: () => void;
  onFilter: (token: string) => void;
};

type ContextResponse = { before: LogRecord[]; after: LogRecord[] };

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };
  return { copied, copy };
}

function LevelPill(props: { log: LogRecord }) {
  const { log } = props;
  if (!log.level) {
    return null;
  }

  return (
    <span
      className={cn(
        'rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide',
        isErrorLevel(log.level) && 'bg-red-500/15 text-red-300',
        log.level === 'warn' && 'bg-amber-500/15 text-amber-200',
        !isErrorLevel(log.level) &&
          log.level !== 'warn' &&
          'bg-white/[0.06] text-text-tertiary'
      )}
    >
      {log.level}
    </span>
  );
}

export function LogDrawer(props: LogDrawerProps) {
  const { item, contextUrl, sourceNames, onClose, onFilter } = props;
  const { log, count } = item;
  const parsed = parseMessage(log.message);
  const { copied, copy } = useCopy();
  const prefix = formatLogPrefix(log.prefix);

  const context = useQuery({
    queryKey: ['log-context', contextUrl, log.id],
    enabled: !!contextUrl,
    queryFn: () =>
      httpGet<ContextResponse>(
        buildLogUrl(contextUrl ?? '', {
          resource_id: log.resource_id,
          prefix,
          timestamp: log.timestamp,
          id: log.id,
        })
      ),
  });

  const body = parsed.json ? JSON.stringify(parsed.json, null, 2) : log.message;
  const source = formatSource(log, sourceNames);

  return (
    <aside className="flex h-full w-[440px] shrink-0 flex-col border-l border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <LevelPill log={log} />
        <span className="truncate text-[13px] text-text">{source}</span>
        <span className="truncate text-[12px] text-text-tertiary">
          {formatFullTime(log.timestamp)}
        </span>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-md text-text-tertiary transition-colors hover:bg-white/[0.06] hover:text-text"
        >
          <XmarkOutline18 className="size-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="flex flex-col gap-2 px-4 py-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-text-tertiary">Message</span>
            <div className="flex items-center gap-1">
              <CopyButton
                label="Copy line"
                done={copied === 'line'}
                onClick={() => copy('line', formatLogLine(log))}
              />
              <CopyButton
                label="Copy JSON"
                done={copied === 'json'}
                onClick={() => copy('json', JSON.stringify(log, null, 2))}
              />
            </div>
          </div>
          <pre className="max-h-[40vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-code-bg p-3 font-mono text-[12px] leading-relaxed text-code-text custom-scrollbar">
            {body}
          </pre>
          {count > 1 ? (
            <p className="text-[11px] text-text-tertiary">
              This line repeated {count} times in a row.
            </p>
          ) : null}
        </div>

        {parsed.json ? (
          <div className="border-t border-border px-4 py-4">
            <span className="text-[11px] text-text-tertiary">Fields</span>
            <div className="mt-2 flex flex-col">
              {Object.entries(parsed.json).map(([key, value]) => (
                <FieldRow
                  key={key}
                  name={key}
                  value={stringifyValue(value)}
                  copied={copied === `field:${key}`}
                  onCopy={() => copy(`field:${key}`, stringifyValue(value))}
                  onFilter={onFilter}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="border-t border-border px-4 py-4">
          <span className="text-[11px] text-text-tertiary">Details</span>
          <dl className="mt-2 grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[12px]">
            <dt className="text-text-tertiary">Source</dt>
            <dd className="text-text-secondary">{source}</dd>
            {prefix ? (
              <>
                <dt className="text-text-tertiary">Process</dt>
                <dd className="text-text-secondary">{prefix}</dd>
              </>
            ) : null}
            <dt className="text-text-tertiary">Stream</dt>
            <dd className="text-text-secondary">{log.stream}</dd>
            <dt className="text-text-tertiary">Time (UTC)</dt>
            <dd className="font-mono text-[11px] text-text-secondary">
              {log.timestamp.replace('T', ' ')}
            </dd>
            <dt className="text-text-tertiary">{log.resource_kind}</dt>
            <dd className="truncate font-mono text-[11px] text-text-secondary">
              {log.resource_id}
            </dd>
          </dl>
        </div>

        {contextUrl ? (
          <div className="border-t border-border py-4">
            <span className="px-4 text-[11px] text-text-tertiary">
              Lines around this one from the same process
            </span>
            <div className="mt-2 font-mono text-[11px] leading-[1.6]">
              {context.isLoading ? (
                <p className="px-4 text-text-tertiary">Loading…</p>
              ) : null}
              {context.data ? (
                <>
                  {context.data.before.map((line) => (
                    <ContextLine key={line.id} log={line} />
                  ))}
                  <ContextLine log={log} current />
                  {context.data.after.map((line) => (
                    <ContextLine key={line.id} log={line} />
                  ))}
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function CopyButton(props: {
  label: string;
  done: boolean;
  onClick: () => void;
}) {
  const { label, done, onClick } = props;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] text-text-tertiary transition-colors hover:bg-white/[0.06] hover:text-text"
    >
      {done ? (
        <CheckOutline18 className="size-3 text-emerald-400" />
      ) : (
        <CopyOutline18 className="size-3" />
      )}
      {done ? 'Copied' : label}
    </button>
  );
}

function FieldRow(props: {
  name: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  onFilter: (token: string) => void;
}) {
  const { name, value, copied, onCopy, onFilter } = props;
  const canFilter = value.length <= 120 && !value.includes('\n');

  return (
    <div className="group flex items-start gap-3 rounded-md px-2 py-1 -mx-2 hover:bg-white/[0.03]">
      <span className="w-[110px] shrink-0 truncate font-mono text-[11px] leading-5 text-text-tertiary">
        {name}
      </span>
      <span className="min-w-0 flex-1 break-words font-mono text-[11px] leading-5 text-text-secondary">
        {value}
      </span>
      <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        {canFilter ? (
          <>
            <IconAction
              title="Show only lines with this value"
              onClick={() => onFilter(fieldToken(name, value, false))}
            >
              <EyeOutline18 className="size-3" />
            </IconAction>
            <IconAction
              title="Hide lines with this value"
              onClick={() => onFilter(fieldToken(name, value, true))}
            >
              <EyeSlashOutline18 className="size-3" />
            </IconAction>
          </>
        ) : null}
        <IconAction title="Copy value" onClick={onCopy}>
          {copied ? (
            <CheckOutline18 className="size-3 text-emerald-400" />
          ) : (
            <CopyOutline18 className="size-3" />
          )}
        </IconAction>
      </span>
    </div>
  );
}

function IconAction(props: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const { title, onClick, children } = props;
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex size-6 items-center justify-center rounded text-text-tertiary transition-colors hover:bg-white/[0.08] hover:text-text"
    >
      {children}
    </button>
  );
}

function ContextLine(props: { log: LogRecord; current?: boolean }) {
  const { log, current } = props;
  const parsed = parseMessage(log.message);
  const text = parsed.json ? parsed.text || log.message : parsed.text;

  return (
    <div
      className={cn(
        'flex gap-3 px-4',
        current ? 'bg-sky-500/10 text-text' : 'text-text-secondary/80',
        isErrorLevel(log.level) && !current && 'text-red-300/90'
      )}
    >
      <span className="shrink-0 text-text-tertiary/70 tabular-nums">
        {formatClock(log.timestamp, false)}
      </span>
      <span className="min-w-0 flex-1 truncate">{text}</span>
    </div>
  );
}
