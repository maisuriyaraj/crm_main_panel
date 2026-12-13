import {
  BarChart3,
  Building,
  CalendarClock,
  ChartColumn,
  CreditCard,
  FileSignature,
  FileText,
  LayoutDashboard,
  Megaphone,
  Package,
  Receipt,
  ReceiptText,
  UserPlus,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import { pageRoutes } from "@/lib/constants";

// Every item names the `.view` key that hides it, and the catalog module that
// explains why it is unavailable. UX only; the API is the real gate, and each
// page shows a "no access" state for a typed-in URL.
//
// Only modules with a page today are listed. An item added here before its page
// exists would be a link to Next's not-found page, which reads as a broken app
// rather than a feature that hasn't shipped.
export type NavLink = {
  label: string;
  icon: LucideIcon;
  href: string;
  permission: string;
  module: string;
};

export type NavGroupConfig = {
  label: string;
  items: NavLink[];
};

// The top bar's Settings menu. There is no `/settings` index page, so the gear
// opens the settings pages the member may actually see rather than linking to a
// route that does not exist. `permission: null` means every member may see it.
export type SettingsLink = {
  label: string;
  href: string;
  permission: string | null;
};

export const settingsLinks: SettingsLink[] = [
  { label: "Team", href: pageRoutes.settingsTeam, permission: "team.view" },
  { label: "Billing", href: pageRoutes.settingsBilling, permission: "billing.view" },
  // The invoices this organization sends its own clients. Above the settings
  // behind them, because this is the screen people actually work in.
  { label: "Invoices", href: pageRoutes.invoices, permission: "invoices.view" },
  // What has been credited back against those invoices. Reading one rides on
  // `invoices.view`, so it appears for anyone who can read the invoices themselves.
  { label: "Credit notes", href: pageRoutes.creditNotes, permission: "invoices.view" },
  // What all of it adds up to: revenue, who owes what and how old it is, and the tax
  // figures a return is filled in from. Rides on `invoices.view` like the credit notes:
  // a report is a different view of the invoices somebody may already read, not a new
  // thing to be allowed.
  { label: "Reports", href: pageRoutes.billingReports, permission: "invoices.view" },
  // What has been offered but not yet billed. Reading one rides on `invoices.view` too:
  // somebody who may see what a client was billed should see what it was offered.
  { label: "Quotes", href: pageRoutes.quotes, permission: "invoices.view" },
  // Standing arrangements that raise invoices on their own. Reading rides on
  // `invoices.view` and setting one up on `invoices.create`, with no key of its own:
  // arranging for a client to be billed every month IS invoice creation.
  { label: "Recurring invoices", href: pageRoutes.invoiceSchedules, permission: "invoices.view" },
  // `/auth/me` drops the invoices keys while billing_enabled is off, so this one
  // permission gates the flag and the role together.
  { label: "Invoice settings", href: pageRoutes.settingsBillingSettings, permission: "invoices.view" },
  // The clients the organization invoices. Its own key, held by the same roles
  // as the invoice settings and dropped with them while billing is off.
  { label: "Clients", href: pageRoutes.billingClients, permission: "clients.view" },
  // The price list an invoice line will be filled in from. Same billing flag and
  // the same roles, so it comes and goes with the invoice settings.
  { label: "Products & services", href: pageRoutes.billingProducts, permission: "products.view" },
  { label: "Plan & usage", href: pageRoutes.settingsUsage, permission: null },
  { label: "Security", href: pageRoutes.settingsSecurity, permission: null },
  { label: "Notifications", href: pageRoutes.settingsNotifications, permission: null },
  { label: "Company", href: pageRoutes.settingsCompany, permission: "organization.settings.manage" },
];

export const navGroups: NavGroupConfig[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: pageRoutes.dashboard, permission: "dashboard.view", module: "dashboard" },
      { label: "Leads", icon: UserPlus, href: pageRoutes.leads, permission: "leads.view", module: "leads" },
      { label: "Contacts", icon: Users, href: pageRoutes.contacts, permission: "contacts.view", module: "contacts" },
    ],
  },
  {
    // The two Ads pages with data behind them. The Ad Manager's other tabs
    // (Ad Sets, Creatives, Audiences, A/B testing, Analytics) are reached from
    // the tab strip inside the Ad Manager, not from here: their pages exist but
    // only say the feature is still to come, and a sidebar full of those would
    // promise more than the product does.
    label: "Advertising",
    items: [
      { label: "Ads Manager", icon: Megaphone, href: pageRoutes.adsManager, permission: "ads.view", module: "ads" },
      { label: "Ad campaigns", icon: BarChart3, href: pageRoutes.adsManagerCampaigns, permission: "ads.view", module: "ads" },
    ],
  },
  {
    label: "Organization",
    items: [
      { label: "Team", icon: UsersRound, href: pageRoutes.settingsTeam, permission: "team.view", module: "team" },
      { label: "Billing", icon: CreditCard, href: pageRoutes.settingsBilling, permission: "billing.view", module: "billing" },
      // The invoices the organization sends its own clients, and the settings
      // behind them. The list comes first: it is where the work happens, and the
      // settings are set up once.
      { label: "Invoices", icon: FileText, href: pageRoutes.invoices, permission: "invoices.view", module: "invoices" },
      // Credits against those invoices. Same key as the invoices, because a credit
      // note is part of the story of the invoice it corrects.
      { label: "Credit notes", icon: Receipt, href: pageRoutes.creditNotes, permission: "invoices.view", module: "invoices" },
      // What the invoices add up to. Same key as the invoices, because a report is a
      // reading of them rather than a separate thing to be granted.
      { label: "Reports", icon: ChartColumn, href: pageRoutes.billingReports, permission: "invoices.view", module: "invoices" },
      // Quotes sit beside the invoices rather than before them: a quote is its own
      // document, and most never become invoices at all.
      { label: "Quotes", icon: FileSignature, href: pageRoutes.quotes, permission: "invoices.view", module: "invoices" },
      // Arrangements that bill on a rhythm, with nobody present. Beside the invoices
      // they raise, because that is what somebody checking one has come to see.
      { label: "Recurring invoices", icon: CalendarClock, href: pageRoutes.invoiceSchedules, permission: "invoices.view", module: "invoices" },
      { label: "Invoice settings", icon: ReceiptText, href: pageRoutes.settingsBillingSettings, permission: "invoices.view", module: "invoices" },
      // Whom the organization invoices. The clients.* keys live in the invoices
      // catalog module, so that is what explains it being unavailable.
      { label: "Clients", icon: Building, href: pageRoutes.billingClients, permission: "clients.view", module: "invoices" },
      // What the organization sells. The products.* keys live in the invoices
      // catalog module, so that is what explains it being unavailable.
      { label: "Products & services", icon: Package, href: pageRoutes.billingProducts, permission: "products.view", module: "invoices" },
    ],
  },
];

// The Create (+) menu. Each entry needs its module's `.create` key *and* a page
// that can actually open a create form, so the menu never offers something that
// leads nowhere. `param` is appended as `?<param>=1`; the module page reads it
// once and opens its own create dialog. Left out, the link goes to a page that is
// itself the create form — an invoice is too big for a dialog.
export type CreateAction = {
  label: string;
  icon: LucideIcon;
  href: string;
  permission: string;
  module: string;
  param?: string;
};

export const createActions: CreateAction[] = [
  { label: "New lead", icon: UserPlus, href: pageRoutes.leads, permission: "leads.create", module: "leads", param: "new" },
  { label: "New contact", icon: Users, href: pageRoutes.contacts, permission: "contacts.create", module: "contacts", param: "new" },
  { label: "New invoice", icon: FileText, href: pageRoutes.invoiceNew, permission: "invoices.create", module: "invoices" },
  // Drafting a quote has its own key: it commits the organization to nothing, so roles
  // that may not raise an invoice can still make an offer.
  { label: "New quote", icon: FileSignature, href: pageRoutes.quoteNew, permission: "quotes.create", module: "invoices" },
  // Unlike a quote this needs `invoices.create`: it is a standing instruction to raise
  // real invoices, so it is the same decision as billing the client directly.
  { label: "New recurring invoice", icon: CalendarClock, href: pageRoutes.invoiceScheduleNew, permission: "invoices.create", module: "invoices" },
  { label: "New client", icon: Building, href: pageRoutes.billingClients, permission: "clients.manage", module: "invoices", param: "new" },
  { label: "New product or service", icon: Package, href: pageRoutes.billingProducts, permission: "products.manage", module: "invoices", param: "new" },
];

// The two entries the SRS's "+ New" list names that cannot be offered as a create.
//
// A payment is never raised on its own: it is always money against a particular
// invoice, so it is recorded from that invoice's page. A menu item that could only
// take you to a list and ask you to pick one first is a longer road to the same place,
// so it is said rather than linked.
//
// Credit notes do not exist anywhere in the product yet — no screen, no API, no table.
// They are shown greyed so the menu matches what was promised and nobody goes looking
// for a screen that was never built.
export const unavailableCreateActions: Array<{ label: string; note: string }> = [
  { label: "New payment", note: "Record a payment from the invoice it is against." },
  { label: "New credit note", note: "Not available yet." },
];

export type ModuleOff = { module: string; reason: string } | null;

// Create is a write, so unlike the nav it is never offered on the strength of an
// ended subscription: the API would refuse it. Permission alone decides.
export function visibleCreateActions(
  actions: CreateAction[],
  can: (permission: string) => boolean,
): CreateAction[] {
  return actions.filter((action) => can(action.permission));
}

// True when the member should see the item at all.
//
// `/auth/me` already removes a module's permissions when the plan, a feature flag
// or the subscription closed it, so the permission alone decides most items. The
// one exception is a subscription that has ended: the member keeps the entry and
// the page explains how to get the module back, because hiding the app wholesale
// would leave nothing to act on. A module switched off by plan or flag is not
// shown at all — not shown disabled — since no amount of clicking opens it.
export function isNavItemVisible(
  item: Pick<NavLink, "permission" | "module">,
  can: (permission: string) => boolean,
  moduleOff: (module: string) => ModuleOff,
): boolean {
  if (can(item.permission)) return true;
  return moduleOff(item.module)?.reason === "subscription_inactive";
}

// Drops items the member can't open, then any group left empty.
export function visibleNavGroups(
  groups: NavGroupConfig[],
  can: (permission: string) => boolean,
  moduleOff: (module: string) => ModuleOff,
): NavGroupConfig[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => isNavItemVisible(item, can, moduleOff)) }))
    .filter((group) => group.items.length > 0);
}
