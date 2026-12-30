# LinkedIn Official API Capabilities & Tier Matrix

Before implementing any LinkedIn endpoint, the platform maps official LinkedIn Developer Portal products and OAuth 2.0 scopes into a runtime **Capability Detection Layer**.

| Capability | Official Product / Scope | Availability | App Behavior When Unavailable |
| :--- | :--- | :--- | :--- |
| Member Sign-In & Profile | **Sign In with LinkedIn (OIDC)**: `openid`, `profile`, `email` | Self-Serve (Immediate) | Local account auth + Demo LinkedIn profile mode |
| Publish Text & Multi-Image Posts | **Share on LinkedIn**: `w_member_social` (`/rest/posts`, `/rest/images`) | Self-Serve (Immediate) | Explicit Demo/Sandbox publishing simulator (clearly badged `SIMULATED`, never marked as real LinkedIn post) |
| Read Historical Personal Posts & Feed | **Member Social Read**: `r_member_social` | Restricted / Closed | CSV/JSON LinkedIn Data Archive import + manual post paste importer |
| Read/Reply Comments & Mentions | **Community Management API** / `r_member_social` | Approval-Gated / Org-focused | Prepared AI comment/reply + one-click Copy + direct "Open Post on LinkedIn" link |
| Personal Creator Post Analytics | `r_member_postAnalytics` | Restricted / Partner-Gated | Manual analytics update + CSV import + clear separation of `Actual` vs `Estimated` |

## Versioning & Protocol Headers
- `Linkedin-Version: 202601` (configurable via `LINKEDIN_API_VERSION`)
- `X-Restli-Protocol-Version: 2.0.0`
- Token expiry: Standard LinkedIn access tokens expire after 60 days; refresh/expiry timestamps are tracked in `LinkedInAccounts` with proactive UI warnings.
