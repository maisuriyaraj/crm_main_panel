"use client";

import { Suspense } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdCreativePlatform } from "@/lib/ads/creatives";
import { NoAccess } from "@/components/auth/no-access";
import { AdCreativesLibrary } from "@/components/ads/creatives-library";

export default function AdCreativesPage() {
  return (
    <Suspense fallback={null}>
      <AdCreatives />
    </Suspense>
  );
}

// The Ad Manager's Creatives tab (SRS 6.7): the library of pictures, videos and
// carousels, with the ad copy that goes with each one.
//
// The three questions are answered in the same order as the other tabs, so a
// member is never told the wrong reason they cannot use something: their role
// first, then whether the plan includes ads at all.
//
// Unlike the rest of Ad Manager, nothing here needs a connected Meta or Google
// account: a creative is the organization's own file. Which platforms the plan
// includes still matters, because that is what a file can be checked against.
function AdCreatives() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);

  if (!can("ads.view")) return <NoAccess title="Creatives" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  if (!isFeatureOn(features, "ads_enabled")) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there is no creative library to show. An owner or admin can
        contact OrbitOps to change the plan.
      </p>
    );
  }

  const availablePlatforms: AdCreativePlatform[] = [
    ...(isFeatureOn(features, "ads_meta") ? (["meta"] as const) : []),
    ...(isFeatureOn(features, "ads_google") ? (["google"] as const) : []),
    ...(isFeatureOn(features, "ads_whatsapp") ? (["whatsapp"] as const) : []),
  ];

  if (availablePlatforms.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No ad platform is part of your plan, so a creative can&apos;t be checked against any platform&apos;s
        requirements. An owner or admin can contact OrbitOps to change the plan.
      </p>
    );
  }

  return <AdCreativesLibrary availablePlatforms={availablePlatforms} />;
}
