import { MAX_IMPORT_BYTES, IMPORT_EXTENSIONS, fileTypeHint } from "./importFormats";
import { CloudImportError } from "./cloudImport";

export type DropboxChooserFile = {
  id: string;
  name: string;
  link: string;
  bytes: number;
  isDir?: boolean;
};

export type DropboxSelectionItem = {
  id: string;
  name: string;
  size: number;
  link: string;
};

export type DropboxChooserOptions = {
  success: (files: DropboxChooserFile[]) => void;
  cancel?: () => void;
  linkType: "direct";
  multiselect: boolean;
  folderselect: boolean;
  extensions: string[];
  sizeLimit: number;
};

export type DropboxChooserApi = {
  choose: (options: DropboxChooserOptions) => void;
  isBrowserSupported?: () => boolean;
};

declare global {
  interface Window {
    Dropbox?: DropboxChooserApi;
  }
}

const SCRIPT_ID = "dropboxjs";
const SCRIPT_URL = "https://www.dropbox.com/static/api/2/dropins.js";
const SCRIPT_TIMEOUT_MS = 12_000;
const APP_KEY_PATTERN = /^[A-Za-z0-9_-]{4,128}$/;
const LINK_HOSTS = ["dropbox.com", "dropboxusercontent.com"];

let loadedKey = "";
let loadingKey = "";
let loading: Promise<DropboxChooserApi> | null = null;

export function dropboxChooserOptions(
  success: DropboxChooserOptions["success"],
  cancel: DropboxChooserOptions["cancel"],
): DropboxChooserOptions {
  return {
    success,
    cancel,
    linkType: "direct",
    multiselect: true,
    folderselect: false,
    extensions: [...IMPORT_EXTENSIONS],
    sizeLimit: MAX_IMPORT_BYTES,
  };
}

function validDropboxLink(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (!LINK_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) return null;
    return value;
  } catch {
    return null;
  }
}

export function parseDropboxChooserFiles(files: unknown): DropboxSelectionItem[] {
  if (!Array.isArray(files)) throw new CloudImportError("picker_failed", "Dropbox returned an invalid selection.");
  const items: DropboxSelectionItem[] = [];
  const seen = new Set<string>();
  for (const raw of files) {
    if (!raw || typeof raw !== "object") continue;
    const file = raw as Partial<DropboxChooserFile>;
    if (file.isDir === true) continue;
    if (typeof file.id !== "string" || !file.id || typeof file.name !== "string" || !file.name.trim()) continue;
    const bytes = typeof file.bytes === "number" && Number.isFinite(file.bytes) ? file.bytes : -1;
    if (bytes < 0 || bytes > MAX_IMPORT_BYTES) continue;
    if (fileTypeHint(file.name) === "unknown") continue;
    const link = validDropboxLink(file.link);
    if (!link) continue;
    if (seen.has(file.id)) continue;
    seen.add(file.id);
    items.push({ id: file.id, name: file.name, size: bytes, link });
  }
  if (!items.length) throw new CloudImportError("no_supported_files", "No supported Dropbox files were selected.");
  return items;
}

export function loadDropboxChooser(appKey: string, timeoutMs = SCRIPT_TIMEOUT_MS): Promise<DropboxChooserApi> {
  if (!APP_KEY_PATTERN.test(appKey)) {
    return Promise.reject(new CloudImportError("provider_not_configured", "Dropbox isn't configured."));
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new CloudImportError("unsupported_browser", "Dropbox file chooser requires a browser."));
  }
  if (loadedKey === appKey && window.Dropbox?.choose) return Promise.resolve(window.Dropbox);
  if (loading && loadingKey === appKey) return loading;
  loadedKey = appKey;
  loadingKey = appKey;

  const promise = new Promise<DropboxChooserApi>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing && existing.dataset.appKey !== appKey) existing.remove();
    const script = existing && existing.dataset.appKey === appKey ? existing : document.createElement("script");
    const succeed = () => {
      if (window.Dropbox?.choose) {
        script.dataset.loaded = "true";
        finish(() => resolve(window.Dropbox!));
      } else {
        finish(() => reject(new CloudImportError("provider_unavailable", "Dropbox file chooser is unavailable.")));
      }
    };
    const fail = () => {
      script.remove();
      finish(() => reject(new CloudImportError("provider_unavailable", "Dropbox file chooser couldn't load.")));
    };
    if (script.dataset.loaded === "true" && window.Dropbox?.choose) {
      succeed();
      return;
    }
    timer = setTimeout(() => {
      finish(() => reject(new CloudImportError("provider_unavailable", "Dropbox file chooser didn't load. Try again.")));
    }, timeoutMs);
    script.addEventListener("load", succeed, { once: true });
    script.addEventListener("error", fail, { once: true });
    if (script !== existing) {
      script.id = SCRIPT_ID;
      script.src = SCRIPT_URL;
      script.dataset.appKey = appKey;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.referrerPolicy = "no-referrer";
      document.head.appendChild(script);
    } else if (window.Dropbox?.choose) {
      succeed();
    }
  });
  loading = promise;
  void promise.finally(() => { if (loading === promise) loading = null; }).catch(() => undefined);
  return promise;
}

export function chooseDropboxFiles(api: DropboxChooserApi): Promise<DropboxSelectionItem[] | null> {
  if (typeof api.isBrowserSupported === "function" && !api.isBrowserSupported()) {
    return Promise.reject(new CloudImportError("unsupported_browser", "Dropbox file chooser isn't supported in this browser."));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    let popupBlocked = false;
    const originalOpen = typeof window === "undefined" ? undefined : window.open;
    if (originalOpen) {
      window.open = function patchedOpen(this: Window, ...args: Parameters<typeof window.open>) {
        const opened = originalOpen.apply(this, args);
        if (!opened) popupBlocked = true;
        return opened;
      } as typeof window.open;
    }
    try {
      api.choose(dropboxChooserOptions(
        (files) => finish(() => {
          try { resolve(parseDropboxChooserFiles(files)); }
          catch (error) { reject(error); }
        }),
        () => finish(() => resolve(null)),
      ));
    } catch {
      finish(() => reject(new CloudImportError("picker_failed", "Couldn't open Dropbox file chooser. Allow popups and try again.")));
    } finally {
      if (originalOpen) window.open = originalOpen;
    }
    if (popupBlocked) {
      finish(() => reject(new CloudImportError("popup_blocked", "Allow popups for FreeReader and try again.")));
    }
  });
}
