"use client";

import { Suspense } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { NoAccess } from "@/components/auth/no-access";
import { AdSetsView } from "@/components/ads/ad-sets-view";

export default function AdSetsPage() {
  return (
    <Suspense fallback={null}>
      <AdSets />
    </Suspense>
  );
}

// The Ad Manager's Ad Sets tab: inside a campaign, who the ads are shown to,
// what may be spent and when it runs.
//
// The three questions are asked in the same order as the other tabs, so nobody
// is told the wrong reason they can't use something: their role first, then the
// organization's plan.
//
// Reading needs only `ads.view`; making, changing and publishing an ad set need
// `ads.manage`, which the view checks itself so a viewer still sees the list.
function AdSets() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);

  if (!can("ads.view")) return <NoAccess title="Ad sets" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  const platforms: { provider: AdProvider; name: string }[] = [
    ...(isFeatureOn(features, "ads_meta") ? [{ provider: "meta" as AdProvider, name: "Meta" }] : []),
    ...(isFeatureOn(features, "ads_google") ? [{ provider: "google" as AdProvider, name: "Google" }] : []),
  ];

  if (!isFeatureOn(features, "ads_enabled") || platforms.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there are no campaigns to build ad sets in. An owner
        or admin can contact OrbitOps to change the plan.
      </p>
    );
  }

  return <AdSetsView platforms={platforms} />;
}
