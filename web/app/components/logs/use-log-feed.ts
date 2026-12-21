import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { LogRecord } from '~/models/logs';
import { httpGet } from '~/utils/http';
import { compareLogs, type LogEndpoints, type LogParams } from './log-utils';

export type LogOrder = 'newest' | 'oldest';

export type LogCursor = { timestamp: string; id: string };

export const END_CURSOR: LogCursor = { timestamp: 'end', id: 'end' };

export type LogItem = {
  log: LogRecord;
  count: number;
};

type LogPage = { logs: LogRecord[]; has_more: boolean };

type FeedState = {
  logs: LogRecord[];
  queued: LogRecord[];
  hasMore: boolean;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  refreshing: boolean;
};

type FeedAction =
  | { type: 'loading' }
  | { type: 'loaded'; logs: LogRecord[]; hasMore: boolean }
  | { type: 'failed'; error: string }
  | { type: 'live'; logs: LogRecord[]; hold: boolean; keepNewest: boolean }
  | { type: 'flush'; keepNewest: boolean };

type FeedOptions = {
  endpoints: LogEndpoints;
  params: LogParams;
  order: LogOrder;
  pageSize: number;
  cursor: LogCursor | null;
  live: boolean;
};

const INITIAL_STATE: FeedState = {
  logs: [],
  queued: [],
  hasMore: false,
  status: 'loading',
  error: null,
  refreshing: false,
};

function sameLine(a: LogRecord, b: LogRecord) {
  return (
    a.message === b.message &&
    a.resource_id === b.resource_id &&
    a.level === b.level &&
    JSON.stringify(a.prefix) === JSON.stringify(b.prefix)
  );
}

export function buildItems(logs: LogRecord[]): LogItem[] {
  const items: LogItem[] = [];
  for (const log of logs) {
    const last = items[items.length - 1];
    if (last && sameLine(last.log, log)) {
      last.count += 1;
      continue;
    }
    items.push({ log, count: 1 });
  }
  return items;
}

function sortLogs(logs: LogRecord[], order: LogOrder) {
  const sorted = [...logs].sort(compareLogs);
  if (order === 'newest') {
    sorted.reverse();
  }
  return sorted;
}

function mergeLive(
  state: FeedState,
  incoming: LogRecord[],
  order: LogOrder,
  pageSize: number,
  keepNewest: boolean
): FeedState {
  const seen = new Set(state.logs.map((log) => log.id));
  const fresh = incoming.filter((log) => !seen.has(log.id));
  if (fresh.length === 0) {
    return state;
  }

  const merged = sortLogs([...state.logs, ...fresh], order);
  if (merged.length <= pageSize) {
    return { ...state, logs: merged };
  }

  if (keepNewest) {
    return { ...state, logs: merged.slice(-pageSize) };
  }

  return { ...state, logs: merged.slice(0, pageSize), hasMore: true };
}

function createReducer(order: LogOrder, pageSize: number) {
  return function feedReducer(state: FeedState, action: FeedAction): FeedState {
    if (action.type === 'loading') {
      if (state.status === 'ready') {
        return { ...state, refreshing: true };
      }
      return { ...INITIAL_STATE };
    }

    if (action.type === 'failed') {
      return {
        ...state,
        logs: [],
        queued: [],
        status: 'error',
        error: action.error,
        refreshing: false,
      };
    }

    if (action.type === 'loaded') {
      return {
        logs: sortLogs(action.logs, order),
        queued: [],
        hasMore: action.hasMore,
        status: 'ready',
        error: null,
        refreshing: false,
      };
    }

    if (action.type === 'flush') {
      if (state.queued.length === 0) {
        return state;
      }
      return mergeLive(
        { ...state, queued: [] },
        state.queued,
        order,
        pageSize,
        action.keepNewest
      );
    }

    if (order === 'oldest' && state.hasMore) {
      return state;
    }

    if (action.hold) {
      const queuedIds = new Set(state.queued.map((log) => log.id));
      const fresh = action.logs.filter((log) => !queuedIds.has(log.id));
      return {
        ...state,
        queued: [...state.queued, ...fresh].slice(-pageSize),
      };
    }

    return mergeLive(state, action.logs, order, pageSize, action.keepNewest);
  };
}

function withParams(url: string, params: LogParams) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  if (!query) {
    return url;
  }
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

export function buildLogUrl(url: string, params: LogParams) {
  return withParams(url, params);
}

function shiftSeconds(timestamp: string, seconds: number) {
  const date = new Date(`${timestamp}Z`);
  date.setSeconds(date.getSeconds() + seconds);
  return date.toISOString().replace('Z', '');
}

export function useLogFeed(options: FeedOptions) {
  const { endpoints, params, order, pageSize, cursor, live } = options;
  const reducer = useMemo(
    () => createReducer(order, pageSize),
    [order, pageSize]
  );
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const paramsKey = JSON.stringify(params);
  const cursorKey = cursor ? `${cursor.timestamp}|${cursor.id}` : '';
  const holdRef = useRef(false);

  const setHold = useCallback((hold: boolean) => {
    holdRef.current = hold;
    if (!hold) {
      dispatch({ type: 'flush', keepNewest: false });
    }
  }, []);

  useEffect(() => {
    let active = true;
    let source: EventSource | null = null;
    let ready = false;
    let opened = false;
    let pending: LogRecord[] = [];
    let reloading = false;
    let reloadAgain = false;
    const baseParams: LogParams = JSON.parse(paramsKey);
    const [cursorTs, cursorId] = cursorKey ? cursorKey.split('|') : [];
    const atEnd = cursorTs === END_CURSOR.timestamp;

    const pageParams = (): LogParams => {
      if (order === 'newest') {
        if (!cursorTs) {
          return {};
        }
        return { before_ts: cursorTs, before_id: cursorId };
      }
      if (atEnd) {
        return {};
      }
      if (cursorTs) {
        return { after_ts: cursorTs, after_id: cursorId };
      }
      if (baseParams.since) {
        return { after_ts: shiftSeconds(baseParams.since, -1) };
      }
      return { after_ts: '1970-01-01T00:00:00' };
    };

    const load = () => {
      if (reloading) {
        reloadAgain = true;
        return;
      }
      reloading = true;
      ready = false;
      dispatch({ type: 'loading' });
      httpGet<LogPage>(
        withParams(endpoints.list, {
          ...baseParams,
          ...pageParams(),
          limit: String(pageSize),
        })
      )
        .then((page) => {
          if (!active) {
            return;
          }
          dispatch({
            type: 'loaded',
            logs: page.logs,
            hasMore: atEnd ? false : page.has_more,
          });
          ready = true;
          if (pending.length > 0) {
            dispatch({
              type: 'live',
              logs: pending,
              hold: holdRef.current,
              keepNewest: atEnd,
            });
            pending = [];
          }
        })
        .catch((error: unknown) => {
          if (!active) {
            return;
          }
          dispatch({
            type: 'failed',
            error:
              error instanceof Error ? error.message : 'Could not load logs',
          });
        })
        .finally(() => {
          reloading = false;
          if (active && reloadAgain) {
            reloadAgain = false;
            load();
          }
        });
    };

    const streamUrl = endpoints.stream;
    const canStream = live && !!streamUrl && (order === 'oldest' || !cursorTs);

    if (canStream && streamUrl) {
      source = new EventSource(withParams(streamUrl, baseParams));
      const onRecord = (event: MessageEvent) => {
        if (!event.data) {
          return;
        }
        let record: LogRecord;
        try {
          record = JSON.parse(event.data) as LogRecord;
        } catch {
          return;
        }
        if (!ready) {
          pending.push(record);
          return;
        }
        dispatch({
          type: 'live',
          logs: [record],
          hold: holdRef.current,
          keepNewest: atEnd,
        });
      };
      source.addEventListener('log', onRecord);
      source.onmessage = onRecord;
      source.addEventListener('lagged', () => load());
      source.onopen = () => {
        if (opened) {
          load();
        }
        opened = true;
      };
    }

    load();

    return () => {
      active = false;
      source?.close();
    };
  }, [
    endpoints.list,
    endpoints.stream,
    paramsKey,
    cursorKey,
    order,
    pageSize,
    live,
  ]);

  return { ...state, setHold };
}
