import { BellOutline18 } from '~/components/icons/nucleo/BellOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { ShieldCheckOutline18 } from '~/components/icons/nucleo/ShieldCheckOutline18';
import { EmptyPage } from '~/components/global/empty-page';

type AlertEmptyStateProps = {
  type: 'incidents' | 'notifications';
  hasRules?: boolean;
  className?: string;
};

export function AlertEmptyState(props: AlertEmptyStateProps) {
  const { type, hasRules = true, className } = props;

  if (type === 'notifications') {
    return (
      <EmptyPage
        icon={BellOutline18}
        size="sm"
        bordered={false}
        title="No triggers recorded."
        subtitle="Delivery attempts show up here."
        className={className}
      />
    );
  }

  if (!hasRules) {
    return (
      <EmptyPage
        icon={BellOutline18}
        fill
        title="Nothing is being watched yet."
        subtitle="Create a rule to start getting alerts."
        actionLabel="Create rule"
        actionIcon={<PlusOutline18 className="size-3.5" />}
        actionTo="/alerts/rules/new"
        secondaryLabel="Add a channel"
        secondaryTo="/alerts/channels/new"
        className={className}
      />
    );
  }

  return (
    <EmptyPage
      icon={ShieldCheckOutline18}
      fill
      title="All clear. No alerts."
      subtitle="Rules are running. Alerts show up here."
      secondaryLabel="View rules"
      secondaryTo="/alerts/rules"
      className={className}
    />
  );
}
