"use client";

import { Suspense } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdCreativePlatform } from "@/lib/ads/creatives";
import { NoAccess } from "@/components/auth/no-access";
import { AdCampaignWizard } from "@/components/ads/campaign-wizard";

export default function AdCampaignNewPage() {
  return (
    <Suspense fallback={null}>
      <AdCampaignNew />
    </Suspense>
  );
}

// The Create Campaign wizard's own page rather than a dialog: each step is
// saved on its own, so the half-filled form has to survive a reload and be
// returned to by link. The draft being worked on is named in the URL.
//
// Reading needs only `ads.view`, which is what the API's draft read asks for;
// every button that changes something checks `ads.manage` as well.
function AdCampaignNew() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);

  if (!can("ads.view")) return <NoAccess title="Create campaign" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  const adsOn = isFeatureOn(features, "ads_enabled");
  // Which platforms a new creative may be aimed at, uploaded from inside the
  // wizard. WhatsApp is included because Click-to-WhatsApp ads are Meta ads.
  const platforms: AdCreativePlatform[] = [
    ...(isFeatureOn(features, "ads_meta") ? (["meta"] as const) : []),
    ...(isFeatureOn(features, "ads_google") ? (["google"] as const) : []),
    ...(isFeatureOn(features, "ads_whatsapp") ? (["whatsapp"] as const) : []),
  ];

  if (!adsOn || platforms.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so a campaign can&apos;t be created here. An
        owner or admin can contact OrbitOps to change the plan.
      </p>
    );
  }

  return <AdCampaignWizard availablePlatforms={platforms} />;
}
