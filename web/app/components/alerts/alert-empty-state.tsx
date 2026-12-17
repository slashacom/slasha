import { Bell, Plus, ShieldCheck } from 'lucide-react';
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
        icon={Bell}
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
        icon={Bell}
        fill
        title="Nothing is being watched yet."
        subtitle="Create a rule to start getting alerts."
        actionLabel="Create rule"
        actionIcon={<Plus className="size-3.5" />}
        actionTo="/alerts/rules/new"
        secondaryLabel="Add a channel"
        secondaryTo="/alerts/channels/new"
        className={className}
      />
    );
  }

  return (
    <EmptyPage
      icon={ShieldCheck}
      fill
      title="All clear. No alerts."
      subtitle="Rules are running. Alerts show up here."
      secondaryLabel="View rules"
      secondaryTo="/alerts/rules"
      className={className}
    />
  );
}
