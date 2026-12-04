export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'InsureCore Core Platform API',
    version: '1.0.0',
    description:
      'Digital Insurance Policy, Underwriting & Claims Management Platform REST API with RBAC, ACID transactions, idempotent claims & settlements, and immutable audit logging.',
  },
  servers: [{ url: '/api/v1', description: 'InsureCore API v1' }],
  components: {
    securitySchemes: {
      BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ BearerAuth: [] }],
  paths: {
    '/auth/register': { post: { tags: ['Auth'], summary: 'Register policyholder account', security: [] } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Authenticate and receive JWT + refresh token', security: [] } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate refresh token with reuse detection', security: [] } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke active session' } },
    '/products': {
      get: { tags: ['Products'], summary: 'List active insurance products', security: [] },
      post: { tags: ['Products'], summary: 'Create insurance product (Admin)' },
    },
    '/quotes': {
      post: { tags: ['Quotes'], summary: 'Calculate and create insurance quote via FastAPI Decimal engine' },
      get: { tags: ['Quotes'], summary: 'List quotes scoped by role/ownership' },
    },
    '/quotes/{id}/submit': { post: { tags: ['Quotes'], summary: 'Submit quote for underwriting review' } },
    '/underwriting/applications': { get: { tags: ['Underwriting'], summary: 'List underwriting queue' } },
    '/underwriting/applications/{id}/decisions': {
      post: { tags: ['Underwriting'], summary: 'Record underwriting decision (Underwriter)' },
    },
    '/policies/issue': { post: { tags: ['Policies'], summary: 'Issue policy transactionally from approved quote' } },
    '/policies/{id}/endorsements': { post: { tags: ['Policies'], summary: 'Request policy endorsement' } },
    '/policies/{id}/renewals': { post: { tags: ['Policies'], summary: 'Renew policy' } },
    '/claims': {
      post: { tags: ['Claims'], summary: 'Submit claim (supports Idempotency-Key)' },
      get: { tags: ['Claims'], summary: 'List claims scoped by role/ownership' },
    },
    '/claims/{id}/evidence': { post: { tags: ['Claims'], summary: 'Upload validated claim evidence file' } },
    '/claims/{id}/assess': { post: { tags: ['Claims'], summary: 'Record claim assessment' } },
    '/claims/{id}/decisions': { post: { tags: ['Claims'], summary: 'Transition/decide claim (row-locked & idempotent)' } },
    '/claims/{id}/appeals': { post: { tags: ['Claims'], summary: 'Submit appeal on rejected claim' } },
    '/settlements': {
      get: { tags: ['Settlements'], summary: 'List settlements' },
      post: { tags: ['Settlements'], summary: 'Initiate unique settlement for approved claim' },
    },
    '/settlements/{id}/process': {
      post: { tags: ['Settlements'], summary: 'Execute sandbox payout with Idempotency-Key' },
    },
    '/integrations/webhooks/payment': {
      post: { tags: ['Integrations'], summary: 'HMAC-verified idempotent sandbox payment webhook', security: [] },
    },
    '/analytics/claims': { get: { tags: ['Analytics'], summary: 'Claims analytics summary (advisory only)' } },
    '/audit-logs': { get: { tags: ['Audit'], summary: 'Query immutable audit trail (Admin)' } },
  },
};
