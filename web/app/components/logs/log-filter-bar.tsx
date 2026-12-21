import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftOutline18 } from '~/components/icons/nucleo/ArrowLeftOutline18';
import { CheckOutline18 } from '~/components/icons/nucleo/CheckOutline18';
import { ChevronExpandYOutline18 } from '~/components/icons/nucleo/ChevronExpandYOutline18';
import { MagnifierOutline18 } from '~/components/icons/nucleo/MagnifierOutline18';
import { XmarkOutline18 } from '~/components/icons/nucleo/XmarkOutline18';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '~/components/interface/dropdown-menu';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '~/components/interface/popover';
import { cn } from '~/utils/classname';

export type FilterOption = {
  value: string;
  label: string;
  hint?: string;
};

export type FilterField = {
  key: string;
  label: string;
  verb: string;
  multiple: boolean;
  negatable: boolean;
  plural?: string;
  group?: string;
  custom?: boolean;
  hidden?: boolean;
  options: FilterOption[];
};

export type FilterValue = {
  values: string[];
  negate: boolean;
};

type LogFilterBarProps = {
  fields: FilterField[];
  filters: Record<string, FilterValue>;
  level: string;
  levels: FilterOption[];
  query: string;
  placeholder: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  help: React.ReactNode;
  onLevelChange: (level: string) => void;
  onFilterChange: (key: string, value: FilterValue | null) => void;
  onQueryChange: (query: string) => void;
  onSubmit: (query: string) => void;
  onClear: () => void;
};

const EMPTY_VALUE: FilterValue = { values: [], negate: false };

function pickerWidth(field: FilterField | null) {
  const long = field?.options.some((option) => option.label.length > 24);
  return long ? 'w-96' : 'w-64';
}

function isSet(value?: FilterValue) {
  return !!value && value.values.length > 0;
}

function describeValues(field: FilterField, value: FilterValue) {
  const labels = value.values.map(
    (item) =>
      field.options.find((option) => option.value === item)?.label ?? item
  );
  if (labels.length <= 2) {
    return labels.join(', ');
  }
  return `${labels.length} ${field.plural ?? 'values'}`;
}

export function LogFilterBar(props: LogFilterBarProps) {
  const {
    fields,
    filters,
    level,
    levels,
    query,
    placeholder,
    inputRef,
    help,
    onLevelChange,
    onFilterChange,
    onQueryChange,
    onSubmit,
    onClear,
  } = props;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const skipOpenRef = useRef(false);

  const menuFields = fields.filter((field) => !field.hidden);
  const activeFields = fields.filter((field) => isSet(filters[field.key]));
  const stepField = fields.find((field) => field.key === step) ?? null;
  const hasContent = activeFields.length > 0 || query.length > 0;

  const focusInput = () => {
    skipOpenRef.current = true;
    inputRef.current?.focus();
    requestAnimationFrame(() => {
      skipOpenRef.current = false;
    });
  };

  const openMenu = () => {
    if (menuFields.length === 0) {
      return;
    }
    setStep(null);
    setActive(0);
    setOpen(true);
  };

  const closeMenu = () => {
    setOpen(false);
    setStep(null);
  };

  const pickField = (key: string) => {
    setStep(key);
  };

  const removeLast = () => {
    const last = activeFields[activeFields.length - 1];
    if (last) {
      onFilterChange(last.key, null);
    }
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const menuOpen = open && step === null;

    if (menuOpen && event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, menuFields.length - 1));
      return;
    }
    if (menuOpen && event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
      return;
    }
    if (menuOpen && event.key === 'Enter' && query.length === 0) {
      event.preventDefault();
      pickField(menuFields[active].key);
      return;
    }
    if (!open && event.key === 'ArrowDown') {
      event.preventDefault();
      openMenu();
      return;
    }
    if (event.key === 'Escape') {
      if (open) {
        closeMenu();
        return;
      }
      if (query.length > 0) {
        onQueryChange('');
        onSubmit('');
      }
      return;
    }
    if (event.key === 'Backspace' && query.length === 0) {
      removeLast();
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          closeMenu();
        }
      }}
    >
      <PopoverAnchor asChild>
        <div
          ref={barRef}
          className="flex min-h-8 min-w-[300px] flex-1 flex-wrap items-center gap-1 rounded-lg border border-border bg-bg py-[3px] pl-[3px] pr-1 transition-colors focus-within:border-border-strong"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              event.preventDefault();
              inputRef.current?.focus();
            }
          }}
        >
          <LevelMenu value={level} levels={levels} onChange={onLevelChange} />

          <MagnifierOutline18 className="ml-1 mr-0.5 size-3.5 shrink-0 text-text-tertiary" />

          {activeFields.map((field) => (
            <FilterChip
              key={field.key}
              field={field}
              value={filters[field.key]}
              open={editing === field.key}
              onOpenChange={(next) => setEditing(next ? field.key : null)}
              onChange={(value) => onFilterChange(field.key, value)}
            />
          ))}

          <form
            className="flex min-w-[160px] flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              closeMenu();
              onSubmit(query);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => {
                if (!skipOpenRef.current) {
                  openMenu();
                }
              }}
              onClick={() => {
                if (!open) {
                  openMenu();
                }
              }}
              onChange={(event) => {
                onQueryChange(event.target.value);
                if (event.target.value.length > 0 && step === null) {
                  setOpen(false);
                }
              }}
              onBlur={() => onSubmit(query)}
              onKeyDown={onInputKeyDown}
              placeholder={activeFields.length > 0 ? 'Search' : placeholder}
              className="h-6 w-full bg-transparent px-1 font-mono text-[12px] text-text outline-none placeholder:font-sans placeholder:text-text-tertiary/80"
            />
          </form>

          {hasContent ? (
            <button
              type="button"
              title="Clear search and filters"
              onClick={onClear}
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-text-tertiary hover:bg-white/[0.06] hover:text-text"
            >
              <XmarkOutline18 className="size-3" />
            </button>
          ) : null}
          {help}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={6}
        className={cn(pickerWidth(stepField), 'p-1')}
        onOpenAutoFocus={(event) => {
          if (step === null) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          const target = event.target as Node | null;
          if (step === null && target && barRef.current?.contains(target)) {
            event.preventDefault();
          }
        }}
      >
        {stepField ? (
          <FilterPicker
            field={stepField}
            value={filters[stepField.key] ?? EMPTY_VALUE}
            onChange={(next) => onFilterChange(stepField.key, next)}
            onBack={() => {
              setStep(null);
              focusInput();
            }}
            onClose={() => {
              closeMenu();
              focusInput();
            }}
          />
        ) : (
          <div className="flex max-h-80 flex-col overflow-y-auto py-0.5 custom-scrollbar">
            {menuFields.map((field, index) => {
              const value = filters[field.key];
              const heading =
                field.group && field.group !== menuFields[index - 1]?.group
                  ? field.group
                  : null;
              return (
                <div key={field.key} className="flex flex-col">
                  {heading ? (
                    <p className="mt-1 border-t border-border px-2.5 pb-1 pt-2 text-[11px] text-text-tertiary">
                      {heading}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onMouseMove={() => setActive(index)}
                    onClick={() => pickField(field.key)}
                    className={cn(
                      'flex h-8 w-full shrink-0 items-center gap-2 rounded px-2.5 text-left text-[13px] text-text-secondary',
                      field.group && 'font-mono text-[12px]',
                      index === active && 'bg-white/[0.06] text-text'
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {field.label}
                    </span>
                    {value && isSet(value) ? (
                      <span className="max-w-[120px] truncate text-[11px] text-text-tertiary">
                        {describeValues(field, value)}
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

type LevelMenuProps = {
  value: string;
  levels: FilterOption[];
  onChange: (value: string) => void;
};

function LevelMenu(props: LevelMenuProps) {
  const { value, levels, onChange } = props;
  const current = levels.find((item) => item.value === value) ?? levels[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] transition-colors',
            value
              ? 'bg-white/[0.08] text-text'
              : 'bg-white/[0.04] text-text-secondary hover:bg-white/[0.07] hover:text-text'
          )}
        >
          {current.label}
          <ChevronExpandYOutline18 className="size-3 text-text-tertiary" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel>Levels</DropdownMenuLabel>
        {levels.map((item) => (
          <DropdownMenuItem
            key={item.value || 'all'}
            onClick={() => onChange(item.value)}
          >
            <span className="flex-1">{item.label}</span>
            {item.value === value ? (
              <CheckOutline18 className="size-3.5" />
            ) : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type FilterChipProps = {
  field: FilterField;
  value: FilterValue;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: FilterValue | null) => void;
};

function FilterChip(props: FilterChipProps) {
  const { field, value, open, onOpenChange, onChange } = props;
  const verb = value.negate ? `${field.verb} not` : field.verb;
  const flipped = value.negate ? field.verb : `${field.verb} not`;

  return (
    <span className="inline-flex h-6 shrink-0 items-stretch gap-px text-[12px]">
      <button
        type="button"
        disabled={!field.negatable}
        title={
          field.negatable ? `Switch to "${field.label} ${flipped}"` : undefined
        }
        onClick={() => onChange({ ...value, negate: !value.negate })}
        className="flex items-center rounded-l-md bg-white/[0.07] pl-2 pr-1.5 text-text-secondary transition-colors enabled:hover:bg-white/[0.11] enabled:hover:text-text"
      >
        {field.label}
        <span className="ml-1 text-text-tertiary">{verb}</span>
      </button>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex max-w-[220px] items-center px-1.5 transition-colors',
              value.negate
                ? 'bg-red-500/[0.12] text-red-200 hover:bg-red-500/[0.18]'
                : 'bg-sky-500/[0.12] text-sky-200 hover:bg-sky-500/[0.18]'
            )}
          >
            <span className="truncate">{describeValues(field, value)}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className={cn(pickerWidth(field), 'p-1')}>
          <FilterPicker
            field={field}
            value={value}
            onChange={onChange}
            onClose={() => onOpenChange(false)}
          />
        </PopoverContent>
      </Popover>
      <button
        type="button"
        title={`Remove ${field.label.toLowerCase()} filter`}
        onClick={() => onChange(null)}
        className={cn(
          'flex items-center rounded-r-md px-1 transition-colors',
          value.negate
            ? 'bg-red-500/[0.12] text-red-200/70 hover:text-red-100'
            : 'bg-sky-500/[0.12] text-sky-200/70 hover:text-sky-100'
        )}
      >
        <XmarkOutline18 className="size-2.5" />
      </button>
    </span>
  );
}

type FilterPickerProps = {
  field: FilterField;
  value: FilterValue;
  onChange: (value: FilterValue | null) => void;
  onClose: () => void;
  onBack?: () => void;
};

function FilterPicker(props: FilterPickerProps) {
  const { field, value: stored, onChange, onClose, onBack } = props;
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const [pendingNegate, setPendingNegate] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const value: FilterValue =
    stored.values.length > 0 ? stored : { values: [], negate: pendingNegate };

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const items = useMemo(() => {
    const typed = search.trim();
    const needle = typed.toLowerCase();
    const matches = field.options.filter((option) =>
      option.label.toLowerCase().includes(needle)
    );
    const exact = matches.some((option) => option.value === typed);
    if (!field.custom || typed.length === 0 || exact) {
      return matches;
    }
    return [{ value: typed, label: typed, hint: 'Use this' }, ...matches];
  }, [field, search]);

  const choose = (index: number) => {
    const item = items[index];
    if (!item) {
      return;
    }

    if (!field.multiple) {
      onChange({ values: [item.value], negate: value.negate });
      onClose();
      return;
    }

    const has = value.values.includes(item.value);
    const values = has
      ? value.values.filter((existing) => existing !== item.value)
      : [...value.values, item.value];
    onChange(values.length > 0 ? { ...value, values } : null);
  };

  const setNegate = (negate: boolean) => {
    if (value.values.length === 0) {
      setPendingNegate(negate);
      return;
    }
    onChange({ ...value, negate });
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1 border-b border-border px-1 pb-1">
        {onBack ? (
          <button
            type="button"
            title="Back"
            onClick={onBack}
            className="flex size-6 shrink-0 items-center justify-center rounded text-text-tertiary hover:text-text"
          >
            <ArrowLeftOutline18 className="size-3" />
          </button>
        ) : null}
        <input
          ref={searchRef}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, items.length - 1));
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
              return;
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              choose(active);
              return;
            }
            if (event.key === 'Backspace' && search.length === 0 && onBack) {
              onBack();
            }
          }}
          placeholder={
            field.custom ? 'Type a value, or >100, <=5…' : `${field.label}…`
          }
          className="h-7 w-full bg-transparent px-1.5 text-[12px] text-text outline-none placeholder:text-text-tertiary"
        />
      </div>

      {field.negatable ? (
        <div className="flex gap-0.5 px-1 pt-1">
          {[false, true].map((negate) => (
            <button
              key={String(negate)}
              type="button"
              onClick={() => setNegate(negate)}
              className={cn(
                'h-6 flex-1 rounded text-[11px] transition-colors',
                value.negate === negate
                  ? 'bg-white/[0.08] text-text'
                  : 'text-text-tertiary hover:text-text-secondary'
              )}
            >
              {negate ? `${field.verb} not` : field.verb}
            </button>
          ))}
        </div>
      ) : null}

      <div className="max-h-64 overflow-y-auto py-1 custom-scrollbar">
        {items.length === 0 ? (
          <p className="px-2.5 py-2 text-[12px] text-text-tertiary">
            Nothing matches
          </p>
        ) : null}
        {items.map((item, index) => {
          const checked = value.values.includes(item.value);
          return (
            <button
              key={item.value}
              type="button"
              onMouseMove={() => setActive(index)}
              onClick={() => choose(index)}
              className={cn(
                'flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px] text-text-secondary',
                index === active && 'bg-white/[0.06] text-text'
              )}
            >
              <span
                className={cn(
                  'flex size-3.5 shrink-0 items-center justify-center',
                  field.multiple && 'rounded-[3px] border border-border-strong',
                  field.multiple &&
                    checked &&
                    'border-transparent bg-text text-bg'
                )}
              >
                {checked ? <CheckOutline18 className="size-2.5" /> : null}
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  field.custom && 'font-mono'
                )}
              >
                {item.label}
              </span>
              {item.hint ? (
                <span className="shrink-0 text-[11px] text-text-tertiary tabular-nums">
                  {item.hint}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
