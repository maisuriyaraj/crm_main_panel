"use client";

import { Suspense, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import type { AdProvider } from "@/lib/store/slices/adIntegrationsSlice";
import { NoAccess } from "@/components/auth/no-access";
import { AdAudiencesView } from "@/components/ads/audiences-view";

export default function AdAudiencesPage() {
  return (
    <Suspense fallback={null}>
      <AdAudiences />
    </Suspense>
  );
}

// The Ad Manager's Audiences tab: the groups of people an ad set can be aimed
// at, and the pixels that feed the retargeting ones.
//
// The questions are asked in the same order as the other tabs, so nobody is
// told the wrong reason they can't use something: their role first, then the
// organization's plan. Reading needs `ads.view`; everything that changes
// something needs `ads.manage`, which the view checks itself so a viewer still
// sees the list.
function AdAudiences() {
  const { can } = useAuth();
  const features = useAppSelector((state) => state.features);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // The two sections live in the URL so the "add a pixel first" link from a
  // retargeting audience — and the shell's own Pixel & tracking button — can
  // land straight on the tracking list.
  const section = params.get("section") === "tracking" ? "tracking" : "audiences";
  const setSection = useCallback(
    (next: "audiences" | "tracking") => {
      const query = new URLSearchParams(params.toString());
      if (next === "tracking") query.set("section", "tracking");
      else query.delete("section");
      const search = query.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  if (!can("ads.view")) return <NoAccess title="Audiences" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  const platforms: { provider: AdProvider; name: string }[] = [
    ...(isFeatureOn(features, "ads_meta") ? [{ provider: "meta" as AdProvider, name: "Meta" }] : []),
    ...(isFeatureOn(features, "ads_google") ? [{ provider: "google" as AdProvider, name: "Google" }] : []),
  ];

  if (!isFeatureOn(features, "ads_enabled") || platforms.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there are no audiences to build. An owner or admin
        can contact OrbitOps to change the plan.
      </p>
    );
  }

  return <AdAudiencesView platforms={platforms} section={section} onSectionChange={setSection} />;
}
