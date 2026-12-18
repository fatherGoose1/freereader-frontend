import type { AccountInfo, AuthenticationResult, IPublicClientApplication } from "@azure/msal-browser";
import { fileTypeHint, IMPORT_EXTENSIONS, MAX_IMPORT_BYTES } from "./importFormats";
import { CloudImportError } from "./cloudImport";

export type OneDriveAccountType = "personal" | "organization";

export type OneDriveSession = {
  clientId: string;
  accountType: OneDriveAccountType;
  accountLabel: string;
  authority: string;
  pickerBaseUrl: string;
  pickerUrl: string;
  pickerOrigin: string;
  driveWebUrl?: string;
  homeAccountId: string;
};

export type OneDriveSelectionItem = {
  id: string;
  driveId: string;
  endpoint?: string;
  name: string;
  size: number;
};

export type OneDriveToken = {
  accessToken: string;
  expiresIn: number;
};

type OneDriveConnectResult = {
  session: OneDriveSession;
  retrievalToken: OneDriveToken;
};

type ActiveOneDriveSession = OneDriveSession & { account: AccountInfo };

type CachedMsal = {
  clientId: string;
  redirectUri: string;
  instance: IPublicClientApplication;
};

export const ONEDRIVE_CONSUMER_TENANT_ID = "9188040d-6c67-4c5b-b112-36a304b66dad";
export const ONEDRIVE_COMMON_AUTHORITY = "https://login.microsoftonline.com/common";
export const ONEDRIVE_CONSUMER_AUTHORITY = "https://login.microsoftonline.com/consumers";
export const ONEDRIVE_ORGANIZATIONS_AUTHORITY = "https://login.microsoftonline.com/organizations";
export const ONEDRIVE_GRAPH_BASE = "https://graph.microsoft.com/v1.0";
export const ONEDRIVE_CONSUMER_SCOPE = "OneDrive.ReadOnly";
export const ONEDRIVE_GRAPH_SCOPE = "https://graph.microsoft.com/Files.Read";
export const ONEDRIVE_CONSUMER_PICKER_URL = "https://onedrive.live.com/picker";
const ONEDRIVE_CONSUMER_ORIGIN = "https://onedrive.live.com";
const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{4,128}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ONEDRIVE_ID_PATTERN = /^[A-Za-z0-9!_.~%+=:@-]{1,300}$/;
const SHAREPOINT_HOST_SUFFIXES = [".sharepoint.com", ".sharepoint.us", ".sharepoint.de", ".sharepoint.cn"];
const CONSUMER_ENDPOINT_HOSTS = ["onedrive.live.com", "api.onedrive.com", "onedrive.com"];

type PendingOrganizationConnect = {
  clientId: string;
  account: AccountInfo;
  authority: string;
  pickerBaseUrl: string;
  driveWebUrl: string;
  accountLabel: string;
};

let cachedMsal: CachedMsal | null = null;
let activeSession: ActiveOneDriveSession | null = null;
let pendingOrganizationConnect: PendingOrganizationConnect | null = null;

export function classifyOneDriveAccountType(tenantId?: string | null): OneDriveAccountType {
  return tenantId && tenantId.toLowerCase() !== ONEDRIVE_CONSUMER_TENANT_ID ? "organization" : "personal";
}

export function oneDriveAuthority(accountType: OneDriveAccountType, tenantId?: string | null): string {
  if (accountType === "personal") return ONEDRIVE_CONSUMER_AUTHORITY;
  const tenant = tenantId && UUID_PATTERN.test(tenantId) && tenantId.toLowerCase() !== ONEDRIVE_CONSUMER_TENANT_ID
    ? tenantId
    : "organizations";
  return `https://login.microsoftonline.com/${tenant}`;
}

export function validateOneDriveDriveWebUrl(value: unknown): { webUrl: string; origin: string } {
  if (typeof value !== "string" || !value || value.length > 2048) {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid drive address.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid drive address.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.port
    || url.hash || !SHAREPOINT_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid drive address.");
  }
  return { webUrl: value, origin: url.origin };
}

export function normalizeSharePointResource(value: unknown, pickerBaseUrl: string): string {
  if (typeof value !== "string" || !value || value.length > 2048) {
    throw new CloudImportError("token_failed", "Microsoft requested an invalid SharePoint token resource.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CloudImportError("token_failed", "Microsoft requested an invalid SharePoint token resource.");
  }
  let base: URL;
  try {
    base = new URL(pickerBaseUrl);
  } catch {
    throw new CloudImportError("token_failed", "Microsoft OneDrive is misconfigured.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const allowed = host === base.hostname.toLowerCase()
    || SHAREPOINT_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (url.protocol !== "https:" || url.username || url.password || url.port
    || url.hash || url.search || !allowed) {
    throw new CloudImportError("token_failed", "Microsoft requested an invalid SharePoint token resource.");
  }
  return value.replace(/\/+$/, "");
}

export function validOneDriveConsumerEndpoint(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 2048) {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid file endpoint.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid file endpoint.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const allowed = CONSUMER_ENDPOINT_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash || url.search || !allowed) {
    throw new CloudImportError("invalid_selection", "Microsoft OneDrive returned an invalid file endpoint.");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function buildOneDrivePickerConfig(input: { origin: string; channelId: string }) {
  return {
    sdk: "8.0",
    entry: { oneDrive: { files: {} } },
    authentication: {},
    messaging: { origin: input.origin, channelId: input.channelId },
    search: { enabled: true },
    selection: { mode: "multiple", enablePersistence: true },
    commands: { pick: { action: "select" } },
    typesAndSources: {
      mode: "files",
      filters: [...IMPORT_EXTENSIONS],
      locations: { oneDrive: {} },
      pivots: {
        oneDrive: true,
        recent: true,
        shared: false,
        sharedLibraries: false,
        myOrganization: false,
        site: false,
      },
    },
  };
}

export function parseOneDriveSelectionItems(
  accountType: OneDriveAccountType,
  rawItems: unknown,
): OneDriveSelectionItem[] {
  if (!Array.isArray(rawItems)) throw new CloudImportError("invalid_selection", "OneDrive returned an invalid selection.");
  const selected: OneDriveSelectionItem[] = [];
  const seen = new Set<string>();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (item.folder != null) continue;
    const id = item.id;
    const parent = item.parentReference;
    const driveId = parent && typeof parent === "object" ? (parent as Record<string, unknown>).driveId : undefined;
    if (typeof id !== "string" || !ONEDRIVE_ID_PATTERN.test(id)
      || typeof driveId !== "string" || !ONEDRIVE_ID_PATTERN.test(driveId)) continue;
    const name = item.name;
    if (typeof name !== "string" || !name.trim() || fileTypeHint(name) === "unknown") continue;
    const size = typeof item.size === "number" && Number.isFinite(item.size) && item.size >= 0 ? item.size : 0;
    if (size > MAX_IMPORT_BYTES) {
      throw new CloudImportError("file_too_large", "That OneDrive file is larger than the 100 MB import limit.");
    }
    const key = `${driveId}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const endpoint = accountType === "personal"
      ? validOneDriveConsumerEndpoint(item["@sharePoint.endpoint"] ?? item.endpoint)
      : undefined;
    selected.push({ id, driveId, ...(endpoint ? { endpoint } : {}), name, size });
  }
  if (!selected.length) throw new CloudImportError("no_supported_files", "No supported OneDrive files were selected.");
  return selected;
}

export function classifyOneDriveError(error: unknown): CloudImportError {
  if (error instanceof CloudImportError) return error;
  const record = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const code = String(record.errorCode ?? record.code ?? record.name ?? "").toLowerCase();
  const message = String(record.message ?? "");
  const detail = `${code} ${message} ${String(record.subError ?? "")}`;
  if (/user_cancel|cancelled_by_user|window_closed/.test(code)
    || /user cancels?ed|user closed|cancel(l)?ed the flow|window (was )?closed|popup.*closed/i.test(message)) {
    return new CloudImportError("cancelled", "Microsoft sign-in was cancelled.");
  }
  if (/popup_window_error|empty_window_error|window_open_error|popup_blocked/.test(code)
    || /popup.*blocked|window\.open.*(block|null)/i.test(message)) {
    return new CloudImportError("popup_blocked", "Allow popups for FreeReader and try again.");
  }
  if (/aadsts65001|aadsts90094|admin.*consent|tenant.*admin/i.test(detail)) {
    return new CloudImportError("admin_consent_required", "Your organization needs an administrator to approve FreeReader's OneDrive read access.");
  }
  if (/aadsts50020|personal account|work or school account|account.*not supported/i.test(detail)) {
    return new CloudImportError("account_mismatch", "Choose the right Microsoft account type and try again.");
  }
  if (/access_denied|consent_required|permission/i.test(detail)) {
    return new CloudImportError("permission_denied", "Microsoft OneDrive access wasn't granted. Try again and allow read-only access.");
  }
  if (/interaction_required|login_required|invalid_grant|session/i.test(detail)) {
    return new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  }
  return new CloudImportError("token_failed", "Microsoft authentication didn't finish. Try again.");
}

function oneDriveRedirectUri(): string {
  return `${window.location.origin}/reader/audiobooks`;
}

function accountLabel(account: AccountInfo): string {
  return (account.username || account.name || "Microsoft account").trim().slice(0, 255);
}

function accountTenantId(account: AccountInfo, result?: AuthenticationResult): string | undefined {
  const claims = result?.idTokenClaims ?? account.idTokenClaims;
  const claimTid = claims && typeof claims === "object" ? (claims as Record<string, unknown>).tid : undefined;
  if (typeof claimTid === "string" && claimTid) return claimTid;
  return account.tenantId || undefined;
}

function tokenExpiresIn(result: AuthenticationResult): number {
  const expiresAt = result.expiresOn?.getTime();
  if (expiresAt && Number.isFinite(expiresAt)) {
    return Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
  }
  return 3600;
}

function publicSession(session: ActiveOneDriveSession): OneDriveSession {
  const { account: _account, ...rest } = session;
  return rest;
}

async function getMsalInstance(clientId: string, redirectUri: string): Promise<IPublicClientApplication> {
  if (!CLIENT_ID_PATTERN.test(clientId)) {
    throw new CloudImportError("provider_not_configured", "Microsoft OneDrive isn't configured.");
  }
  if (cachedMsal && cachedMsal.clientId === clientId && cachedMsal.redirectUri === redirectUri) {
    return cachedMsal.instance;
  }
  const msal = await import("@azure/msal-browser");
  const instance = new msal.PublicClientApplication({
    auth: {
      clientId,
      authority: ONEDRIVE_COMMON_AUTHORITY,
      redirectUri,
      navigateToLoginRequestUrl: false,
    },
    cache: {
      cacheLocation: msal.BrowserCacheLocation.SessionStorage,
      storeAuthStateInCookie: false,
    },
    system: { allowRedirectInIframe: false },
  });
  await instance.initialize();
  cachedMsal = { clientId, redirectUri, instance };
  return instance;
}

async function acquireTokenInteractive(
  instance: IPublicClientApplication,
  account: AccountInfo,
  scopes: string[],
  authority: string,
): Promise<AuthenticationResult> {
  try {
    return await instance.acquireTokenSilent({ scopes, authority, account });
  } catch {
    try {
      return await instance.acquireTokenPopup({ scopes, authority, account });
    } catch (error) {
      throw classifyOneDriveError(error);
    }
  }
}

export async function prepareOneDrive(clientId: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    await getMsalInstance(clientId, oneDriveRedirectUri());
    return true;
  } catch {
    return false;
  }
}

async function fetchOneDriveDriveWebUrl(accessToken: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${ONEDRIVE_GRAPH_BASE}/me/drive?$select=webUrl`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new CloudImportError("provider_unavailable", "Microsoft Graph is unavailable right now.");
  }
  if (response.status === 401) throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  if (response.status === 403) throw new CloudImportError("permission_denied", "Microsoft OneDrive access wasn't granted.");
  if (!response.ok) throw new CloudImportError("provider_unavailable", "Couldn't reach Microsoft OneDrive. Try again.");
  const payload = await response.json().catch(() => null) as { webUrl?: unknown } | null;
  return validateOneDriveDriveWebUrl(payload?.webUrl).webUrl;
}

function needsInteraction(error: unknown): boolean {
  const record = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const detail = `${String(record.errorCode ?? "")} ${String(record.message ?? "")} ${String(record.subError ?? "")}`;
  return /interaction_required|login_required|consent_required|AADSTS65001|AADSTS90094|invalid_grant/i.test(detail);
}

async function tokenFromLoginOrSilent(
  instance: IPublicClientApplication,
  login: AuthenticationResult,
  account: AccountInfo,
  scopes: string[],
  authority: string,
): Promise<AuthenticationResult> {
  if (login.accessToken) return login;
  try {
    return await instance.acquireTokenSilent({ scopes, authority, account });
  } catch (error) {
    throw classifyOneDriveError(error);
  }
}

function organizationSessionFromToken(
  pending: PendingOrganizationConnect,
  token: AuthenticationResult,
): OneDriveConnectResult {
  const session: ActiveOneDriveSession = {
    clientId: pending.clientId,
    account: pending.account,
    accountType: "organization",
    accountLabel: pending.accountLabel,
    authority: pending.authority,
    pickerBaseUrl: pending.pickerBaseUrl,
    pickerUrl: `${pending.pickerBaseUrl}/_layouts/15/FilePicker.aspx`,
    pickerOrigin: pending.pickerBaseUrl,
    driveWebUrl: pending.driveWebUrl,
    homeAccountId: pending.account.homeAccountId,
  };
  activeSession = session;
  pendingOrganizationConnect = null;
  return {
    session: publicSession(session),
    retrievalToken: { accessToken: token.accessToken, expiresIn: tokenExpiresIn(token) },
  };
}

async function completeOrganizationConnect(
  instance: IPublicClientApplication,
  pending: PendingOrganizationConnect,
): Promise<OneDriveConnectResult> {
  try {
    await instance.acquireTokenPopup({
      scopes: [`${pending.pickerBaseUrl}/.default`],
      authority: pending.authority,
      account: pending.account,
    });
  } catch (error) {
    const failure = classifyOneDriveError(error);
    if (failure.code === "admin_consent_required" || failure.code === "permission_denied" || failure.code === "account_mismatch") {
      pendingOrganizationConnect = null;
    }
    throw failure;
  }
  let graphToken: AuthenticationResult;
  try {
    graphToken = await instance.acquireTokenSilent({
      scopes: [ONEDRIVE_GRAPH_SCOPE],
      authority: pending.authority,
      account: pending.account,
    });
  } catch {
    throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  }
  return organizationSessionFromToken(pending, graphToken);
}

export async function connectOneDrive(
  clientId: string,
  requestedAccountType: OneDriveAccountType,
): Promise<OneDriveConnectResult> {
  if (typeof window === "undefined") throw new CloudImportError("unsupported_browser", "Microsoft OneDrive requires a browser.");
  const redirectUri = oneDriveRedirectUri();
  const cached = cachedMsal && cachedMsal.clientId === clientId && cachedMsal.redirectUri === redirectUri
    ? cachedMsal.instance
    : null;
  if (requestedAccountType === "organization" && cached && pendingOrganizationConnect?.clientId === clientId) {
    return completeOrganizationConnect(cached, pendingOrganizationConnect);
  }
  const instance = cached ?? await getMsalInstance(clientId, redirectUri);
  const loginAuthority = requestedAccountType === "personal"
    ? ONEDRIVE_CONSUMER_AUTHORITY
    : ONEDRIVE_ORGANIZATIONS_AUTHORITY;
  const loginScopes = requestedAccountType === "personal"
    ? ["openid", "profile", "email", ONEDRIVE_CONSUMER_SCOPE]
    : ["openid", "profile", "email", ONEDRIVE_GRAPH_SCOPE];
  let login: AuthenticationResult;
  try {
    login = await instance.loginPopup({
      scopes: loginScopes,
      authority: loginAuthority,
      prompt: "select_account",
    });
  } catch (error) {
    throw classifyOneDriveError(error);
  }
  const account = login.account;
  if (!account) throw new CloudImportError("token_failed", "Microsoft sign-in didn't finish. Try again.");
  instance.setActiveAccount(account);
  const tenantId = accountTenantId(account, login);
  const detectedType = classifyOneDriveAccountType(tenantId);
  if (detectedType !== requestedAccountType) {
    throw new CloudImportError("account_mismatch", requestedAccountType === "personal"
      ? "Use a personal Microsoft account for OneDrive personal."
      : "Use a work or school account for OneDrive for work or school.");
  }
  if (requestedAccountType === "personal") {
    const token = await tokenFromLoginOrSilent(
      instance, login, account, [ONEDRIVE_CONSUMER_SCOPE], ONEDRIVE_CONSUMER_AUTHORITY,
    );
    const session: ActiveOneDriveSession = {
      clientId,
      account,
      accountType: "personal",
      accountLabel: accountLabel(account),
      authority: ONEDRIVE_CONSUMER_AUTHORITY,
      pickerBaseUrl: ONEDRIVE_CONSUMER_ORIGIN,
      pickerUrl: ONEDRIVE_CONSUMER_PICKER_URL,
      pickerOrigin: ONEDRIVE_CONSUMER_ORIGIN,
      homeAccountId: account.homeAccountId,
    };
    activeSession = session;
    return {
      session: publicSession(session),
      retrievalToken: { accessToken: token.accessToken, expiresIn: tokenExpiresIn(token) },
    };
  }

  const authority = oneDriveAuthority("organization", tenantId);
  const graphToken = await tokenFromLoginOrSilent(instance, login, account, [ONEDRIVE_GRAPH_SCOPE], authority);
  const driveWebUrl = await fetchOneDriveDriveWebUrl(graphToken.accessToken);
  const { origin: pickerBaseUrl } = validateOneDriveDriveWebUrl(driveWebUrl);
  const pending: PendingOrganizationConnect = {
    clientId,
    account,
    authority,
    pickerBaseUrl,
    driveWebUrl,
    accountLabel: accountLabel(account),
  };
  pendingOrganizationConnect = pending;
  try {
    await instance.acquireTokenSilent({
      scopes: [`${pickerBaseUrl}/.default`],
      authority,
      account,
    });
    return organizationSessionFromToken(pending, graphToken);
  } catch (error) {
    if (needsInteraction(error)) {
      throw new CloudImportError(
        "consent_required",
        "Microsoft needs permission to browse your OneDrive. Click Connect Microsoft OneDrive again and choose Work or school account to allow read-only access.",
      );
    }
    pendingOrganizationConnect = null;
    throw classifyOneDriveError(error);
  }
}

export function currentOneDriveSession(clientId?: string): OneDriveSession | null {
  if (!activeSession || (clientId && activeSession.clientId !== clientId)) return null;
  return publicSession(activeSession);
}

export async function restoreOneDriveSession(clientId: string, preferredLabel?: string | null): Promise<OneDriveSession | null> {
  if (typeof window === "undefined") return null;
  try {
    const instance = await getMsalInstance(clientId, oneDriveRedirectUri());
    const accounts = instance.getAllAccounts();
    if (!accounts.length) return null;
    const preferred = preferredLabel?.trim().toLowerCase();
    const account = (preferred ? accounts.find((item) => item.username?.toLowerCase() === preferred) : undefined)
      ?? instance.getActiveAccount() ?? accounts[0];
    instance.setActiveAccount(account);
    const tenantId = accountTenantId(account);
    const accountType = classifyOneDriveAccountType(tenantId);
    const authority = oneDriveAuthority(accountType, tenantId);
    if (accountType === "personal") {
      await instance.acquireTokenSilent({ scopes: [ONEDRIVE_CONSUMER_SCOPE], authority: ONEDRIVE_CONSUMER_AUTHORITY, account });
      const session: ActiveOneDriveSession = {
        clientId,
        account,
        accountType,
        accountLabel: accountLabel(account),
        authority: ONEDRIVE_CONSUMER_AUTHORITY,
        pickerBaseUrl: ONEDRIVE_CONSUMER_ORIGIN,
        pickerUrl: ONEDRIVE_CONSUMER_PICKER_URL,
        pickerOrigin: ONEDRIVE_CONSUMER_ORIGIN,
        homeAccountId: account.homeAccountId,
      };
      activeSession = session;
      return publicSession(session);
    }
    const graphToken = await instance.acquireTokenSilent({ scopes: [ONEDRIVE_GRAPH_SCOPE], authority, account });
    const driveWebUrl = await fetchOneDriveDriveWebUrl(graphToken.accessToken);
    const { origin: pickerBaseUrl } = validateOneDriveDriveWebUrl(driveWebUrl);
    await instance.acquireTokenSilent({ scopes: [`${pickerBaseUrl}/.default`], authority, account });
    const session: ActiveOneDriveSession = {
      clientId,
      account,
      accountType,
      accountLabel: accountLabel(account),
      authority,
      pickerBaseUrl,
      pickerUrl: `${pickerBaseUrl}/_layouts/15/FilePicker.aspx`,
      pickerOrigin: pickerBaseUrl,
      driveWebUrl,
      homeAccountId: account.homeAccountId,
    };
    activeSession = session;
    return publicSession(session);
  } catch {
    return null;
  }
}

export async function getOneDriveRetrievalToken(clientId: string): Promise<OneDriveToken> {
  if (!activeSession || activeSession.clientId !== clientId) {
    throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  }
  const session = activeSession;
  try {
    const instance = await getMsalInstance(clientId, oneDriveRedirectUri());
    const scopes = session.accountType === "personal" ? [ONEDRIVE_CONSUMER_SCOPE] : [ONEDRIVE_GRAPH_SCOPE];
    const authority = session.accountType === "personal" ? ONEDRIVE_CONSUMER_AUTHORITY : session.authority;
    const result = await instance.acquireTokenSilent({ scopes, authority, account: session.account });
    return { accessToken: result.accessToken, expiresIn: tokenExpiresIn(result) };
  } catch {
    throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  }
}

export async function forgetOneDriveSession(): Promise<void> {
  activeSession = null;
  pendingOrganizationConnect = null;
  const cached = cachedMsal;
  if (cached) {
    try { await cached.instance.clearCache(); } catch { /* Cache cleanup is best effort. */ }
  }
}

async function accountForSession(instance: IPublicClientApplication, session: OneDriveSession): Promise<AccountInfo> {
  const account = activeSession?.clientId === session.clientId
    ? activeSession.account
    : instance.getAccountByHomeId(session.homeAccountId) ?? instance.getAllAccounts()
      .find((item) => item.homeAccountId === session.homeAccountId);
  if (!account) throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
  return account;
}

async function pickerTokenForCommand(
  instance: IPublicClientApplication,
  account: AccountInfo,
  session: OneDriveSession,
  command: Record<string, unknown>,
): Promise<string> {
  if (session.accountType === "personal") {
    const result = await acquireTokenInteractive(instance, account, [ONEDRIVE_CONSUMER_SCOPE], ONEDRIVE_CONSUMER_AUTHORITY);
    return result.accessToken;
  }
  const type = typeof command.type === "string" ? command.type : "";
  if (type === "SharePoint" || type === "SharePoint_SelfIssued") {
    const resource = normalizeSharePointResource(command.resource, session.pickerBaseUrl);
    const result = await acquireTokenInteractive(instance, account, [`${resource}/.default`], session.authority);
    return result.accessToken;
  }
  if (type === "Graph") {
    const result = await acquireTokenInteractive(instance, account, [ONEDRIVE_GRAPH_SCOPE], session.authority);
    return result.accessToken;
  }
  throw new CloudImportError("token_failed", "Microsoft requested an unsupported token type.");
}

async function initialPickerToken(
  instance: IPublicClientApplication,
  account: AccountInfo,
  session: OneDriveSession,
): Promise<string> {
  if (session.accountType === "personal") {
    const result = await acquireTokenInteractive(instance, account, [ONEDRIVE_CONSUMER_SCOPE], ONEDRIVE_CONSUMER_AUTHORITY);
    return result.accessToken;
  }
  const result = await acquireTokenInteractive(instance, account, [`${session.pickerBaseUrl}/.default`], session.authority);
  return result.accessToken;
}

function popupFeatures(): string {
  const width = Math.min(1080, Math.max(320, window.screen?.availWidth ?? 1080));
  const height = Math.min(680, Math.max(320, window.screen?.availHeight ?? 680));
  const left = Math.max(0, Math.round(((window.screen?.availWidth ?? width) - width) / 2));
  const top = Math.max(0, Math.round(((window.screen?.availHeight ?? height) - height) / 2));
  return `popup=yes,width=${width},height=${height},left=${left},top=${top}`;
}

export function openOneDrivePicker(session: OneDriveSession): Promise<OneDriveSelectionItem[] | null> {
  if (typeof window === "undefined") {
    return Promise.reject(new CloudImportError("unsupported_browser", "Microsoft OneDrive requires a browser."));
  }
  if (!activeSession || activeSession.clientId !== session.clientId
    || activeSession.homeAccountId !== session.homeAccountId) {
    return Promise.reject(new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again."));
  }
  const popupName = `freereader-onedrive-${crypto.randomUUID()}`;
  const popup = window.open("", popupName, popupFeatures());
  if (!popup) {
    return Promise.reject(new CloudImportError("popup_blocked", "Allow popups for FreeReader and try again."));
  }
  const channelId = crypto.randomUUID();
  const expectedOrigin = session.pickerOrigin;
    return new Promise<OneDriveSelectionItem[] | null>((resolve, reject) => {
    let settled = false;
    let initialized = false;
    let port: MessagePort | null = null;
    let closedTimer: ReturnType<typeof setInterval> | undefined;

    const closePopup = () => {
      if (!popup.closed) {
        try { popup.close(); } catch { /* Ignore popup close failures. */ }
      }
    };
    const cleanup = () => {
      window.removeEventListener("message", onWindowMessage);
      if (closedTimer) clearInterval(closedTimer);
      if (port) {
        port.removeEventListener("message", onPortMessage);
        try { port.close(); } catch { /* Ignore port close failures. */ }
      }
    };
    const finish = (result: { items: OneDriveSelectionItem[] | null } | { error: CloudImportError }) => {
      if (settled) return;
      settled = true;
      cleanup();
      setTimeout(closePopup, 60);
      if ("error" in result) reject(result.error);
      else resolve(result.items);
    };

    let commandChain = Promise.resolve();
    const onPortMessage = (event: MessageEvent) => {
      commandChain = commandChain.then(async () => {
        const payload = event.data;
        if (!payload || typeof payload !== "object") return;
        if (payload.type === "notification") return;
        if (payload.type !== "command") return;
        const messageId = payload.id;
        if (typeof messageId !== "string" && typeof messageId !== "number") return;
        port?.postMessage({ type: "acknowledge", id: messageId });
        const command = payload.data;
        if (!command || typeof command !== "object") {
          port?.postMessage({ type: "result", id: messageId, data: {
            result: "error", error: { code: "invalidCommand", message: "Invalid command" },
          } });
          return;
        }
        const name = (command as Record<string, unknown>).command;
        if (name === "authenticate") {
          try {
            const instance = await getMsalInstance(session.clientId, oneDriveRedirectUri());
            const account = await accountForSession(instance, session);
            const token = await pickerTokenForCommand(instance, account, session, command as Record<string, unknown>);
            if (!token) throw new CloudImportError("token_failed", "Unable to obtain a Microsoft access token.");
            port?.postMessage({ type: "result", id: messageId, data: { result: "token", token } });
          } catch (error) {
            const failure = classifyOneDriveError(error);
            port?.postMessage({ type: "result", id: messageId, data: {
              result: "error",
              error: { code: "unableToObtainToken", message: failure.message },
            } });
            finish({ error: failure });
          }
          return;
        }
        if (name === "pick") {
          try {
            const items = parseOneDriveSelectionItems(session.accountType, (command as Record<string, unknown>).items);
            port?.postMessage({ type: "result", id: messageId, data: { result: "success" } });
            finish({ items });
          } catch (error) {
            const failure = classifyOneDriveError(error);
            port?.postMessage({ type: "result", id: messageId, data: {
              result: "error",
              error: { code: "unusableItem", message: failure.message },
            } });
          }
          return;
        }
        if (name === "close") {
          port?.postMessage({ type: "result", id: messageId, data: { result: "success" } });
          finish({ items: null });
          return;
        }
        port?.postMessage({ type: "result", id: messageId, data: {
          result: "error",
          error: { code: "unsupportedCommand", message: String(name ?? "") },
          isExpected: true,
        } });
      }).catch(() => undefined);
    };

    function onWindowMessage(event: MessageEvent) {
      if (event.source !== popup) return;
      if (event.origin !== expectedOrigin) return;
      if (initialized) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const message = data as Record<string, unknown>;
      if (message.type !== "initialize" || message.channelId !== channelId) return;
      const portCandidate = event.ports?.[0];
      if (!portCandidate) return;
      initialized = true;
      port = portCandidate;
      port.addEventListener("message", onPortMessage);
      port.start();
      port.postMessage({ type: "activate" });
    }

    window.addEventListener("message", onWindowMessage);
    closedTimer = setInterval(() => {
      if (popup.closed && !settled) finish({ items: null });
    }, 400);

    void (async () => {
      try {
        const instance = await getMsalInstance(session.clientId, oneDriveRedirectUri());
        const account = await accountForSession(instance, session);
        const token = await initialPickerToken(instance, account, session);
        if (settled) return;
        if (popup.closed) { finish({ items: null }); return; }
        const options = buildOneDrivePickerConfig({
          origin: window.location.origin,
          channelId,
        });
        const query = new URLSearchParams({ filePicker: JSON.stringify(options), locale: "en-us" });
        const url = `${session.pickerUrl}?${query}`;
        const doc = popup.document;
        const form = doc.createElement("form");
        form.setAttribute("action", url);
        form.setAttribute("method", "POST");
        const tokenInput = doc.createElement("input");
        tokenInput.setAttribute("type", "hidden");
        tokenInput.setAttribute("name", "access_token");
        tokenInput.setAttribute("value", token);
        form.appendChild(tokenInput);
        (doc.body ?? doc.documentElement).appendChild(form);
        form.submit();
      } catch (error) {
        finish({ error: classifyOneDriveError(error) });
      }
    })();
  });
}
