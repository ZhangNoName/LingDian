import { shallowRef } from "vue";
import type { AuthTokens, AuthenticatedUser, LegalConsentInput, PendingOAuthResponse } from "@lingdian/contracts";
import { ApiError, NetworkError, requestApiEnvelope } from "@/infra/http/uni-http-client";
import { miniProgramAuthProvider, usesBrowserCookieTransport } from "@/config/platform";
import { getCustomerAuthMessage } from "./auth-message";
import { clearCart } from "./cart";
import { withCustomerRefreshLock } from "./browser-refresh-lock";
const DEMO_TOKEN_KEY = "lingdian_demo_token";
const DEVICE_STORAGE_KEY = "lingdian_customer_device_id";
const AUTO_RECOVERY_BLOCKED_KEY = "lingdian_customer_auto_recovery_blocked";
const REMEMBERED_WECHAT_SESSION_KEY = "lingdian_customer_wechat_session";
const WECHAT_TOKEN_EXPIRY_MARGIN_MS = 15_000;

export type ThirdPartyProvider = "WECHAT" | "QQ";

type SendCodePurpose = "PHONE_LOGIN" | "PHONE_LINK";
let accessToken: string | undefined;
let accessTokenExpiresAt = 0;
const currentUser = shallowRef<AuthenticatedUser>();
let sessionVersion = 0;
let refreshPromise: Promise<boolean> | undefined;
let sessionRecoveryError: string | undefined;

const supportedThirdPartyProviders: ThirdPartyProvider[] = [];

// #ifdef MP-WEIXIN
supportedThirdPartyProviders.push("WECHAT");
// #endif

// #ifdef MP-QQ
supportedThirdPartyProviders.push("QQ");
// #endif

function forgetDemoToken(): void {
  uni.removeStorageSync(DEMO_TOKEN_KEY);
}

function readErrorMessage(body: { code?: number; msg?: string } | undefined): string {
  return getCustomerAuthMessage({
    code: body?.code,
    message: body?.msg || "Authentication request failed.",
  });
}

function authRequest<T>(path: string, options: Omit<UniApp.RequestOptions, "url"> = {}): Promise<T> {
  const { header, method, ...requestOptions } = options;
  return requestApiEnvelope<T>({
    ...requestOptions,
    path,
    method: method as UniApp.RequestOptions["method"],
    header: {
      "X-Device-Id": deviceId(),
      ...(header as Record<string, string> | undefined),
    },
  }).catch((error: unknown) => {
    if (error instanceof ApiError) {
      throw new ApiError(readErrorMessage({ code: error.code, msg: error.message }), error.statusCode, error.code);
    }
    if (error instanceof NetworkError) {
      throw new Error(getCustomerAuthMessage(new Error(error.causeMessage || error.message)));
    }
    throw error;
  });
}

export function loginWithProvider(provider: ThirdPartyProvider): Promise<string> {
  const platformProvider = provider === "WECHAT" ? "weixin" : "qq";

  return new Promise((resolve, reject) => {
    uni.login({
      provider: platformProvider,
      success(result) {
        if (result.code) {
          resolve(result.code);
          return;
        }
        reject(new Error("Third-party authorization did not return a code."));
      },
      fail(error) {
        reject(new Error(error.errMsg || "Third-party authorization failed."));
      },
    });
  });
}

export async function beginMiniProgramThirdPartyLogin(provider: ThirdPartyProvider): Promise<PendingOAuthResponse> {
  const code = await loginWithProvider(provider);
  return authRequest<PendingOAuthResponse>(`/auth/oauth/${provider.toLowerCase()}/miniapp/callback`, {
    method: "POST",
    data: { code, audience: "user-api" },
  });
}

function invalidateSessionRequests() {
  sessionVersion++;
  refreshPromise = undefined;
}

function setCurrentUser(user?: AuthenticatedUser) {
  if (currentUser.value && currentUser.value.userId !== user?.userId) clearCart();
  currentUser.value = user;
}

function storeTokens(tokens: AuthTokens) {
  if (tokens.user.audience !== "user-api" || !tokens.user.roles.includes("USER")) {
    customerAuth.clear();
    throw new Error("登录响应不属于顾客端，已拒绝建立会话。");
  }
  forgetDemoToken();
  sessionRecoveryError = undefined;
  const isWechat = miniProgramAuthProvider() === "WECHAT";
  if (isWechat) uni.setStorageSync(REMEMBERED_WECHAT_SESSION_KEY, true);
  accessToken = tokens.access_token;
  const ttlMs = tokens.expires_in * 1000;
  accessTokenExpiresAt = Date.now() + ttlMs - (isWechat ? Math.min(WECHAT_TOKEN_EXPIRY_MARGIN_MS, ttlMs / 2) : 0);
  setCurrentUser(tokens.user);
}

function finishLogin(tokens: AuthTokens, version: number): boolean {
  if (version !== sessionVersion) throw new Error("登录状态已变更，请重试。");
  customerAuth.acceptLogin(tokens);
  return tokens.is_new_user === true;
}

export const customerAuth = {
  acceptLogin(tokens: AuthTokens): void {
    invalidateSessionRequests();
    storeTokens(tokens);
    uni.removeStorageSync(AUTO_RECOVERY_BLOCKED_KEY);
  },

  getSessionVersion(): number {
    return sessionVersion;
  },

  getAccessToken(): string | undefined {
    if (!accessToken || Date.now() >= accessTokenExpiresAt) return undefined;
    return accessToken;
  },

  getUser(): AuthenticatedUser | undefined {
    return currentUser.value;
  },

  isSignedIn(): boolean {
    return Boolean(this.getAccessToken());
  },

  getSessionRecoveryError(): string | undefined {
    return sessionRecoveryError;
  },

  clear(): void {
    invalidateSessionRequests();
    forgetDemoToken();
    accessToken = undefined;
    accessTokenExpiresAt = 0;
    setCurrentUser(undefined);
    sessionRecoveryError = undefined;
  },

  blockAutomaticRecovery(): void {
    this.clear();
    uni.removeStorageSync(REMEMBERED_WECHAT_SESSION_KEY);
    uni.setStorageSync(AUTO_RECOVERY_BLOCKED_KEY, true);
  },

  async sendCode(phone: string, purpose: SendCodePurpose = "PHONE_LOGIN"): Promise<void> {
    await authRequest("/auth/codes", {
      method: "POST",
      data: { phone, purpose, deviceId: deviceId() },
    });
  },

  async phoneLogin(phone: string, code: string, legalConsent: LegalConsentInput): Promise<boolean> {
    const version = sessionVersion;
    const tokens = await authRequest<AuthTokens>("/auth/phone/login", {
      method: "POST",
      data: { phone, code, audience: "user-api", legalConsent },
    });
    return finishLogin(tokens, version);
  },

  async beginThirdPartyLogin(provider: ThirdPartyProvider): Promise<PendingOAuthResponse> {
    if (!supportedThirdPartyProviders.includes(provider)) {
      throw new Error("This platform does not support the selected sign-in provider.");
    }

    return beginMiniProgramThirdPartyLogin(provider);
  },

  async wechatPhoneLogin(phoneCode: string, legalConsent: LegalConsentInput): Promise<boolean> {
    const version = sessionVersion;
    const loginCode = await loginWithProvider("WECHAT");
    const tokens = await authRequest<AuthTokens>("/auth/wechat/miniapp/phone-login", {
      method: "POST",
      data: { loginCode, phoneCode, audience: "user-api", legalConsent },
    });
    return finishLogin(tokens, version);
  },

  async completePhoneLink(
    pendingOauthId: string,
    phone: string,
    code: string,
    legalConsent: LegalConsentInput,
  ): Promise<boolean> {
    const version = sessionVersion;
    const tokens = await authRequest<AuthTokens>("/auth/oauth/link-phone", {
      method: "POST",
      data: { pendingOauthId, phone, code, legalConsent },
    });
    return finishLogin(tokens, version);
  },

  async refresh(): Promise<boolean> {
    if (uni.getStorageSync(AUTO_RECOVERY_BLOCKED_KEY) === true) return false;
    if (refreshPromise) return refreshPromise;
    const pending = refreshCustomerSession(sessionVersion).finally(() => {
      if (refreshPromise === pending) refreshPromise = undefined;
    });
    refreshPromise = pending;
    return pending;
  },

  async logout(): Promise<void> {
    const version = sessionVersion;
    const hadLocalSession = Boolean(accessToken || currentUser.value);
    let token = this.getAccessToken();
    try {
      if (!token && hadLocalSession && await this.refresh()) token = this.getAccessToken();
      if (token && version === sessionVersion) {
        await authRequest<void>("/auth/logout", {
          method: "POST",
          header: { Authorization: `Bearer ${token}` },
        });
      }
    } finally {
      if (version === sessionVersion || !currentUser.value) this.blockAutomaticRecovery();
    }
  },

  async recoverAfterRelaunch(): Promise<boolean> {
    this.clear();
    return this.refresh();
  },

  getSupportedThirdPartyProviders(): readonly ThirdPartyProvider[] {
    return supportedThirdPartyProviders;
  },
};

async function refreshCustomerSession(version: number): Promise<boolean> {
  const provider = miniProgramAuthProvider();
  try {
    let tokens: AuthTokens;
    if (usesBrowserCookieTransport()) {
      const renewed = await withCustomerRefreshLock(() => {
        if (version !== sessionVersion || uni.getStorageSync(AUTO_RECOVERY_BLOCKED_KEY) === true) {
          return Promise.resolve(undefined);
        }
        return authRequest<AuthTokens>("/auth/refresh", {
          method: "POST",
          data: { audience: "user-api", sessionId: currentUser.value?.sessionId },
        });
      });
      if (!renewed || version !== sessionVersion || uni.getStorageSync(AUTO_RECOVERY_BLOCKED_KEY) === true) return false;
      tokens = renewed;
      if (currentUser.value && (tokens.user.userId !== currentUser.value.userId || tokens.user.sessionId !== currentUser.value.sessionId)) {
        customerAuth.clear();
        return false;
      }
    } else {
      if (!provider) {
        customerAuth.clear();
        return false;
      }
      const code = await loginWithProvider(provider);
      if (version !== sessionVersion) return false;
      tokens = await authRequest<AuthTokens>(`/auth/oauth/${provider.toLowerCase()}/miniapp/session`, {
        method: "POST",
        data: { code, audience: "user-api" },
      });
    }
    if (version !== sessionVersion) return false;
    if (currentUser.value && tokens.user.userId !== currentUser.value.userId) invalidateSessionRequests();
    storeTokens(tokens);
    return true;
  } catch (error) {
    if (version !== sessionVersion) return false;
    const rememberedWechat = provider === "WECHAT" && uni.getStorageSync(REMEMBERED_WECHAT_SESSION_KEY) === true;
    const rejected = error instanceof ApiError && (error.statusCode === 401 || error.statusCode === 403);
    if ((currentUser.value || rememberedWechat) && !rejected) {
      sessionRecoveryError = "暂时无法恢复登录，请稍后重试。";
      return false;
    }
    if (rememberedWechat) uni.removeStorageSync(REMEMBERED_WECHAT_SESSION_KEY);
    customerAuth.clear();
    return false;
  }
}

function deviceId(): string {
  const existing = uni.getStorageSync(DEVICE_STORAGE_KEY);
  if (typeof existing === "string" && existing) return existing;
  const created = `customer-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  uni.setStorageSync(DEVICE_STORAGE_KEY, created);
  return created;
}

forgetDemoToken();
