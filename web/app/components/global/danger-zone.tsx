import { Button } from '~/components/interface/button';

export type DangerZoneItem = {
  title: string;
  description: string;
  label: string;
  color?: 'error' | 'neutral' | 'primary' | 'success';
  onAction: () => void;
};

type DangerZoneProps = {
  description: string;
  actionTitle?: string;
  actionDescription?: string;
  actionLabel?: string;
  onAction?: () => void;
  items?: DangerZoneItem[];
  showHeading?: boolean;
};

export function DangerZone(props: DangerZoneProps) {
  const {
    description,
    actionTitle,
    actionDescription,
    actionLabel,
    onAction,
    items,
    showHeading = true,
  } = props;

  const resolvedItems: DangerZoneItem[] =
    items ??
    (actionTitle && actionLabel && onAction
      ? [
          {
            title: actionTitle,
            description: actionDescription ?? '',
            label: actionLabel,
            color: 'error',
            onAction,
          },
        ]
      : []);

  return (
    <div>
      {showHeading ? (
        <div className="mb-2.5 px-0.5">
          <h3 className="text-[13px] text-text-secondary">Danger zone</h3>
          <p className="mt-0.5 text-[12px] text-text-tertiary">{description}</p>
        </div>
      ) : null}

      <div className="divide-y divide-border/60 rounded-2xl border border-[#a95647]/40 bg-surface">
        {resolvedItems.map((item) => (
          <div
            key={item.title}
            className="flex items-center justify-between gap-6 px-5 py-4"
          >
            <div>
              <h4 className="text-[14px] font-medium text-text">
                {item.title}
              </h4>
              <p className="mt-0.5 max-w-prose text-pretty text-[13px] text-text-tertiary">
                {item.description}
              </p>
            </div>
            <Button
              label={item.label}
              color={item.color ?? 'error'}
              size="sm"
              className="shrink-0"
              onClick={item.onAction}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
