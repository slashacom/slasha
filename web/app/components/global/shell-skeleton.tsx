import { PageSkeleton } from '~/components/global/page-skeleton';
import { SIDEBAR_WIDTH } from '~/components/global/sidebar';
import { SlashaWordmark } from '~/components/icons/slasha-wordmark';
import { Skeleton } from '~/components/interface/skeleton';
import { VStack } from '~/components/interface/stacks';

export function ShellSkeleton() {
  return (
    <div className="flex h-screen bg-bg" aria-hidden>
      <aside
        style={{ width: SIDEBAR_WIDTH }}
        className="fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-sidebar"
      >
        <div className="flex h-12 items-center px-4">
          <SlashaWordmark className="h-[18px] w-auto text-text" />
        </div>
        <VStack space={4} className="px-4.5 pt-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20 opacity-80" />
          <Skeleton className="h-4 w-24 opacity-60" />
          <Skeleton className="h-4 w-16 opacity-40" />
        </VStack>
      </aside>

      <div
        style={{ marginLeft: SIDEBAR_WIDTH }}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <header className="flex h-12 shrink-0 items-center border-b border-border px-6">
          <Skeleton className="h-4 w-40" />
        </header>
        <PageSkeleton />
      </div>
    </div>
  );
}
