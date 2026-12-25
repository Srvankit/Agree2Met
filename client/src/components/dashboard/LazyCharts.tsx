import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActivityTrendChartProps } from './ActivityTrendChart';
import type { StatusDistributionChartProps } from './StatusDistributionChart';
import type { CategoryVolumeChartProps } from './CategoryVolumeChart';

const ActivityTrendChartImpl = lazy(() =>
  import('./ActivityTrendChart').then((m) => ({ default: m.ActivityTrendChart })),
);
const StatusDistributionChartImpl = lazy(() =>
  import('./StatusDistributionChart').then((m) => ({ default: m.StatusDistributionChart })),
);
const CategoryVolumeChartImpl = lazy(() =>
  import('./CategoryVolumeChart').then((m) => ({ default: m.CategoryVolumeChart })),
);

function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div
      className="flex w-full items-center justify-center rounded-lg bg-subtle/20"
      style={{ minHeight: height }}
      aria-busy="true"
      aria-label="Loading chart"
    >
      <Skeleton className="h-[calc(100%-16px)] w-full rounded-lg" style={{ minHeight: Math.max(120, height - 16) }} />
    </div>
  );
}

export function LazyActivityTrendChart(props: ActivityTrendChartProps) {
  return (
    <Suspense fallback={<ChartSkeleton height={props.height ?? 240} />}>
      <ActivityTrendChartImpl {...props} />
    </Suspense>
  );
}

export function LazyStatusDistributionChart(props: StatusDistributionChartProps) {
  return (
    <Suspense fallback={<ChartSkeleton height={240} />}>
      <StatusDistributionChartImpl {...props} />
    </Suspense>
  );
}

export function LazyCategoryVolumeChart(props: CategoryVolumeChartProps) {
  return (
    <Suspense fallback={<ChartSkeleton height={220} />}>
      <CategoryVolumeChartImpl {...props} />
    </Suspense>
  );
}
