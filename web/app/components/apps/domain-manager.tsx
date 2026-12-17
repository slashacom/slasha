import { ExternalLinkOutline18 } from '~/components/icons/nucleo/ExternalLinkOutline18';
import { GlobeOutline18 } from '~/components/icons/nucleo/GlobeOutline18';
import { LoaderOutline18 } from '~/components/icons/nucleo/LoaderOutline18';
import { PlusOutline18 } from '~/components/icons/nucleo/PlusOutline18';
import { RefreshClockwiseOutline18 } from '~/components/icons/nucleo/RefreshClockwiseOutline18';
import { TrashOutline18 } from '~/components/icons/nucleo/TrashOutline18';
import { TabActions } from '~/components/interface/tab-actions';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  getAppDomainsHealthOptions,
  getAppDomainsOptions,
  useAddAppDomain,
  useDeleteAppDomain,
} from '~/queries/apps';
import type { DomainHealth } from '~/models/domain-health';
import { Button } from '~/components/interface/button';
import { DomainHealthBadge } from '~/components/apps/domain-health-badge';
import { DomainHealthDetail } from '~/components/apps/domain-health-detail';
import { EmptyPage } from '~/components/global/empty-page';
import { Input } from '~/components/interface/input';
import { HStack, VStack } from '~/components/interface/stacks';
import { cn } from '~/utils/classname';
import { SettingsCard } from '~/components/interface/settings-card';

type DomainManagerProps = {
  appSlug: string;
};

export function DomainManager(props: DomainManagerProps) {
  const { appSlug } = props;
  const queryClient = useQueryClient();
  const { data: domainsData, isLoading: domainsLoading } = useQuery(
    getAppDomainsOptions(appSlug)
  );
  const {
    data: healthData,
    isLoading: healthLoading,
    isFetching: healthFetching,
    refetch: refetchHealth,
  } = useQuery(getAppDomainsHealthOptions(appSlug));
  const addDomain = useAddAppDomain();
  const deleteDomain = useDeleteAppDomain();

  const [newDomain, setNewDomain] = useState('');

  const handleAdd = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) {
      return;
    }

    try {
      await addDomain.mutateAsync({ appSlug, domain: newDomain.trim() });
      setNewDomain('');
      toast.success('Domain added successfully');
      queryClient.invalidateQueries({ queryKey: ['apps', appSlug, 'domains'] });
    } catch (e: any) {
      toast.error(e?.message || 'Failed to add domain');
    }
  };

  const handleDelete = async (domainId: string) => {
    try {
      await deleteDomain.mutateAsync({ appSlug, domainId });
      toast.success('Domain removed successfully');
      queryClient.invalidateQueries({ queryKey: ['apps', appSlug, 'domains'] });
    } catch (e: any) {
      toast.error(e?.message || 'Failed to remove domain');
    }
  };

  if (domainsLoading) {
    return (
      <div className="flex h-32 items-center justify-center text-text-tertiary">
        <LoaderOutline18 className="size-5 animate-spin" />
        <span className="ml-2">Loading domains...</span>
      </div>
    );
  }

  const domains = domainsData?.domains ?? [];
  const healthByDomain = new Map<string, DomainHealth>(
    (healthData?.health ?? []).map((entry) => [entry.domain, entry])
  );
  const serverIps = deriveServerIps(healthData?.health ?? []);

  const body = (
    <div className="p-6">
      <form onSubmit={handleAdd} className="mb-6">
        <HStack space={2}>
          <div className="relative flex-1">
            <GlobeOutline18 className="absolute left-3 top-1/2 z-10 size-3.5 -translate-y-1/2 text-text-tertiary" />
            <Input
              placeholder="example.com"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              className="pl-9 text-[13px]"
            />
          </div>
          <Button
            type="submit"
            label="Add domain"
            icon={<PlusOutline18 className="size-3.5" />}
            isLoading={addDomain.isPending}
          />
        </HStack>
        <p className="mt-2 text-[11px] text-text-tertiary">
          {serverIps.length ? (
            <>
              Point an A record to{' '}
              <span className="font-mono text-text-secondary">
                {serverIps.join(', ')}
              </span>
              .
            </>
          ) : (
            <>Point an A record to this server’s IP.</>
          )}
        </p>
      </form>

      {domains.length === 0 ? (
        <EmptyPage
          icon={GlobeOutline18}
          size="sm"
          title="No custom domains yet."
          subtitle="Add one above. HTTPS is automatic."
        />
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-surface/20">
          {domains.map((domain) => {
            const health = healthByDomain.get(domain.domain);

            return (
              <div key={domain.id} className="px-4 py-3.5">
                <HStack justifyContent="between" alignItems="start">
                  <VStack space={0} className="min-w-0">
                    <HStack space={3}>
                      <GlobeOutline18 className="size-3.5 shrink-0 text-text-tertiary" />
                      <span className="truncate text-[13px] font-medium text-text">
                        {domain.domain}
                      </span>
                      <a
                        href={`https://${domain.domain}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-text-tertiary transition-colors hover:text-text"
                      >
                        Open
                        <ExternalLinkOutline18 className="size-3" />
                      </a>
                    </HStack>
                  </VStack>
                  <HStack space={2} className="shrink-0">
                    <DomainHealthBadge
                      status={
                        healthLoading && !health
                          ? 'checking'
                          : (health?.status ?? 'unknown')
                      }
                    />
                    <Button
                      variant="ghost"
                      color="error"
                      icon={<TrashOutline18 className="size-3.5" />}
                      onClick={() => handleDelete(domain.id)}
                      isLoading={
                        deleteDomain.isPending &&
                        deleteDomain.variables?.domainId === domain.id
                      }
                      className="size-8"
                    />
                  </HStack>
                </HStack>
                {health && <DomainHealthDetail health={health} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <>
      <SettingsCard body={body} />
      <TabActions>
        {domains.length > 0 ? (
          <Button
            label="Recheck"
            color="neutral"
            size="sm"
            onClick={() => refetchHealth()}
            isDisabled={healthFetching}
            icon={
              <RefreshClockwiseOutline18
                className={cn('size-3.5', healthFetching && 'animate-spin')}
              />
            }
          />
        ) : null}
      </TabActions>
    </>
  );
}

function deriveServerIps(health: DomainHealth[]): string[] {
  for (const entry of health) {
    if (entry.dns.expected_ips.length) {
      return entry.dns.expected_ips;
    }
  }

  return [];
}
