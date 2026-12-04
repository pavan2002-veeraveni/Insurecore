export const API_PREFIX = '/api/v1';

export const API_ENDPOINTS = {
  AUTH: {
    REGISTER: `${API_PREFIX}/auth/register`,
    LOGIN: `${API_PREFIX}/auth/login`,
    REFRESH: `${API_PREFIX}/auth/refresh`,
    LOGOUT: `${API_PREFIX}/auth/logout`,
    FORGOT_PASSWORD: `${API_PREFIX}/auth/forgot-password`,
    RESET_PASSWORD: `${API_PREFIX}/auth/reset-password`,
    ME: `${API_PREFIX}/auth/me`,
  },
  PRODUCTS: `${API_PREFIX}/products`,
  COVERAGES: `${API_PREFIX}/coverages`,
  CUSTOMERS: `${API_PREFIX}/customers`,
  AGENTS: `${API_PREFIX}/agents`,
  QUOTES: `${API_PREFIX}/quotes`,
  UNDERWRITING: `${API_PREFIX}/underwriting/applications`,
  POLICIES: `${API_PREFIX}/policies`,
  CLAIMS: `${API_PREFIX}/claims`,
  SETTLEMENTS: `${API_PREFIX}/settlements`,
  PAYMENTS: `${API_PREFIX}/payments`,
  ANALYTICS: `${API_PREFIX}/analytics`,
  NOTIFICATIONS: `${API_PREFIX}/notifications`,
  AUDIT_LOGS: `${API_PREFIX}/audit-logs`,
  USERS: `${API_PREFIX}/users`,
} as const;
