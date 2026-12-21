import { useQuery } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router';
import { ArrowUpRightOutline18 } from '~/components/icons/nucleo/ArrowUpRightOutline18';
import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { ChevronDownOutline18 } from '~/components/icons/nucleo/ChevronDownOutline18';
import { ChevronLeftOutline18 } from '~/components/icons/nucleo/ChevronLeftOutline18';
import { ChevronRightOutline18 } from '~/components/icons/nucleo/ChevronRightOutline18';
import { CircleDashedOutline18 } from '~/components/icons/nucleo/CircleDashedOutline18';
import { DownloadOutline18 } from '~/components/icons/nucleo/DownloadOutline18';
import { XmarkOutline18 } from '~/components/icons/nucleo/XmarkOutline18';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/interface/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '~/components/interface/popover';
import { cn } from '~/utils/classname';
import { httpGet } from '~/utils/http';
import { LogDrawer } from './log-drawer';
import {
  type FilterField,
  type FilterOption,
  type FilterValue,
  LogFilterBar,
} from './log-filter-bar';
import { LogRow } from './log-row';
import {
  LEVEL_OPTIONS,
  LOG_RANGES,
  type LogEndpoints,
  type LogMarker,
  type LogParams,
  type LogSourceOption,
  PAGE_SIZES,
  STREAM_OPTIONS,
  addQueryToken,
  discoverFields,
  fieldToken,
  joinSearch,
  splitSearch,
  toServerTime,
} from './log-utils';
import { LogVolume, type VolumeResponse } from './log-volume';
import {
  buildItems,
  buildLogUrl,
  type LogCursor,
  type LogItem,
  END_CURSOR,
  type LogOrder,
  useLogFeed,
} from './use-log-feed';

type LogViewerProps = {
  endpoints: LogEndpoints;
  fixedParams?: LogParams;
  sources?: LogSourceOption[];
  deployments?: FilterOption[];
  sourceNames?: Record<string, string>;
  markers?: LogMarker[];
  since?: string;
  live?: boolean;
  order?: LogOrder;
  defaultPageSize?: number;
  urlState?: boolean;
  showVolume?: boolean;
  emptyMessage?: string;
  className?: string;
};

type FilterState = {
  q: string;
  level: string;
  source: string;
  source_op: string;
  stream: string;
  deployment: string;
  range: string;
  from: string;
  to: string;
};

const DEFAULT_FILTERS: FilterState = {
  q: '',
  level: '',
  source: '',
  source_op: '',
  stream: '',
  deployment: '',
  range: 'live',
  from: '',
  to: '',
};

const FILTER_KEYS = Object.keys(DEFAULT_FILTERS) as (keyof FilterState)[];
const WRAP_KEY = 'slasha.logs.wrap';
const PAGE_SIZE_KEY = 'slasha.logs.page-size';
const LIVE_VOLUME_MINUTES = 60;
const SEGMENT_ACTIVE =
  'bg-surface text-text shadow-[0_1px_2px_rgb(0_0_0/25%),0_0_0_1px_var(--color-border)]';

function useFilters(urlState: boolean) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [local, setLocal] = useState<FilterState>(DEFAULT_FILTERS);

  const filters: FilterState = urlState
    ? (Object.fromEntries(
        FILTER_KEYS.map((key) => [
          key,
          searchParams.get(key) ?? DEFAULT_FILTERS[key],
        ])
      ) as FilterState)
    : local;

  const update = useCallback(
    (patch: Partial<FilterState>) => {
      if (!urlState) {
        setLocal((current) => ({ ...current, ...patch }));
        return;
      }

      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (value === DEFAULT_FILTERS[key as keyof FilterState]) {
              next.delete(key);
            } else {
              next.set(key, value);
            }
          }
          return next;
        },
        { replace: true }
      );
    },
    [urlState, setSearchParams]
  );

  return { filters, update };
}

function rangeWindow(filters: FilterState, anchor: number) {
  if (filters.range === 'custom' && filters.from && filters.to) {
    return { since: filters.from, until: filters.to };
  }

  const range = LOG_RANGES.find((item) => item.value === filters.range);
  if (!range || range.minutes === null) {
    return null;
  }

  return {
    since: toServerTime(new Date(anchor - range.minutes * 60_000)),
    until: toServerTime(new Date(anchor)),
  };
}

function readPageSize(fallback: number) {
  const stored = Number(window.localStorage.getItem(PAGE_SIZE_KEY));
  if (PAGE_SIZES.includes(stored)) {
    return stored;
  }
  return fallback;
}

export function LogViewer(props: LogViewerProps) {
  const {
    endpoints,
    fixedParams,
    sources,
    deployments,
    sourceNames,
    markers,
    since,
    live = true,
    order = 'newest',
    defaultPageSize = 100,
    urlState = false,
    showVolume = true,
    emptyMessage,
    className,
  } = props;

  const { filters, update } = useFilters(urlState);
  const search = useMemo(() => splitSearch(filters.q), [filters.q]);
  const [draft, setDraft] = useState(search.text);
  const [anchor, setAnchor] = useState(() => Date.now());
  const [selected, setSelected] = useState<LogItem | null>(null);
  const [wrap, setWrap] = useState(false);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(search.text);
  }, [search.text]);

  useEffect(() => {
    setWrap(window.localStorage.getItem(WRAP_KEY) === '1');
    if (order === 'newest') {
      setPageSize(readPageSize(defaultPageSize));
    }
  }, [order, defaultPageSize]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === 'Escape' && !typing) {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const window_ = since ? null : rangeWindow(filters, anchor);
  const isLive = live && (since ? true : filters.range === 'live');

  const params = useMemo<LogParams>(
    () => ({
      q: filters.q || undefined,
      level: filters.level || undefined,
      source: filters.source || undefined,
      source_op:
        filters.source && filters.source_op === 'not' ? 'not' : undefined,
      stream: filters.stream || undefined,
      resource: filters.deployment || undefined,
      since: window_?.since,
      until: window_?.until,
      ...fixedParams,
    }),
    [
      fixedParams,
      filters.q,
      filters.level,
      filters.source,
      filters.source_op,
      filters.stream,
      filters.deployment,
      since,
      window_?.since,
      window_?.until,
    ]
  );

  const pagingKey = JSON.stringify([params, order, pageSize]);
  const [paging, setPaging] = useState<{ key: string; stack: LogCursor[] }>({
    key: pagingKey,
    stack: [],
  });
  if (paging.key !== pagingKey) {
    setPaging({ key: pagingKey, stack: [] });
  }
  const stack = paging.key === pagingKey ? paging.stack : [];
  const cursor = stack[stack.length - 1] ?? null;
  const page = stack.length + 1;
  const atEnd = cursor === END_CURSOR;

  const feed = useLogFeed({
    endpoints,
    params,
    order,
    pageSize,
    cursor,
    live: isLive,
  });

  const items = useMemo(() => buildItems(feed.logs), [feed.logs]);

  const volume = useQuery({
    queryKey: ['log-volume', endpoints.volume, params, since, isLive],
    enabled: showVolume && !!endpoints.volume,
    refetchInterval: isLive ? 15_000 : false,
    queryFn: () => {
      const volumeSince =
        since ??
        params.since ??
        toServerTime(new Date(Date.now() - LIVE_VOLUME_MINUTES * 60_000));
      return httpGet<VolumeResponse>(
        buildLogUrl(endpoints.volume ?? '', { ...params, since: volumeSince })
      );
    },
  });

  const discovered = useMemo(() => discoverFields(feed.logs), [feed.logs]);

  const fields = useMemo<FilterField[]>(() => {
    const list: FilterField[] = [];
    if (sources && sources.length > 0) {
      list.push({
        key: 'source',
        label: 'Source',
        verb: 'is',
        multiple: true,
        negatable: true,
        plural: 'sources',
        options: sources,
      });
    }
    list.push({
      key: 'stream',
      label: 'Stream',
      verb: 'is',
      multiple: false,
      negatable: false,
      options: STREAM_OPTIONS,
    });
    if (deployments && deployments.length > 0) {
      list.push({
        key: 'deployment',
        label: 'Deployment',
        verb: 'is',
        multiple: false,
        negatable: false,
        options: deployments,
      });
    }
    for (const field of discovered) {
      list.push({
        key: `${FIELD_PREFIX}${field.key}`,
        label: field.key,
        verb: 'is',
        multiple: false,
        negatable: true,
        custom: true,
        group: 'Fields on this page',
        options: field.values.map((item) => ({
          value: item.value,
          label: item.value,
          hint: item.count.toLocaleString(),
        })),
      });
    }
    search.terms.forEach((term, index) => {
      const comparison = /^[<>]=?/.test(term.value);
      list.push({
        key: `${TERM_PREFIX}${index}`,
        label: term.key,
        verb: comparison ? '' : 'is',
        multiple: false,
        negatable: true,
        custom: true,
        hidden: true,
        options:
          discovered
            .find((field) => field.key === term.key)
            ?.values.map((item) => ({
              value: item.value,
              label: item.value,
              hint: item.count.toLocaleString(),
            })) ?? [],
      });
    });
    return list;
  }, [sources, deployments, discovered, search.terms]);

  const filterValues: Record<string, FilterValue> = {
    ...Object.fromEntries(
      search.terms.map((term, index) => [
        `${TERM_PREFIX}${index}`,
        { values: [term.value], negate: term.negate },
      ])
    ),
    source: {
      values: filters.source ? filters.source.split(',') : [],
      negate: filters.source_op === 'not',
    },
    stream: { values: filters.stream ? [filters.stream] : [], negate: false },
    deployment: {
      values: filters.deployment ? [filters.deployment] : [],
      negate: false,
    },
  };

  const changeFilter = (key: string, value: FilterValue | null) => {
    setSelected(null);
    if (key.startsWith(TERM_PREFIX)) {
      const target = Number(key.slice(TERM_PREFIX.length));
      const terms = search.terms.flatMap((term, index) => {
        if (index !== target) {
          return [term.raw];
        }
        const picked = value?.values[0];
        return picked ? [fieldToken(term.key, picked, value.negate)] : [];
      });
      update({ q: joinSearch(terms, search.text) });
      return;
    }
    if (key.startsWith(FIELD_PREFIX)) {
      const picked = value?.values[0];
      if (picked) {
        addToken(
          fieldToken(key.slice(FIELD_PREFIX.length), picked, value.negate)
        );
      }
      return;
    }
    if (key === 'stream' || key === 'deployment') {
      update({ [key]: value?.values[0] ?? '' });
      return;
    }
    update({
      source: value?.values.join(',') ?? '',
      source_op: value?.negate ? 'not' : '',
    });
  };

  const changeLevel = (level: string) => {
    setSelected(null);
    update({ level });
  };

  const applySearch = (value: string) => {
    const next = joinSearch(
      search.terms.map((term) => term.raw),
      value
    );
    if (next === filters.q) {
      return;
    }
    setSelected(null);
    update({ q: next });
  };

  const addToken = (token: string) => {
    setSelected(null);
    update({ q: addQueryToken(filters.q, token) });
  };

  const setRange = (value: string) => {
    setAnchor(Date.now());
    setSelected(null);
    update({ range: value, from: '', to: '' });
  };

  const zoom = (from: Date, to: Date) => {
    setSelected(null);
    update({
      range: 'custom',
      from: toServerTime(from),
      to: toServerTime(to),
    });
  };

  const toggleWrap = () => {
    const next = !wrap;
    setWrap(next);
    window.localStorage.setItem(WRAP_KEY, next ? '1' : '0');
  };

  const changePageSize = (size: number) => {
    setPageSize(size);
    window.localStorage.setItem(PAGE_SIZE_KEY, String(size));
  };

  const goNext = () => {
    const last = feed.logs[feed.logs.length - 1];
    if (!last) {
      return;
    }
    setSelected(null);
    setPaging({
      key: pagingKey,
      stack: [...stack, { timestamp: last.timestamp, id: last.id }],
    });
  };

  const goPrevious = () => {
    setSelected(null);
    setPaging({ key: pagingKey, stack: stack.slice(0, -1) });
  };

  const goEnd = () => {
    setSelected(null);
    setPaging({ key: pagingKey, stack: [...stack, END_CURSOR] });
  };

  const goFirst = () => {
    setSelected(null);
    setPaging({ key: pagingKey, stack: [] });
  };

  const downloadUrl = buildLogUrl(endpoints.list, {
    ...params,
    download: 'true',
  });

  const showDate =
    !!since ||
    filters.range === '7d' ||
    filters.range === '24h' ||
    filters.range === 'custom';

  const hasFilters =
    !!filters.q ||
    !!filters.level ||
    !!filters.source ||
    !!filters.stream ||
    !!filters.deployment;
  const streaming = isLive && (order === 'oldest' || page === 1);

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-surface',
        className
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
          <LogFilterBar
            fields={fields}
            filters={filterValues}
            level={filters.level}
            levels={LEVEL_OPTIONS}
            onLevelChange={changeLevel}
            query={draft}
            placeholder="Search logs, e.g. timeout -healthcheck status:500"
            inputRef={searchRef}
            help={<SearchHelp />}
            onFilterChange={changeFilter}
            onQueryChange={setDraft}
            onSubmit={applySearch}
            onClear={() => {
              setDraft('');
              setSelected(null);
              update({
                q: '',
                source: '',
                source_op: '',
                stream: '',
                deployment: '',
              });
            }}
          />

          {since ? null : (
            <div className="flex items-center gap-0.5 rounded-lg bg-surface-strong p-0.5">
              {LOG_RANGES.map((range) => (
                <button
                  key={range.value}
                  type="button"
                  onClick={() => setRange(range.value)}
                  className={cn(
                    'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors',
                    filters.range === range.value
                      ? SEGMENT_ACTIVE
                      : 'text-text-tertiary hover:text-text-secondary'
                  )}
                >
                  {range.value === 'live' ? (
                    <span
                      className={cn(
                        'size-1.5 rounded-full',
                        streaming
                          ? 'animate-pulse bg-emerald-400'
                          : 'bg-text-tertiary/60'
                      )}
                    />
                  ) : null}
                  {range.label}
                </button>
              ))}
              {filters.range === 'custom' ? (
                <button
                  type="button"
                  onClick={() => setRange('live')}
                  title="Clear zoom"
                  className={cn(
                    'flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px]',
                    SEGMENT_ACTIVE
                  )}
                >
                  Zoomed
                  <XmarkOutline18 className="size-3 text-text-tertiary" />
                </button>
              ) : null}
            </div>
          )}

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={toggleWrap}
              title="Wrap long lines"
              className={cn(
                'h-8 rounded-lg border px-2.5 text-[12px] transition-colors',
                wrap
                  ? 'border-border-strong bg-white/[0.06] text-text'
                  : 'border-border text-text-tertiary hover:text-text'
              )}
            >
              Wrap
            </button>
            <a
              href={downloadUrl}
              download
              title="Download these logs"
              className="flex size-8 items-center justify-center rounded-lg border border-border text-text-tertiary !no-underline transition-colors hover:bg-white/[0.06] hover:text-text"
            >
              <DownloadOutline18 className="size-3.5" />
            </a>
          </div>
        </div>

        {showVolume && endpoints.volume ? (
          <LogVolume data={volume.data} markers={markers} onZoom={zoom} />
        ) : null}

        <LogList
          key={pagingKey}
          feed={feed}
          items={items}
          order={order}
          page={page}
          atEnd={atEnd}
          wrap={wrap}
          showDate={showDate}
          streaming={streaming}
          selectedId={selected?.log.id}
          sourceNames={sourceNames}
          hasFilters={hasFilters}
          emptyMessage={emptyMessage}
          onSelect={setSelected}
          onFilter={addToken}
        />

        <Pager
          order={order}
          page={page}
          lineCount={feed.logs.length}
          pageSize={pageSize}
          hasNext={feed.hasMore}
          streaming={streaming}
          canGoLive={isLive && order === 'newest' && page > 1}
          onPrevious={goPrevious}
          onNext={goNext}
          onFirst={goFirst}
          onEnd={order === 'oldest' && !atEnd ? goEnd : undefined}
          atEnd={atEnd}
          onPageSize={order === 'newest' ? changePageSize : undefined}
        />
      </div>

      {selected ? (
        <LogDrawer
          key={selected.log.id}
          item={selected}
          contextUrl={endpoints.context}
          sourceNames={sourceNames}
          onClose={() => setSelected(null)}
          onFilter={addToken}
        />
      ) : null}
    </div>
  );
}

type LogListProps = {
  feed: ReturnType<typeof useLogFeed>;
  items: LogItem[];
  order: LogOrder;
  page: number;
  atEnd: boolean;
  wrap: boolean;
  showDate: boolean;
  streaming: boolean;
  selectedId?: string;
  sourceNames?: Record<string, string>;
  hasFilters: boolean;
  emptyMessage?: string;
  onSelect: (item: LogItem) => void;
  onFilter: (token: string) => void;
};

function LogList(props: LogListProps) {
  const {
    feed,
    items,
    order,
    page,
    atEnd,
    wrap,
    showDate,
    streaming,
    selectedId,
    sourceNames,
    hasFilters,
    emptyMessage,
    onSelect,
    onFilter,
  } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const { setHold } = feed;

  useEffect(() => {
    atBottomRef.current = atEnd;
    scrollRef.current?.scrollTo({ top: 0 });
    setHold(false);
  }, [page, atEnd, setHold]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || order !== 'oldest' || !(streaming || atEnd)) {
      return;
    }
    if (atBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [items, order, streaming, atEnd]);

  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }
    atBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 40;
    if (order === 'newest') {
      setHold(element.scrollTop > 16);
    }
  };

  const showLatest = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    setHold(false);
  };

  if (feed.status === 'loading') {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 text-[13px] text-text-tertiary">
        <CircleDashedOutline18 className="size-4 animate-spin" />
        Loading logs…
      </div>
    );
  }

  if (feed.status === 'error' && items.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-8 text-center">
        <p className="text-[13px] text-red-300">Could not load logs</p>
        <p className="max-w-md text-[12px] text-text-tertiary">{feed.error}</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-8 text-center">
        <p className="text-[13px] text-text-secondary">
          {hasFilters ? 'No lines match these filters' : 'No logs here yet'}
        </p>
        <p className="max-w-md text-[12px] text-text-tertiary">
          {emptyMessage ??
            (streaming
              ? 'New lines show up here as soon as they are written.'
              : 'Try a wider time range. Slasha keeps runtime logs for 14 days by default.')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto py-1 custom-scrollbar transition-opacity',
          feed.refreshing && 'opacity-60'
        )}
      >
        {items.map((item) => (
          <LogRow
            key={item.log.id}
            item={item}
            wrap={wrap}
            showDate={showDate}
            selected={item.log.id === selectedId}
            sourceNames={sourceNames}
            onSelect={onSelect}
            onFilter={onFilter}
          />
        ))}
      </div>

      {feed.queued.length > 0 ? (
        <button
          type="button"
          onClick={showLatest}
          className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-[12px] text-text-secondary shadow-lg transition-colors hover:text-text"
        >
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
          {feed.queued.length} new {feed.queued.length === 1 ? 'line' : 'lines'}
        </button>
      ) : null}
    </div>
  );
}

type PagerProps = {
  order: LogOrder;
  page: number;
  lineCount: number;
  pageSize: number;
  hasNext: boolean;
  streaming: boolean;
  canGoLive: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onFirst: () => void;
  onEnd?: () => void;
  atEnd: boolean;
  onPageSize?: (size: number) => void;
};

function Pager(props: PagerProps) {
  const {
    order,
    page,
    lineCount,
    pageSize,
    hasNext,
    streaming,
    canGoLive,
    onPrevious,
    onNext,
    onFirst,
    onEnd,
    atEnd,
    onPageSize,
  } = props;

  const start = (page - 1) * pageSize + 1;
  const end = (page - 1) * pageSize + lineCount;
  const previousLabel = order === 'newest' ? 'Newer' : 'Earlier';
  const nextLabel = order === 'newest' ? 'Older' : 'Later';

  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-border px-3 py-1.5 text-[12px] text-text-tertiary">
      <span className="tabular-nums">
        {lineCount === 0 ? 'No lines' : null}
        {lineCount > 0 && atEnd
          ? `Latest ${lineCount.toLocaleString()} lines`
          : null}
        {lineCount > 0 && !atEnd
          ? `${start.toLocaleString()}–${end.toLocaleString()}`
          : null}
        {order === 'newest' ? ', newest first' : ''}
      </span>
      {streaming ? (
        <span className="flex items-center gap-1.5 text-emerald-300/80">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
          Live
        </span>
      ) : null}
      {canGoLive ? (
        <button
          type="button"
          onClick={onFirst}
          className="flex items-center gap-1 text-text-secondary hover:text-text"
        >
          Live is paused on older pages · Back to latest
          <ArrowUpRightOutline18 className="size-3" />
        </button>
      ) : null}

      <div className="ml-auto flex items-center gap-1">
        {onPageSize ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-7 items-center gap-1 rounded-md px-2 text-text-tertiary transition-colors hover:bg-white/[0.05] hover:text-text"
              >
                {pageSize} per page
                <ChevronDownOutline18 className="size-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {PAGE_SIZES.map((size) => (
                <DropdownMenuItem key={size} onClick={() => onPageSize(size)}>
                  {size === pageSize ? (
                    <CheckOutline18 className="size-3.5" />
                  ) : (
                    <span className="size-3.5" />
                  )}
                  {size} per page
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <button
          type="button"
          disabled={page === 1}
          onClick={onPrevious}
          className="flex h-7 items-center gap-1 rounded-md px-2 text-text-secondary transition-colors enabled:hover:bg-white/[0.05] enabled:hover:text-text disabled:opacity-40"
        >
          <ChevronLeftOutline18 className="size-3" />
          {previousLabel}
        </button>
        {onEnd ? (
          <button
            type="button"
            disabled={!hasNext || lineCount === 0}
            onClick={onEnd}
            className="flex h-7 items-center gap-1 rounded-md px-2 text-text-secondary transition-colors enabled:hover:bg-white/[0.05] enabled:hover:text-text disabled:opacity-40"
          >
            Jump to latest
          </button>
        ) : null}
        <button
          type="button"
          disabled={!hasNext || lineCount === 0}
          onClick={onNext}
          className="flex h-7 items-center gap-1 rounded-md px-2 text-text-secondary transition-colors enabled:hover:bg-white/[0.05] enabled:hover:text-text disabled:opacity-40"
        >
          {nextLabel}
          <ChevronRightOutline18 className="size-3" />
        </button>
      </div>
    </div>
  );
}

const FIELD_PREFIX = 'field:';
const TERM_PREFIX = 'term:';

const SEARCH_EXAMPLES = [
  ['timeout', 'lines that contain "timeout"'],
  ['"connection reset"', 'an exact phrase'],
  ['-healthcheck', 'hide lines that contain "healthcheck"'],
  ['status:500', 'lines where the status field is 500'],
  ['duration_ms:>1000', 'numeric fields support > >= < <='],
  ['-path:/health', 'hide lines with this path'],
];

function SearchHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Search syntax"
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-[12px] text-text-tertiary hover:bg-white/[0.06] hover:text-text"
        >
          ?
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <p className="mb-2 text-[12px] text-text-secondary">
          Every word must match. Fields work for JSON and key=value lines. Click
          the search box to pick a field, or click a value in a line. Alt-click
          excludes it. Press / to jump here.
        </p>
        <div className="flex flex-col gap-1.5">
          {SEARCH_EXAMPLES.map(([example, meaning]) => (
            <div
              key={example}
              className="flex items-baseline gap-3 text-[12px]"
            >
              <code className="w-[120px] shrink-0 font-mono text-text">
                {example}
              </code>
              <span className="text-text-tertiary">{meaning}</span>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
