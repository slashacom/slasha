import { ChartActivityOutline18 } from '~/components/icons/nucleo/ChartActivityOutline18';
import { EmptyPage } from '~/components/global/empty-page';

type MetricsEmptyStateProps = {
  description: string;
};

export function MetricsEmptyState(props: MetricsEmptyStateProps) {
  const { description } = props;

  return (
    <EmptyPage
      icon={ChartActivityOutline18}
      fill
      title="Waiting for the first data points."
      subtitle={description}
    />
  );
}
