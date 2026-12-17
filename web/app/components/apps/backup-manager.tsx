import { DatabaseCloudOutline18 } from '~/components/icons/nucleo/DatabaseCloudOutline18';
import { FloppyDiskOutline18 } from '~/components/icons/nucleo/FloppyDiskOutline18';
import { HistoryOutline18 } from '~/components/icons/nucleo/HistoryOutline18';
import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { TriangleWarningOutline18 } from '~/components/icons/nucleo/TriangleWarningOutline18';
import { memo, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  getBackupOptions,
  getVolumesOptions,
  useRestoreBackup,
  useSaveBackup,
} from '~/queries/storage';
import { BackupStatusStrip } from '~/components/apps/backup-status-strip';
import { Button } from '~/components/interface/button';
import { ConfirmationDialog } from '~/components/interface/confirmation-dialog';
import { FieldLabel } from '~/components/interface/field-label';
import { Input } from '~/components/interface/input';
import { Switch } from '~/components/interface/switch';
import { HStack } from '~/components/interface/stacks';
import { SettingsCard } from '~/components/interface/settings-card';

const DEFAULT_DB_PATH = '/data/app.db';

type BackupManagerProps = {
  appSlug: string;
};

function BackupManagerComponent(props: BackupManagerProps) {
  const { appSlug } = props;
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(getBackupOptions(appSlug));
  const { data: volumesData } = useQuery(getVolumesOptions(appSlug));
  const saveBackup = useSaveBackup();
  const restoreBackup = useRestoreBackup();

  const [enabled, setEnabled] = useState(false);
  const [dbPath, setDbPath] = useState(DEFAULT_DB_PATH);
  const [bucket, setBucket] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [pathPrefix, setPathPrefix] = useState('');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secret, setSecret] = useState('');
  const [secretSet, setSecretSet] = useState(false);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);

  const backup = data?.backup ?? null;
  const savedEnabled = backup?.enabled ?? false;
  // Show the body (form/footer) when the toggle is on, or when an enabled backup
  // is being toggled off and still needs a save to persist.
  const hasBody = enabled || savedEnabled;

  useEffect(() => {
    if (!backup) {
      return;
    }
    setEnabled(backup.enabled);
    setDbPath(backup.db_path || DEFAULT_DB_PATH);
    setBucket(backup.bucket);
    setEndpoint(backup.endpoint);
    setPathPrefix(backup.path_prefix ?? '');
    setAccessKeyId(backup.access_key_id);
    setSecretSet(backup.secret_set);
  }, [backup]);

  const volumes = volumesData?.volumes ?? [];
  const onPersistentVolume = volumes.some((volume) => {
    const prefix = volume.path.endsWith('/') ? volume.path : `${volume.path}/`;
    return dbPath === volume.path || dbPath.startsWith(prefix);
  });

  const handleSave = async () => {
    try {
      await saveBackup.mutateAsync({
        appSlug,
        enabled,
        db_path: dbPath.trim() || DEFAULT_DB_PATH,
        bucket: bucket.trim(),
        endpoint: endpoint.trim(),
        path_prefix: pathPrefix.trim() || undefined,
        access_key_id: accessKeyId.trim(),
        secret_access_key: secret || undefined,
      });
      setSecret('');
      queryClient.invalidateQueries({ queryKey: ['apps', appSlug, 'backups'] });
      toast.success('Backup settings saved. Redeploy to apply.');
    } catch (e: any) {
      toast.error(e?.message || 'Failed to save backup settings');
    }
  };

  const handleRestore = async () => {
    try {
      await restoreBackup.mutateAsync(appSlug);
      queryClient.invalidateQueries({ queryKey: ['apps', appSlug, 'backups'] });
      toast.success(
        'Restore queued. Your database will be restored on the next deploy.'
      );
    } catch (e: any) {
      toast.error(e?.message || 'Failed to queue restore');
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-32 items-center justify-center text-text-tertiary">
        <LoaderOutline18 className="size-5 animate-spin" />
      </div>
    );
  }

  const body = hasBody ? (
    <>
      {enabled && savedEnabled ? <BackupStatusStrip appSlug={appSlug} /> : null}

      {enabled ? (
        <div className="space-y-5 p-6">
          <div>
            <FieldLabel label="Database path" />
            <Input
              value={dbPath}
              onChange={(e) => setDbPath(e.target.value)}
              placeholder={DEFAULT_DB_PATH}
              className="font-mono text-[13px]"
            />
            {onPersistentVolume ? (
              <p className="mt-1.5 text-[11px] leading-5 text-text-tertiary">
                On a persistent volume.
              </p>
            ) : (
              <HStack
                space={2}
                alignItems="start"
                className="mt-1.5 rounded-md border border-amber-500/20 bg-amber-500/5 px-2.5 py-2"
              >
                <TriangleWarningOutline18 className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                <p className="text-[11px] leading-5 text-amber-500/90">
                  Not on a volume, so it's restored on every restart. Use{' '}
                  <span className="font-mono">/data</span>.
                </p>
              </HStack>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <FieldLabel label="Bucket" />
              <Input
                value={bucket}
                onChange={(e) => setBucket(e.target.value)}
                placeholder="my-app-db"
                className="text-[13px]"
              />
            </div>
            <div>
              <FieldLabel label="Path prefix (optional)" />
              <Input
                value={pathPrefix}
                onChange={(e) => setPathPrefix(e.target.value)}
                placeholder="production"
                className="text-[13px]"
              />
            </div>
          </div>

          <div>
            <FieldLabel label="Endpoint" />
            <Input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://<account>.r2.cloudflarestorage.com"
              className="font-mono text-[13px]"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <FieldLabel label="Access key ID" />
              <Input
                value={accessKeyId}
                onChange={(e) => setAccessKeyId(e.target.value)}
                placeholder="access key id"
                className="font-mono text-[13px]"
              />
            </div>
            <div>
              <FieldLabel label="Secret access key" />
              <Input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={secretSet ? '•••••••• (unchanged)' : 'secret key'}
                className="font-mono text-[13px]"
              />
            </div>
          </div>

          <p className="text-[11px] leading-5 text-text-tertiary">
            Requires a single web instance.
          </p>
        </div>
      ) : savedEnabled ? (
        <div className="px-6 py-4 text-[13px] text-text-tertiary">
          Backups turn off on save. The S3 copy is kept.
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-4 border-t border-border bg-surface/30 px-6 py-4">
        {backup?.enabled && secretSet ? (
          <button
            type="button"
            onClick={() => setShowRestoreConfirm(true)}
            disabled={restoreBackup.isPending}
            className="inline-flex items-center gap-1.5 text-[12px] text-text-tertiary transition-colors hover:text-text disabled:opacity-50"
          >
            <HistoryOutline18 className="size-3.5" />
            {backup.restore_pending ? 'Restore queued' : 'Restore latest'}
          </button>
        ) : (
          <span />
        )}
        <Button
          label="Save Changes"
          icon={<FloppyDiskOutline18 className="size-3.5" />}
          size="sm"
          onClick={handleSave}
          isLoading={saveBackup.isPending}
        />
      </div>
    </>
  ) : null;

  return (
    <>
      <SettingsCard
        icon={DatabaseCloudOutline18}
        title="Litestream backups"
        description="Stream SQLite to S3 for point-in-time restore."
        actions={<Switch checked={enabled} onCheckedChange={setEnabled} />}
        body={body}
      />
      <ConfirmationDialog
        open={showRestoreConfirm}
        onOpenChange={setShowRestoreConfirm}
        title="Restore database from backup"
        description="The next deploy replaces the live database with the latest backup. This can't be undone."
        confirmLabel="Queue restore"
        isDestructive={false}
        onConfirm={handleRestore}
      />
    </>
  );
}

// Memoized so the app layout's deployments poll (which re-renders the settings
// subtree every 10s) doesn't re-render this card. The only live part is the
// status strip, which owns its own polling and re-renders independently.
export const BackupManager = memo(BackupManagerComponent);
