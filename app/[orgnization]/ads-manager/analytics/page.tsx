"use client";

import { Suspense } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import { NoAccess } from "@/components/auth/no-access";
import { AdAnalyticsView } from "@/components/ads/analytics-view";

// The Analytics tab: how the ad platforms compare, who the ads reached, and what
// the leads they brought in have been worth.
//
// The same three questions are answered in the same order as every other Ad
// Manager tab — may this member read ads at all, is the feature part of the
// plan, and only then the figures — so nobody is shown an empty page when the
// real reason is their role or their organization's plan.
export default function AdAnalyticsPage() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);

  if (!can("ads.view")) return <NoAccess title="Analytics" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  if (!isFeatureOn(features, "ads_enabled")) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there is nothing to show here. An owner or
        admin can contact OrbitOps to change the plan.
      </p>
    );
  }

  // The view reads the header's platform and date range from the URL, which is
  // what `useSearchParams` asks this boundary for.
  return (
    <Suspense fallback={null}>
      <AdAnalyticsView />
    </Suspense>
  );
}
