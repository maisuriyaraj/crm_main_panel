"use client";

import { Suspense } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { NoAccess } from "@/components/auth/no-access";
import { AdAbTestsView } from "@/components/ads/ab-tests-view";

export default function AdAbTestingPage() {
  return (
    <Suspense fallback={null}>
      <AbTesting />
    </Suspense>
  );
}

// The Ad Manager's A/B testing tab: two or more versions of one thing run against each
// other inside a campaign, with a winner.
//
// The three questions are asked in the same order as every other tab, so nobody is told
// the wrong reason they cannot use something: their role first, then the organization's
// plan.
//
// Reading needs only `ads.view`; making, starting and applying a test need `ads.manage`,
// which the view checks itself so a viewer still sees the results.
function AbTesting() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);

  if (!can("ads.view")) return <NoAccess title="A/B testing" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  const platforms: { provider: AdProvider; name: string }[] = [
    ...(isFeatureOn(features, "ads_meta") ? [{ provider: "meta" as AdProvider, name: "Meta" }] : []),
    ...(isFeatureOn(features, "ads_google") ? [{ provider: "google" as AdProvider, name: "Google" }] : []),
  ];

  if (!isFeatureOn(features, "ads_enabled") || platforms.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there are no campaigns to test in. An owner or admin
        can contact OrbitOps to change the plan.
      </p>
    );
  }

  return <AdAbTestsView platforms={platforms} />;
}
