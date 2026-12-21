import type { LogLevel, LogPrefix, LogRecord } from '~/models/logs';
import { parseUTC } from '~/utils/date';

export type LogParams = Record<string, string | undefined>;

export type LogEndpoints = {
  list: string;
  volume?: string;
  context?: string;
  stream?: string;
};

export type LogSourceOption = {
  value: string;
  label: string;
};

export type LogMarker = {
  at: string;
  label: string;
};

export type LogRange = {
  value: string;
  label: string;
  minutes: number | null;
};

export const LOG_RANGES: LogRange[] = [
  { value: 'live', label: 'Live', minutes: null },
  { value: '15m', label: '15m', minutes: 15 },
  { value: '1h', label: '1h', minutes: 60 },
  { value: '6h', label: '6h', minutes: 360 },
  { value: '24h', label: '24h', minutes: 1440 },
  { value: '7d', label: '7d', minutes: 10080 },
];

export const LEVEL_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'error', label: 'Errors' },
  { value: 'warn', label: 'Warnings and errors' },
  { value: 'info', label: 'Info and above' },
];

export const STREAM_OPTIONS = [
  { value: 'stdout', label: 'stdout' },
  { value: 'stderr', label: 'stderr' },
];

export const PAGE_SIZES = [50, 100, 200, 500];

const ATTRIBUTE_SKIP_KEYS = new Set([
  'msg',
  'message',
  'level',
  'severity',
  'lvl',
  'levelname',
  'time',
  'timestamp',
  'ts',
  '@timestamp',
  'v',
  'pid',
  'hostname',
]);

export type ParsedMessage = {
  text: string;
  attributes: [string, string][];
  json: Record<string, unknown> | null;
  extraLines: number;
};

export function parseMessage(message: string): ParsedMessage {
  const json = parseJsonObject(message);
  if (json) {
    const text = pickJsonMessage(json);
    const attributes = Object.entries(json)
      .filter(([key]) => !ATTRIBUTE_SKIP_KEYS.has(key))
      .map(([key, value]) => [key, stringifyValue(value)] as [string, string]);

    return { text, attributes, json, extraLines: 0 };
  }

  const newline = message.indexOf('\n');
  if (newline === -1) {
    return { text: message, attributes: [], json: null, extraLines: 0 };
  }

  const extraLines = message.slice(newline + 1).split('\n').length;
  return {
    text: message.slice(0, newline),
    attributes: [],
    json: null,
    extraLines,
  };
}

export function parseJsonObject(
  message: string
): Record<string, unknown> | null {
  if (!message.startsWith('{')) {
    return null;
  }

  try {
    const value = JSON.parse(message);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function pickJsonMessage(json: Record<string, unknown>): string {
  const value = json.msg ?? json.message;
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return '';
}

export function stringifyValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value);
}

export function formatLogPrefix(prefix?: LogPrefix | null): string {
  if (!prefix) {
    return '';
  }
  if (typeof prefix === 'string') {
    return prefix;
  }
  if ('web' in prefix) {
    return `web.${prefix.web}`;
  }
  if ('worker' in prefix) {
    return `worker.${prefix.worker}`;
  }
  return prefix.custom;
}

export function formatSource(
  log: LogRecord,
  names?: Record<string, string>
): string {
  const prefix = formatLogPrefix(log.prefix);

  if (log.resource_kind === 'deployment') {
    if (prefix === 'system' || !prefix) {
      return 'build';
    }
    return prefix;
  }

  if (log.resource_kind === 'service') {
    return names?.[log.resource_id] ?? 'service';
  }

  if (log.resource_kind === 'cron') {
    return names?.[log.resource_id] ?? 'cron';
  }

  return prefix || 'system';
}

export function sourceTone(log: LogRecord): string {
  const prefix = formatLogPrefix(log.prefix);

  if (prefix.startsWith('web.')) {
    return 'text-emerald-400/90';
  }
  if (prefix.startsWith('worker.')) {
    return 'text-purple-300/90';
  }
  if (log.resource_kind === 'service') {
    return 'text-sky-400/90';
  }
  if (log.resource_kind === 'cron') {
    return 'text-amber-400/80';
  }
  return 'text-text-tertiary';
}

export function isErrorLevel(level?: LogLevel) {
  return level === 'error' || level === 'fatal';
}

export function levelLabel(level?: LogLevel) {
  if (!level) {
    return 'none';
  }
  return level;
}

export function compareLogs(a: LogRecord, b: LogRecord) {
  if (a.timestamp !== b.timestamp) {
    return a.timestamp < b.timestamp ? -1 : 1;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? -1 : 1;
}

export function toServerTime(date: Date): string {
  return date.toISOString().replace('Z', '');
}

export function formatClock(value: string, withDate: boolean): string {
  const date = parseUTC(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (n: number, size = 2) => n.toString().padStart(size, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;

  if (!withDate) {
    return time;
  }

  const day = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return `${day} ${time}`;
}

export function formatFullTime(value: string): string {
  const date = parseUTC(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });
}

export function formatLogLine(log: LogRecord): string {
  const prefix = formatLogPrefix(log.prefix);
  const parts = [`[${formatFullTime(log.timestamp)}]`];
  if (prefix) {
    parts.push(`[${prefix}]`);
  }
  if (log.level) {
    parts.push(`[${log.level}]`);
  }
  parts.push(log.message);
  return parts.join(' ');
}

function splitQuery(query: string): string[] {
  return query.match(/-?(?:[^\s"]+(?:"[^"]*")?|"[^"]*")/g) ?? [];
}

function positiveFieldKey(token: string): string | null {
  const match = token.match(/^([\w.@-]+):(?![<>])/);
  return match ? match[1].toLowerCase() : null;
}

export type SearchTerm = {
  raw: string;
  key: string;
  value: string;
  negate: boolean;
};

const FIELD_TERM = /^(-?)([\w.@-]+):(?!\/\/)(.+)$/;

export function splitSearch(query: string): {
  terms: SearchTerm[];
  text: string;
} {
  const terms: SearchTerm[] = [];
  const words: string[] = [];

  for (const token of splitQuery(query)) {
    const match = token.match(FIELD_TERM);
    if (!match) {
      words.push(token);
      continue;
    }
    terms.push({
      raw: token,
      key: match[2],
      value: match[3].replace(/^"|"$/g, ''),
      negate: match[1] === '-',
    });
  }

  return { terms, text: words.join(' ') };
}

export function joinSearch(terms: string[], text: string): string {
  return [...terms, text.trim()].filter(Boolean).join(' ');
}

export function addQueryToken(query: string, token: string): string {
  const opposite = token.startsWith('-') ? token.slice(1) : `-${token}`;
  const key = positiveFieldKey(token);
  const next = splitQuery(query).filter((item) => {
    if (item === token || item === opposite) {
      return false;
    }
    return !key || positiveFieldKey(item) !== key;
  });
  next.push(token);
  return next.join(' ');
}

export function fieldToken(key: string, value: string, exclude: boolean) {
  const needsQuotes = /\s/.test(value);
  const formatted = needsQuotes ? `"${value}"` : value;
  return `${exclude ? '-' : ''}${key}:${formatted}`;
}

const HTTP_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);
const METHOD_KEYS = ['method', 'http.method', 'req.method', 'request.method'];
const PATH_KEYS = [
  'path',
  'url.path',
  'http.path',
  'http.target',
  'route',
  'url',
  'uri',
  'req.url',
  'request.url',
];
const STATUS_KEYS = [
  'status',
  'statusCode',
  'status_code',
  'http.status',
  'http.status_code',
  'res.statusCode',
  'response.status',
];
const DURATION_KEYS = [
  'duration_ms',
  'durationMs',
  'responseTime',
  'response_time',
  'latency_ms',
  'elapsed_ms',
];
const TEXT_REQUEST =
  /\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\/[^\s"]*)(?:\s+HTTP\/[\d.]+"?)?\s+(\d{3})\b(?:.*?\b(\d+(?:\.\d+)?)\s?ms\b)?/;

export type RequestSummary = {
  method: string;
  path: string;
  status: number;
  statusKey: string | null;
  durationMs: number | null;
  keys: string[];
};

function readKey(json: Record<string, unknown>, key: string): unknown {
  if (key in json) {
    return json[key];
  }
  const [head, ...rest] = key.split('.');
  const child = json[head];
  if (rest.length === 0 || !child || typeof child !== 'object') {
    return undefined;
  }
  return readKey(child as Record<string, unknown>, rest.join('.'));
}

type FoundKey = { key: string; value: unknown };

function findKey(
  json: Record<string, unknown>,
  keys: string[]
): FoundKey | null {
  for (const key of keys) {
    const value = readKey(json, key);
    if (value !== undefined && value !== null && value !== '') {
      return { key, value };
    }
  }
  return null;
}

export function detectRequest(
  json: Record<string, unknown> | null,
  message: string
): RequestSummary | null {
  if (!json) {
    const match = message.match(TEXT_REQUEST);
    if (!match) {
      return null;
    }
    return {
      method: match[1],
      path: match[2],
      status: Number(match[3]),
      statusKey: null,
      durationMs: match[4] ? Number(match[4]) : null,
      keys: [],
    };
  }

  const method = findKey(json, METHOD_KEYS);
  const path = findKey(json, PATH_KEYS);
  const status = findKey(json, STATUS_KEYS);
  if (!method || !path || !status) {
    return null;
  }

  const methodName = String(method.value).toUpperCase();
  const statusCode = Number(status.value);
  if (!HTTP_METHODS.has(methodName) || !Number.isInteger(statusCode)) {
    return null;
  }

  const duration = findKey(json, DURATION_KEYS);
  const durationMs = duration ? Number(duration.value) : null;
  const found = [method, path, status, duration].filter(
    (item): item is FoundKey => item !== null
  );

  return {
    method: methodName,
    path: String(path.value),
    status: statusCode,
    statusKey: status.key in json ? status.key : null,
    durationMs: Number.isFinite(durationMs) ? durationMs : null,
    keys: found.map((item) => item.key).filter((key) => key in json),
  };
}

export function formatDuration(ms: number): string {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
  return `${Math.round(ms)}ms`;
}

const LOGFMT_PAIR = /(?:^|\s)([A-Za-z_][\w.-]*)=("[^"]*"|[^\s"]+)/g;

function textPairs(message: string): [string, string][] {
  const pairs: [string, string][] = [];
  for (const match of message.matchAll(LOGFMT_PAIR)) {
    pairs.push([match[1], match[2].replace(/^"|"$/g, '')]);
  }
  return pairs;
}

export type DiscoveredField = {
  key: string;
  values: { value: string; count: number }[];
};

const MAX_FIELDS = 12;
const MAX_VALUES = 8;
const MAX_VALUE_LENGTH = 80;

export function discoverFields(logs: LogRecord[]): DiscoveredField[] {
  const seen = new Map<string, Map<string, number>>();

  for (const log of logs) {
    const json = parseJsonObject(log.message);
    const pairs: [string, string][] = json
      ? Object.entries(json)
          .filter(
            ([key, value]) =>
              !ATTRIBUTE_SKIP_KEYS.has(key) &&
              value !== null &&
              typeof value !== 'object'
          )
          .map(([key, value]) => [key, String(value)])
      : textPairs(log.message.split('\n')[0]);

    for (const [key, value] of pairs) {
      if (ATTRIBUTE_SKIP_KEYS.has(key) || value.length > MAX_VALUE_LENGTH) {
        continue;
      }
      const counts = seen.get(key) ?? new Map<string, number>();
      counts.set(value, (counts.get(value) ?? 0) + 1);
      seen.set(key, counts);
    }
  }

  return [...seen.entries()]
    .map(([key, counts]) => ({
      key,
      total: [...counts.values()].reduce((sum, count) => sum + count, 0),
      distinct: counts.size,
      values: [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_VALUES)
        .map(([value, count]) => ({ value, count })),
    }))
    .sort((a, b) => b.total - a.total || a.distinct - b.distinct)
    .slice(0, MAX_FIELDS)
    .map(({ key, values }) => ({ key, values }));
}
