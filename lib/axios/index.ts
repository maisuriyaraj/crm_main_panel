import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL, apiRoutes } from "@/lib/constants";
import {
    endImpersonatedSession,
    endSession,
    getSessionSignal,
    isHeldForMfaStep,
    isImpersonating,
    isSessionEnded,
    onSessionEnded,
} from "@/lib/auth/session";

// Auth lives entirely in HttpOnly cookies set by the backend; the browser
// attaches them via withCredentials, so no token is ever read or stored here.
export const Axios = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
});

// These never get a refresh-and-retry: login/logout and the MFA sign-in steps
// don't take an access token (the steps carry their own MFA token), and a
// failing refresh call must not refresh itself.
const NO_REFRESH_ENDPOINTS: string[] = [
    apiRoutes.login, apiRoutes.refreshToken, apiRoutes.logout,
    apiRoutes.mfaEnrollStart, apiRoutes.mfaEnrollConfirm, apiRoutes.mfaVerify,
];

// Only an expired or absent access token is worth a refresh. A forged or
// wrong-scope token ("TOKEN_INVALID"), a 403 or a 400 is not.
const REFRESHABLE_CODES = ["TOKEN_EXPIRED", "TOKEN_MISSING"];

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

// A 403 FORBIDDEN means the caller's role changed since /me was read. The
// AuthGuard registers a listener that re-reads /me so menus and buttons catch
// up; kept as a callback because the store imports this module.
let forbiddenListener: (() => void) | null = null;
export const setForbiddenListener = (listener: (() => void) | null) => {
    forbiddenListener = listener;
};

// A 403 SUBSCRIPTION_INACTIVE means the organization's subscription has ended:
// modules are closed but team and settings still work. The workspace layout
// registers a listener that shows the "subscription has ended" screen.
let subscriptionInactiveListener: ((status: string | null) => void) | null = null;
export const setSubscriptionInactiveListener = (listener: ((status: string | null) => void) | null) => {
    subscriptionInactiveListener = listener;
};

// A 403 IMPERSONATION_RESTRICTED means the server refused something a support
// session may never do. Screens hide most of those actions, but anything that
// slips through still has to say why, so the banner shows a notice.
let impersonationRestrictedListener: ((message: string) => void) | null = null;
export const setImpersonationRestrictedListener = (listener: ((message: string) => void) | null) => {
    impersonationRestrictedListener = listener;
};

Axios.interceptors.request.use((config) => {
    if (isSessionEnded()) {
        return Promise.reject(new axios.CanceledError("Session ended"));
    }
    config.signal ??= getSessionSignal();
    return config;
});

// Single-flight: however many requests 401 at once, they all wait on the
// same refresh call instead of each rotating the refresh token.
let refreshPromise: Promise<void> | null = null;

const refreshSession = () => {
    if (!refreshPromise) {
        refreshPromise = Axios.post(apiRoutes.refreshToken)
            .then((response) => {
                // Each refresh says when the new token lapses, so the next
                // renewal is booked from the server's clock rather than guessed.
                scheduleSilentRefresh(response.data?.data?.access_token_expires_at ?? null);
                return undefined;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }
    return refreshPromise;
};

// Renew this long before the token actually lapses, so a slow network or a
// request already in flight still travels with a token the API will accept.
const RENEW_BEFORE_MS = 60_000;
// Never sooner than this, so a short-lived token cannot spin the loop.
const MIN_DELAY_MS = 5_000;

let renewTimer: ReturnType<typeof setTimeout> | null = null;

export const cancelSilentRefresh = () => {
    if (renewTimer) clearTimeout(renewTimer);
    renewTimer = null;
};

// The quiet half of the session: the access token is renewed a minute before it
// lapses, so an ordinary request never meets an expired one and the user is
// never interrupted. The 401-and-retry below stays as the safety net for a
// laptop that was asleep when the timer should have fired. Only the refresh
// token's own expiry ends the session and asks for a password again.
export const scheduleSilentRefresh = (expiresAt: string | null | undefined) => {
    cancelSilentRefresh();
    if (!expiresAt || typeof window === "undefined" || isSessionEnded()) return;

    const msLeft = new Date(expiresAt).getTime() - Date.now();
    if (!Number.isFinite(msLeft)) return;

    const delay = Math.max(msLeft - RENEW_BEFORE_MS, MIN_DELAY_MS);
    renewTimer = setTimeout(() => {
        renewTimer = null;
        if (isSessionEnded()) return;
        // A failure here is not fatal: the token is still valid for about a
        // minute, and the 401 path will try once more if this did not take.
        void refreshSession().catch(() => undefined);
    }, delay);
};

// Signing out, or being signed out, must not leave a renewal booked: it would
// wake up against a session that is already gone.
onSessionEnded(() => cancelSilentRefresh());

// A background tab is throttled and a sleeping machine fires no timers at all,
// so the moment the tab is looked at again the session is renewed if its token
// is close to lapsing. Without this, coming back to a tab left open overnight
// would meet one failed request before recovering.
if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || isSessionEnded()) return;
        if (renewTimer) return;
        void refreshSession().catch(() => undefined);
    });
}

// Every answer that carries a session expiry books the next silent renewal:
// sign-in, the MFA steps, an accepted invitation, a password reset and the /me
// read a reload does. One place, so no entry point can forget to start the
// clock. The refresh call books its own, above.
Axios.interceptors.response.use((response) => {
    if (response.config.url === apiRoutes.refreshToken) return response;
    const expiresAt = response.data?.data?.access_token_expires_at;
    if (expiresAt) scheduleSilentRefresh(expiresAt);
    return response;
});

Axios.interceptors.response.use(
    (response) => response,
    async (error: AxiosError<{ code?: string; subscription_status?: string; reason?: string; message?: string }>) => {
        const originalRequest = error.config as RetriableConfig | undefined;

        // The support session is over (ended, expired, or the staff account was
        // closed). It has no refresh token, so there is nothing to revive.
        if (error.response?.status === 401 && error.response.data?.code === "IMPERSONATION_ENDED") {
            endImpersonatedSession(error.response.data.reason ?? null);
            return Promise.reject(error);
        }

        if (error.response?.status === 403 && error.response.data?.code === "SUBSCRIPTION_INACTIVE") {
            subscriptionInactiveListener?.(error.response.data.subscription_status ?? null);
        }

        if (error.response?.status === 403 && error.response.data?.code === "IMPERSONATION_RESTRICTED") {
            impersonationRestrictedListener?.(
                error.response.data.message
                || "Support sessions can't do this. Ask someone in this workspace to do it themselves.",
            );
        }

        if (
            error.response?.status === 403 &&
            error.response.data?.code === "FORBIDDEN" &&
            originalRequest?.url !== apiRoutes.me
        ) {
            forbiddenListener?.();
        }

        // The server ended this session (logout elsewhere, password change,
        // suspension). A refresh can't revive it, so leave right away.
        if (error.response?.status === 401 && error.response.data?.code === "SESSION_REVOKED") {
            void endSession();
            return Promise.reject(error);
        }

        // A support session is issued without a refresh token on purpose, and the
        // browser may still hold the member's own one: refreshing here would
        // quietly turn a 30-minute audited session into their real one.
        if (error.response?.status === 401 && isImpersonating()) {
            endImpersonatedSession("expired");
            return Promise.reject(error);
        }

        if (
            !originalRequest ||
            error.response?.status !== 401 ||
            originalRequest._retry ||
            isSessionEnded() ||
            NO_REFRESH_ENDPOINTS.includes(originalRequest.url ?? "") ||
            !REFRESHABLE_CODES.includes(error.response.data?.code ?? "")
        ) {
            return Promise.reject(error);
        }

        originalRequest._retry = true;

        try {
            await refreshSession();
        } catch (refreshError) {
            // Only a 401 from the refresh endpoint proves the session is over.
            // Offline, timeouts and 5xx leave the session alone so a blip
            // doesn't sign anyone out.
            if (axios.isAxiosError(refreshError) && refreshError.response?.status === 401 && !isHeldForMfaStep()) {
                void endSession();
            }
            return Promise.reject(error);
        }

        // The refresh response already replaced the cookies; replay once.
        return Axios(originalRequest);
    },
);
