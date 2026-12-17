export const CHART_COLORS = {
  cpu: '#48d4bf',
  memory: '#a276e2',
  networkRx: '#70b3ff',
  networkTx: '#e68637',
  diskRead: '#e66d51',
  diskWrite: '#e9bc2c',
  load: '#62cd90',
} as const;

export const CHART_MARGIN = { top: 10, right: 5, left: -20, bottom: 0 };

export const GRID_STROKE = 'rgba(255, 255, 255, 0.05)';

export const AXIS_PROPS = {
  stroke: 'rgba(255, 255, 255, 0.3)',
  fontSize: 10,
  tickLine: false,
} as const;

export const TOOLTIP_PROPS = {
  contentStyle: {
    backgroundColor: '#282626',
    borderColor: '#31332d',
    borderRadius: '10px',
    color: '#edece5',
  },
  labelStyle: {
    color: '#aaa99f',
    fontSize: '11px',
  },
  itemStyle: { fontSize: '12px' },
} as const;
