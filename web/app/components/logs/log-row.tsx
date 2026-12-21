import { memo } from 'react';
import { cn } from '~/utils/classname';
import type { LogItem } from './use-log-feed';
import {
  detectRequest,
  fieldToken,
  formatClock,
  formatDuration,
  formatSource,
  isErrorLevel,
  parseMessage,
  type RequestSummary,
  sourceTone,
} from './log-utils';

type LogRowProps = {
  item: LogItem;
  wrap: boolean;
  showDate: boolean;
  selected: boolean;
  sourceNames?: Record<string, string>;
  onSelect: (item: LogItem) => void;
  onFilter: (token: string) => void;
};

function LogRowBase(props: LogRowProps) {
  const { item, wrap, showDate, selected, sourceNames, onSelect, onFilter } =
    props;
  const { log, count } = item;
  const parsed = parseMessage(log.message);
  const request = detectRequest(parsed.json, parsed.text);
  const attributes = request
    ? parsed.attributes.filter(([key]) => !request.keys.includes(key))
    : parsed.attributes;
  const showDuration = !!parsed.json && request?.durationMs != null;
  const isError = isErrorLevel(log.level);
  const isWarn = log.level === 'warn';
  const text = parsed.json ? parsed.text : wrap ? log.message : parsed.text;

  const handleClick = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) {
      return;
    }
    onSelect(item);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) {
          onSelect(item);
        }
      }}
      className={cn(
        'group relative flex w-full cursor-pointer items-start gap-3 py-[3px] pl-4 pr-5 text-left font-mono text-[12px] leading-[1.6] transition-colors',
        selected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.035]',
        isError && !selected && 'bg-red-500/[0.05]'
      )}
    >
      <span
        className={cn(
          'absolute inset-y-0 left-0 w-[2px]',
          isError && 'bg-red-400/80',
          isWarn && 'bg-amber-400/70'
        )}
      />

      <span
        className={cn(
          'shrink-0 select-none whitespace-nowrap text-text-tertiary/80 tabular-nums',
          showDate ? 'w-[148px]' : 'w-[88px]'
        )}
      >
        {formatClock(log.timestamp, showDate)}
      </span>

      <span
        className={cn(
          'w-[84px] shrink-0 select-none truncate',
          sourceTone(log)
        )}
        title={formatSource(log, sourceNames)}
      >
        {formatSource(log, sourceNames)}
      </span>

      <span
        className={cn(
          'min-w-0 flex-1',
          wrap ? 'whitespace-pre-wrap break-words' : 'truncate whitespace-pre',
          isError ? 'text-red-300' : isWarn ? 'text-amber-200' : 'text-text'
        )}
      >
        {request ? <StatusChip request={request} onFilter={onFilter} /> : null}
        {request && parsed.json ? (
          <>
            <span className="text-text-secondary">{request.method}</span>{' '}
            <span>{request.path}</span>
            {text ? (
              <span className="text-text-tertiary">{`  ${text}`}</span>
            ) : null}
          </>
        ) : (
          text
        )}
        {attributes.length > 0 ? (
          <span className="text-text-tertiary/70">
            {text || request ? '  ' : ''}
            {attributes.map(([key, value], index) => (
              <span key={key}>
                {index > 0 ? ' ' : ''}
                <button
                  type="button"
                  title={`Filter by ${key}:${value} · Alt-click to exclude`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onFilter(fieldToken(key, value, event.altKey));
                  }}
                  className="inline rounded-sm hover:bg-white/[0.06] hover:text-text"
                >
                  <span className="text-text-tertiary/60">{key}=</span>
                  <span className="text-text-secondary/80">{value}</span>
                </button>
              </span>
            ))}
          </span>
        ) : null}
        {!wrap && parsed.extraLines > 0 ? (
          <span className="ml-2 select-none text-[11px] text-text-tertiary/70">
            +{parsed.extraLines} {parsed.extraLines === 1 ? 'line' : 'lines'}
          </span>
        ) : null}
      </span>

      {showDuration && request?.durationMs != null ? (
        <span
          className={cn(
            'w-[52px] shrink-0 select-none text-right tabular-nums',
            request.durationMs >= 1000
              ? 'text-amber-200/80'
              : 'text-text-tertiary/80'
          )}
        >
          {formatDuration(request.durationMs)}
        </span>
      ) : null}

      {count > 1 ? (
        <span className="shrink-0 select-none rounded bg-white/[0.06] px-1.5 text-[10px] leading-[18px] text-text-tertiary">
          ×{count}
        </span>
      ) : null}
    </div>
  );
}

type StatusChipProps = {
  request: RequestSummary;
  onFilter: (token: string) => void;
};

function StatusChip(props: StatusChipProps) {
  const { request, onFilter } = props;
  const { status, statusKey } = request;
  const className = cn(
    'mr-2 inline-flex h-[17px] select-none items-center rounded px-1 align-[1px] text-[11px] leading-none tabular-nums',
    status >= 500 && 'bg-red-500/[0.16] text-red-200',
    status >= 400 && status < 500 && 'bg-amber-500/[0.14] text-amber-200',
    status < 400 && 'bg-white/[0.07] text-text-secondary'
  );

  if (!statusKey) {
    return <span className={className}>{status}</span>;
  }

  return (
    <button
      type="button"
      title={`Filter by ${statusKey}:${status} · Alt-click to exclude`}
      onClick={(event) => {
        event.stopPropagation();
        onFilter(fieldToken(statusKey, String(status), event.altKey));
      }}
      className={cn(className, 'hover:brightness-125')}
    >
      {status}
    </button>
  );
}

export const LogRow = memo(LogRowBase);
