/** Default server. Paid plans can use https://direct.tik.tools instead. */
export const DEFAULT_BASE_URL = 'https://api.tik.tools';

/**
 * Server base URL from the option, then the TIKTOOL_BASE_URL environment
 * variable, then the default. Accepts https, http, wss or ws (a bare host means
 * https) and returns the http(s) form without a trailing slash, so one setting
 * covers both REST and WebSocket.
 */
export function resolveBaseUrl(baseUrl?: string): string {
  const env = typeof process !== 'undefined' ? process.env?.TIKTOOL_BASE_URL : undefined;
  let url = (baseUrl || env || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  if (!/^[a-z]+:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/^ws(s?):\/\//i, 'http$1://');
}

/** WebSocket form of a base URL returned by {@link resolveBaseUrl}. */
export function toWsUrl(baseUrl: string): string {
  return baseUrl.replace(/^http(s?):\/\//i, 'ws$1://');
}
