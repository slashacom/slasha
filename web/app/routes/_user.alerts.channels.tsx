import { PaperPlaneOutline18 } from '~/components/icons/nucleo/PaperPlaneOutline18';
import { PencilOutline18 } from '~/components/icons/nucleo/PencilOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { TrashOutline18 } from '~/components/icons/nucleo/TrashOutline18';
import { WebhookOutline18 } from '~/components/icons/nucleo/WebhookOutline18';
import { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertStatusBadge } from '~/components/alerts/alert-status-badge';
import { Button } from '~/components/interface/button';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { EmptyPage } from '~/components/global/empty-page';
import { Table, TableRow } from '~/components/interface/table';
import type { AlertChannel } from '~/models/alerts';
import {
  getAlertChannelsOptions,
  useDeleteAlertChannel,
  useTestAlertChannel,
} from '~/queries/alerts';
import { channelSummary } from '~/components/alerts/alert-definitions';
import { formatDateTime } from '~/utils/date';
import { queryClient } from '~/utils/query-client';
import { Page } from '~/components/global/page';
import { TabActions } from '~/components/interface/tab-actions';
import { TableRowActions } from '~/components/interface/table-row-actions';

export async function clientLoader() {
  await queryClient.query({
    ...getAlertChannelsOptions(),
    staleTime: 'static',
  });
  return null;
}

export default function AlertsChannelsPage() {
  const { data } = useSuspenseQuery(getAlertChannelsOptions());
  const deleteChannel = useDeleteAlertChannel();
  const testChannel = useTestAlertChannel();
  const [channelToDelete, setChannelToDelete] = useState<AlertChannel | null>(
    null
  );

  return (
    <Page>
      <TabActions>
        <Button
          to="/alerts/channels/new"
          label="New channel"
          size="sm"
          icon={<PlusOutline18 className="size-3.5" />}
        />
      </TabActions>

      <p className="max-w-prose text-pretty text-sm text-text-secondary">
        Reusable destinations that alert rules deliver to.
      </p>

      <div className="mt-6 flex flex-1 flex-col">
        {data.channels.length === 0 ? (
          <EmptyPage
            icon={WebhookOutline18}
            fill
            title="No delivery channels yet."
            subtitle="Where alerts are sent: Slack, webhook or email."
            actionLabel="Create channel"
            actionIcon={<PlusOutline18 className="size-3.5" />}
            actionTo="/alerts/channels/new"
          />
        ) : (
          <div className="-mx-8 overflow-x-auto">
            <Table
              columns={[
                'Name',
                'Kind',
                'Status',
                'Updated',
                { label: '', align: 'right' },
              ]}
            >
              {data.channels.map((channel) => (
                <TableRow
                  key={channel.id}
                  to={`/alerts/channels/${channel.id}/edit`}
                >
                  <td className="py-3 pr-4">
                    <div className="font-medium text-text">{channel.name}</div>
                    <div className="mt-1 text-xs text-text-tertiary">
                      {channelSummary(channel)}
                    </div>
                  </td>
                  <td className="py-3 pr-4 capitalize text-text-secondary">
                    {channel.config.kind}
                  </td>
                  <td className="py-3 pr-4">
                    <AlertStatusBadge state={channel.enabled ? 'ok' : 'muted'}>
                      {channel.enabled ? 'Enabled' : 'Disabled'}
                    </AlertStatusBadge>
                  </td>
                  <td className="py-3 pr-4 text-text-secondary">
                    {formatDateTime(channel.updated_at)}
                  </td>
                  <td className="py-3 text-right">
                    <TableRowActions
                      actions={[
                        {
                          label: 'Test channel',
                          icon: PaperPlaneOutline18,
                          isDisabled: testChannel.isPending,
                          onClick: () => {
                            toast.promise(testChannel.mutateAsync(channel.id), {
                              loading: 'Sending test message...',
                              success: 'Test message sent.',
                              error: (error) =>
                                error.message || 'Failed to send test message.',
                            });
                          },
                        },
                        {
                          label: 'Edit channel',
                          icon: PencilOutline18,
                          to: `/alerts/channels/${channel.id}/edit`,
                        },
                        {
                          label: 'Delete channel',
                          icon: TrashOutline18,
                          isDestructive: true,
                          onClick: () => setChannelToDelete(channel),
                        },
                      ]}
                    />
                  </td>
                </TableRow>
              ))}
            </Table>
          </div>
        )}
      </div>

      <ConfirmationDialog
        open={channelToDelete !== null}
        onOpenChange={(open) => !open && setChannelToDelete(null)}
        title="Delete channel"
        description={
          channelToDelete
            ? `Delete ${channelToDelete.name}? Existing rules will stop using it.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!channelToDelete) {
            return;
          }

          try {
            const promise = deleteChannel.mutateAsync(channelToDelete.id);
            toast.promise(promise, {
              loading: 'Deleting channel...',
              success: 'Channel deleted.',
              error: (error) => error.message || 'Failed to delete channel.',
            });
            await promise;
            setChannelToDelete(null);
          } catch {
            return;
          }
        }}
      />
    </Page>
  );
}
