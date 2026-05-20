const trimTrailingSlashes = (value: string) => value.replace(/\/+$/, "");

const API_OVERRIDE_KEY = "dfx_api_base_url";
const WS_OVERRIDE_KEY = "dfx_ws_base_url";

function normalizeRuntimeUrl(value: string | null, allowedProtocols: string[]) {
  const trimmed = value?.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    return allowedProtocols.includes(parsed.protocol) ? trimTrailingSlashes(parsed.toString()) : "";
  } catch {
    return "";
  }
}

function getRuntimeEndpointOverrides() {
  if (typeof window === "undefined") {
    return { apiBaseUrl: "", wsBaseUrl: "" };
  }

  const params = new URLSearchParams(window.location.search);
  const apiFromQuery = normalizeRuntimeUrl(
    params.get("api") || params.get("apiBaseUrl") || params.get("backend"),
    ["http:", "https:"]
  );
  const wsFromQuery = normalizeRuntimeUrl(
    params.get("ws") || params.get("wsBaseUrl") || params.get("websocket"),
    ["ws:", "wss:"]
  );

  if (apiFromQuery) {
    window.localStorage.setItem(API_OVERRIDE_KEY, apiFromQuery);
  }
  if (wsFromQuery) {
    window.localStorage.setItem(WS_OVERRIDE_KEY, wsFromQuery);
  }

  return {
    apiBaseUrl: apiFromQuery || normalizeRuntimeUrl(window.localStorage.getItem(API_OVERRIDE_KEY), ["http:", "https:"]),
    wsBaseUrl: wsFromQuery || normalizeRuntimeUrl(window.localStorage.getItem(WS_OVERRIDE_KEY), ["ws:", "wss:"]),
  };
}

const env = import.meta.env;
const runtimeOverrides = getRuntimeEndpointOverrides();
const configuredApiBaseUrl = runtimeOverrides.apiBaseUrl || env.VITE_API_BASE_URL?.trim();

export const API_BASE_URL = trimTrailingSlashes(
  configuredApiBaseUrl || (env.DEV ? "http://127.0.0.1:8000" : "")
);

export const WS_BASE_URL = trimTrailingSlashes(
  runtimeOverrides.wsBaseUrl || env.VITE_WS_BASE_URL?.trim() || (API_BASE_URL ? API_BASE_URL.replace(/^http/i, "ws") : "")
);

export const HAS_BACKEND_ENDPOINT = Boolean(API_BASE_URL);
export const HAS_WEBSOCKET_ENDPOINT = Boolean(WS_BASE_URL);

export function apiUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export function wsUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return WS_BASE_URL ? `${WS_BASE_URL}${normalizedPath}` : normalizedPath;
}
