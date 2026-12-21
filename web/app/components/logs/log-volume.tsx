import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { parseUTC } from '~/utils/date';
import type { LogMarker } from './log-utils';

export type VolumeResponse = {
  bucket_secs: number;
  since: string;
  until: string;
  buckets: { at: number; total: number; warn: number; error: number }[];
};

type LogVolumeProps = {
  data?: VolumeResponse;
  markers?: LogMarker[];
  onZoom: (from: Date, to: Date) => void;
};

type Point = {
  at: number;
  other: number;
  warn: number;
  error: number;
};

function formatTick(seconds: number, span: number) {
  const date = new Date(seconds * 1000);
  if (span > 2 * 86400) {
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  }
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBucket(seconds: number, size: number) {
  const start = new Date(seconds * 1000);
  const end = new Date((seconds + size) * 1000);
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: size < 60 ? '2-digit' : undefined,
  };
  return `${start.toLocaleString(undefined, options)} – ${end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: size < 60 ? '2-digit' : undefined })}`;
}

export function LogVolume(props: LogVolumeProps) {
  const { data, markers, onZoom } = props;
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragEnd, setDragEnd] = useState<number | null>(null);

  const points = useMemo(() => {
    if (!data) {
      return [];
    }

    const size = data.bucket_secs;
    const start =
      Math.floor(parseUTC(data.since).getTime() / 1000 / size) * size;
    const end = Math.floor(parseUTC(data.until).getTime() / 1000 / size) * size;
    const byTime = new Map(data.buckets.map((bucket) => [bucket.at, bucket]));
    const result: Point[] = [];

    for (let at = start; at <= end; at += size) {
      const bucket = byTime.get(at);
      result.push({
        at,
        error: bucket?.error ?? 0,
        warn: bucket?.warn ?? 0,
        other: bucket ? bucket.total - bucket.warn - bucket.error : 0,
      });
    }
    return result;
  }, [data]);

  const totals = useMemo(() => {
    return points.reduce(
      (sum, point) => ({
        lines: sum.lines + point.other + point.warn + point.error,
        warn: sum.warn + point.warn,
        error: sum.error + point.error,
      }),
      { lines: 0, warn: 0, error: 0 }
    );
  }, [points]);

  const markerLines = useMemo(() => {
    if (!data || !markers || points.length === 0) {
      return [];
    }
    const size = data.bucket_secs;
    const first = points[0].at;
    const last = points[points.length - 1].at;
    return markers
      .map((marker) => ({
        label: marker.label,
        at: Math.floor(parseUTC(marker.at).getTime() / 1000 / size) * size,
      }))
      .filter((marker) => marker.at >= first && marker.at <= last);
  }, [data, markers, points]);

  if (!data) {
    return <div className="h-[100px] shrink-0 border-b border-border" />;
  }

  if (data.buckets.length === 0) {
    return null;
  }

  const span = points.length * data.bucket_secs;

  const finishDrag = () => {
    if (dragStart === null) {
      return;
    }
    const end = dragEnd ?? dragStart;
    const from = Math.min(dragStart, end);
    const to = Math.max(dragStart, end) + data.bucket_secs;
    setDragStart(null);
    setDragEnd(null);
    onZoom(new Date(from * 1000), new Date(to * 1000));
  };

  return (
    <div className="shrink-0 border-b border-border px-4 pb-1 pt-2.5">
      <div className="mb-1 flex items-center gap-4 text-[11px] text-text-tertiary">
        <span>
          <span className="text-text-secondary tabular-nums">
            {totals.lines.toLocaleString()}
          </span>{' '}
          lines
        </span>
        {totals.error > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-red-400" />
            <span className="tabular-nums text-text-secondary">
              {totals.error.toLocaleString()}
            </span>{' '}
            errors
          </span>
        ) : null}
        {totals.warn > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-amber-400" />
            <span className="tabular-nums text-text-secondary">
              {totals.warn.toLocaleString()}
            </span>{' '}
            warnings
          </span>
        ) : null}
        <span className="ml-auto hidden text-text-tertiary/70 sm:inline">
          Drag across the chart to zoom in
        </span>
      </div>
      <div className="h-[72px] w-full select-none">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={points}
            margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
            barCategoryGap={1}
            onMouseDown={(state) => {
              if (state?.activeLabel !== undefined) {
                setDragStart(Number(state.activeLabel));
                setDragEnd(Number(state.activeLabel));
              }
            }}
            onMouseMove={(state) => {
              if (dragStart !== null && state?.activeLabel !== undefined) {
                setDragEnd(Number(state.activeLabel));
              }
            }}
            onMouseUp={finishDrag}
            onMouseLeave={() => {
              setDragStart(null);
              setDragEnd(null);
            }}
          >
            <XAxis
              dataKey="at"
              tickFormatter={(value) => formatTick(Number(value), span)}
              stroke="rgba(255, 255, 255, 0.25)"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              minTickGap={60}
              height={20}
            />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.05)' }}
              isAnimationActive={false}
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) {
                  return null;
                }
                const point = payload[0].payload as Point;
                return (
                  <div className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-[11px] shadow-lg">
                    <div className="mb-1 text-text-tertiary">
                      {formatBucket(point.at, data.bucket_secs)}
                    </div>
                    <div className="text-text">
                      {(
                        point.other +
                        point.warn +
                        point.error
                      ).toLocaleString()}{' '}
                      lines
                    </div>
                    {point.error > 0 ? (
                      <div className="text-red-300">
                        {point.error.toLocaleString()} errors
                      </div>
                    ) : null}
                    {point.warn > 0 ? (
                      <div className="text-amber-200">
                        {point.warn.toLocaleString()} warnings
                      </div>
                    ) : null}
                  </div>
                );
              }}
            />
            <Bar
              dataKey="error"
              stackId="lines"
              fill="#ff9785"
              isAnimationActive={false}
            />
            <Bar
              dataKey="warn"
              stackId="lines"
              fill="#f1c65b"
              isAnimationActive={false}
            />
            <Bar
              dataKey="other"
              stackId="lines"
              fill="rgba(237, 236, 229, 0.22)"
              radius={[1, 1, 0, 0]}
              isAnimationActive={false}
            />
            {markerLines.map((marker) => (
              <ReferenceLine
                key={`${marker.at}-${marker.label}`}
                x={marker.at}
                stroke="#70b3ff"
                strokeDasharray="2 3"
                strokeOpacity={0.7}
              />
            ))}
            {dragStart !== null && dragEnd !== null && dragStart !== dragEnd ? (
              <ReferenceArea
                x1={Math.min(dragStart, dragEnd)}
                x2={Math.max(dragStart, dragEnd)}
                fill="rgba(112, 179, 255, 0.15)"
                stroke="none"
              />
            ) : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
