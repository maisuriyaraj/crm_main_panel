"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { buildOrgRoute, pageRoutes } from "@/lib/constants";
import { useAppSelector } from "@/lib/store/hooks";
import { isFeatureOn } from "@/lib/store/slices/featuresSlice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { NoAccess } from "@/components/auth/no-access";
import { AdLeadFormsPanel } from "@/components/ads/lead-forms-panel";

export default function AdLeadFormsPage() {
  return (
    <Suspense fallback={null}>
      <AdLeadForms />
    </Suspense>
  );
}

// The Ad Manager's Lead forms tab: the forms on each connected Meta and Google account,
// which of them are feeding the CRM, and how each form's questions fill in a lead.
//
// The questions are answered in the same order as every other tab, so nobody is told the
// wrong reason: their role first, then whether the plan includes ads, then what the
// platform itself says. Reading a form needs the same pair the connection routes do —
// `ads.view` to see the area and the settings permission to see a connection at all —
// because a form belongs to a connected account, so a member with only `ads.view` is
// pointed at the campaigns instead of being shown an empty screen.
function AdLeadForms() {
  const { can, canAll } = useAuth();
  const params = useParams<{ orgnization: string }>();
  const features = useAppSelector((state) => state.features);

  const adsOn = isFeatureOn(features, "ads_enabled");
  const anyPlatform = isFeatureOn(features, "ads_meta") || isFeatureOn(features, "ads_google");
  const canSeeConnections = canAll(["ads.view", "organization.settings.manage"]);
  const campaignsHref = buildOrgRoute(params?.orgnization ?? "", pageRoutes.adsManagerCampaigns);

  if (!can("ads.view")) return <NoAccess title="Lead forms" area="Ads Manager" module="ads" />;

  if (!features.isLoaded) return null;

  if (!adsOn || !anyPlatform) {
    return (
      <p className="text-sm text-muted-foreground">
        Ad platforms aren&apos;t part of your plan, so there are no lead forms to collect from. An
        owner or admin can contact OrbitOps to change the plan.
      </p>
    );
  }

  if (!canSeeConnections) {
    return (
      <Alert role="status">
        <AlertDescription>
          Lead forms are set up by owners and admins, because choosing which forms feed the CRM
          decides where every lead from them goes. You can still see your campaigns and their
          results.{" "}
          <Link className="underline" href={campaignsHref}>
            Go to campaigns
          </Link>
        </AlertDescription>
      </Alert>
    );
  }

  return <AdLeadFormsPanel />;
}
