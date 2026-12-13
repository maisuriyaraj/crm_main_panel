import { combineReducers, configureStore, type UnknownAction } from "@reduxjs/toolkit";
import publicAPisReducer from "./slices/publicAPisSlice";
import accountSecurityReducer from "./slices/accountSecuritySlice";
import authReducer, { sessionEnded } from "./slices/authSlice";
import orgUsersReducer from "./slices/orgUsersSlice";
import leadsReducer from "./slices/leadsSlice";
import contactsReducer from "./slices/contactsSlice";
import listViewsReducer from "./slices/listViewsSlice";
import teamInvitationsReducer from "./slices/teamInvitationsSlice";
import teamRolesReducer from "./slices/teamRolesSlice";
import teamAuditReducer from "./slices/teamAuditSlice";
import teamsReducer from "./slices/teamsSlice";
import permissionCatalogReducer from "./slices/permissionCatalogSlice";
import leadAttachmentsReducer from "./slices/leadAttachmentsSlice";
import leadFollowupsReducer from "./slices/leadFollowupsSlice";
import leadAnalyticsReducer from "./slices/leadAnalyticsSlice";
import leadImportReducer from "./slices/leadImportSlice";
import featuresReducer from "./slices/featuresSlice";
import onboardingReducer from "./slices/onboardingSlice";
import adIntegrationsReducer from "./slices/adIntegrationsSlice";
import adLeadFormsReducer from "./slices/adLeadFormsSlice";
import adInsightsReducer from "./slices/adInsightsSlice";
import adAnalyticsReducer from "./slices/adAnalyticsSlice";
import adCreativesReducer from "./slices/adCreativesSlice";
import adSetsReducer from "./slices/adSetsSlice";
import adCampaignDraftsReducer from "./slices/adCampaignDraftsSlice";
import adOptimisationReducer from "./slices/adOptimisationSlice";
import adAbTestsReducer from "./slices/adAbTestsSlice";
import adAudiencesReducer from "./slices/adAudiencesSlice";
import usageReducer from "./slices/usageSlice";
import notificationsReducer from "./slices/notificationsSlice";
import billingReducer from "./slices/billingSlice";
import billingSettingsReducer from "./slices/billingSettingsSlice";
import billingClientsReducer from "./slices/billingClientsSlice";
import billingProductsReducer from "./slices/billingProductsSlice";
import billingReportsReducer from "./slices/billingReportsSlice";
import invoicesReducer from "./slices/invoicesSlice";
import creditNotesReducer from "./slices/creditNotesSlice";
import einvoicesReducer from "./slices/einvoicesSlice";
import quotesReducer from "./slices/quotesSlice";
import invoiceSchedulesReducer from "./slices/invoiceSchedulesSlice";
import invoiceTemplatesReducer from "./slices/invoiceTemplatesSlice";
import orgSettingsReducer from "./slices/orgSettingsSlice";
import notificationPreferencesReducer from "./slices/notificationPreferencesSlice";
import { onSessionEnded } from "@/lib/auth/session";

// Import additional slice reducers here as the project grows

const appReducer = combineReducers({
  publicData: publicAPisReducer,
  auth: authReducer,
  accountSecurity: accountSecurityReducer,
  orgUsers: orgUsersReducer,
  leads: leadsReducer,
  contacts: contactsReducer,
  listViews: listViewsReducer,
  teamInvitations: teamInvitationsReducer,
  teamRoles: teamRolesReducer,
  teamAudit: teamAuditReducer,
  teams: teamsReducer,
  permissionCatalog: permissionCatalogReducer,
  leadAttachments: leadAttachmentsReducer,
  leadFollowups: leadFollowupsReducer,
  leadAnalytics: leadAnalyticsReducer,
  leadImport: leadImportReducer,
  features: featuresReducer,
  onboarding: onboardingReducer,
  adIntegrations: adIntegrationsReducer,
  adLeadForms: adLeadFormsReducer,
  adInsights: adInsightsReducer,
  adAnalytics: adAnalyticsReducer,
  adAudiences: adAudiencesReducer,
  adCreatives: adCreativesReducer,
  adSets: adSetsReducer,
  adCampaignDrafts: adCampaignDraftsReducer,
  adOptimisation: adOptimisationReducer,
  adAbTests: adAbTestsReducer,
  usage: usageReducer,
  notifications: notificationsReducer,
  billing: billingReducer,
  billingSettings: billingSettingsReducer,
  billingClients: billingClientsReducer,
  billingProducts: billingProductsReducer,
  billingReports: billingReportsReducer,
  invoices: invoicesReducer,
  creditNotes: creditNotesReducer,
  einvoices: einvoicesReducer,
  quotes: quotesReducer,
  invoiceSchedules: invoiceSchedulesReducer,
  invoiceTemplates: invoiceTemplatesReducer,
  orgSettings: orgSettingsReducer,
  notificationPreferences: notificationPreferencesReducer,
  // Add more reducers here as you create new slices
});

// Ending the session drops every slice back to its initial state, so no
// leads/contacts/users of the previous session linger in memory.
const rootReducer = (state: ReturnType<typeof appReducer> | undefined, action: UnknownAction) =>
  appReducer(sessionEnded.match(action) ? undefined : state, action);

export const store = configureStore({
  reducer: rootReducer,
});

onSessionEnded(() => store.dispatch(sessionEnded()));

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
