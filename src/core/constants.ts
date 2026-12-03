export const DEFAULT_REQUEST_ID_HEADER = "x-request-id";
export const DEFAULT_MAX_BODY_SIZE = 16 * 1024;
export const DEFAULT_REDACTION_VALUE = "[REDACTED]";

export const DEFAULT_SENSITIVE_FIELDS = [
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "authorization",
  "authentication",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "secret",
  "apiKey",
  "api-key",
  "x-api-key",
  "x-auth-token",
  "x-access-token",
  "x-refresh-token",
  "x-client-secret",
  "x-session-token",
  "x-csrf-token",
  "clientSecret",
] as const;
