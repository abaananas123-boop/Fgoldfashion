# Security Summary

**Reviewed Files**: 31
**Issues Resolved**: 21

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Pre-Auth Upload Memory Buffering | `server.ts` | 1392 | `POST /api/media/upload` buffered incoming payload chunks up to `500 MB` before Firebase Admin and Admin Unlock token verification finished, allowing unauthenticated requests to consume server memory. | High | Fixed | Required bearer/unlock headers and media metadata validation up front, paused stream reading (`req.pause()`) until admin verification passes, and enforced a strict `2 MB` single-shot payload limit. |
| IPv6 Bracket & Redirect Gaps in Outbound URL Filtering | `server.ts` | 2940, 3049, 4125 | `isSafeExternalLogoUrl` and `isValidPushEndpointUrl` did not strip brackets on IPv6 literals (such as `[::1]` or `[::ffff:127.0.0.1]`), and outbound `fetch` calls followed HTTP redirects by default. | Medium | Fixed | Added unified `isSafeExternalHttpUrl` blocking bracketed IPv6, IPv4-mapped IPv6, numeric/hex IP literals, `.localhost`, and embedded credentials, and set `redirect: 'error'` on outbound logo and webhook fetches. |
| Rate-Limit Header Spoofing & Unbounded Buckets | `server.ts` | 573, 1131, 1610 | Per-IP rate limiters read the leftmost client-supplied `X-Forwarded-For` value directly and never pruned expired entries under traffic spikes. | Medium | Fixed | Enabled `trust proxy: 1` with `getTrustedClientIp(req)` for rate-limit keys and added automatic expired-entry pruning when rate-limit maps grow large. |
| Product Tampering in Database Rules | `firestore.rules` | 674 | Any unauthenticated visitor could update `stockQuantity` and `updatedAt` on `/products/{productId}`, allowing attackers to wipe all store inventory to zero. | High | Fixed | Removed the non-admin `allow update` branch so only the verified store administrator (`isAdmin()`) can create, update, or delete products. |
| Exposed Admin Email in Client Code & Defaults | `src/firebase.ts`, `src/data/defaultSiteConfig.ts`, `src/App.tsx`, `src/utils/adminSecurity.ts` | 30, 218, 482, 118 | The store administrator's personal Google email was hardcoded in the browser JavaScript bundle, sign-in hint, public footer defaults, and error messages. | High | Fixed | Removed the personal admin email from client code, defaults, and `.env.example`; switched client admin detection to server-side token verification via `/api/auth/admin-check` and configured `ADMIN_EMAIL` server-side. |
| Orphaned Order Tracking Writes | `firestore.rules`, `src/App.tsx` | 759, 2359 | Non-admin callers could create arbitrary `/orderTracking/{orderId}` records without creating a matching `/orders/{orderId}` record in the same batch. | High | Fixed | Added an atomic `existsAfter(/databases/$(database)/documents/orders/$(orderId))` check to non-admin `/orderTracking` creation and normalized order IDs identically across both collections. |
| Unauthenticated Order Notification Relay & Spoofing | `server.ts` | 4061 | `POST /api/orders/whatsapp-notify` lacked rate limiting, trusted client-supplied `storeWhatsappNumber`, did not verify that the order existed in Firestore, and called `WHATSAPP_WEBHOOK_URL` without host validation. | High | Fixed | Added per-IP rate limiting (15 requests per 15 minutes), ignored client-supplied recipient numbers in favor of server environment/Firestore config, verified `/orderTracking/{orderId}` existence in Firestore first, and enforced external URL safety + request timeouts. |
| Unreachable Payment Amount Check & Shared Signing Key | `server.ts` | 1659, 1918 | `Math.max(1, ...)` ran before checking `expectedAmountPkr <= 0`, allowing zero/negative payloads to bypass rejection; payment verification also reused the admin unlock HMAC key. | Medium | Fixed | Validated `Number.isFinite(rawExpectedAmount) && rawExpectedAmount > 0 && rawExpectedAmount <= 10_000_000` before rounding, and separated `PAYMENT_HMAC_SECRET` from `ADMIN_UNLOCK_HMAC_SECRET`. |
| Chunked Upload Size Bypass | `server.ts` | 1371 | Chunk uploads validated offset and single-chunk size separately, allowing `offset + chunkBytes` or cumulative `receivedBytes` to exceed `MAX_MEDIA_BYTES`. | Medium | Fixed | Added strict `offset + chunkBytes > MAX_MEDIA_BYTES` and `session.receivedBytes + chunkBytes > MAX_MEDIA_BYTES` guards on stream chunks and before writing. |
| Directory Prefix Matching Without Separator | `server.ts` | 3022, 3043 | Path confinement checks in `resolveLogoSourceBuffer` compared `startsWith(dir)` without `+ path.sep`, allowing sibling-directory prefix collisions. | Medium | Fixed | Enforced `+ path.sep` directory boundary checks for `uploadsDir`, `publicDir`, and `srcAssetsDir`. |
| Unsanitized External & Media `href` Links | `src/utils/social.ts`, `src/components/Footer.tsx`, `src/components/Hero.tsx`, `src/components/CartDrawer.tsx`, `src/components/FrontPageEditor.tsx`, `src/components/ImagePreviewProvider.tsx`, `src/components/ResilientImage.tsx` | 115, 643, 934, 1592, 1688, 257, 491 | Dynamic URLs from settings, social accounts, grounded search sources, and media previews were passed directly into `<a href>` without blocking `javascript:` or `data:text/html` schemes. | Medium | Fixed | Added `sanitizeSafeHttpUrl` and `sanitizeSafeMediaHref` helpers and applied them across all dynamic link renders. |
| PII in Client Error Telemetry & Sign-Out Storage | `src/firebase.ts`, `src/App.tsx` | 156, 1657 | Firestore error logs printed raw `auth.currentUser.email` and provider emails, and cached order data in `localStorage` persisted after sign-out. | Low | Fixed | Redacted user email PII from `handleFirestoreError` logs/errors and cleared cached order storage during `handleSignOut`. |
| Missing HTTP Security Headers | `server.ts` | 1137 | Express responses exposed `X-Powered-By` and omitted `X-Content-Type-Options` and `Referrer-Policy` headers. | Low | Fixed | Disabled `x-powered-by` and added `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` while preserving iframe preview compatibility. |
| Admin Password Override Fallthrough | `server.ts` | 1072, 6086, 6785 | When `ADMIN_ACCESS_PASSWORD` environment override did not match, password verification fell back to the stored vault password hash; password updates also persisted even when env override remained active. | High | Fixed | Stopped fallthrough once `ADMIN_ACCESS_PASSWORD` is configured (must match directly) and blocked vault password changes while env override is active (`409 env_password_override_active`). |
| Role Binding Missing on Admin Unlock Tokens | `server.ts` | 1115, 8051 | HMAC-signed unlock tokens bound `uid` and `email` but did not re-check the caller's live server role on every guarded route, and `/lock` or password resets did not clear cached identity verifications. | High | Fixed | Bound `expectedRole` inside `verifyAdminUnlockToken` across all upload, media, TikTok, security, team, short-link, and push routes, and cleared verification caches on password changes and locks. |
| Request Host Header Spoofing | `server.ts` | 1208 | WebAuthn relying-party/origin resolution, OAuth redirect URI calculation, Web Manifest links, and `.well-known/web-app-origin-association` trusted arbitrary `Host`, `X-Forwarded-Host`, and `Origin` headers. | Medium | Fixed | Added `isTrustedAppHostname`, `resolveValidatedRequestOrigin`, and `resolveWebAuthnContext` allowlists enforcing HTTPS on non-local hosts and falling back to safe server origins for untrusted headers. |
| Unauthenticated Short-Link Cache Poisoning | `server.ts` | 5637 | `POST /api/short-links/shorten` allowed anonymous visitors to write arbitrary `customAlias` and `targetPath` entries into server memory and disk cache without rate limiting. | Medium | Fixed | Added per-IP rate limiting, bounded cache entries to `500`, and required verified unlocked admin permission (`managePush` or `manageSettings`) before registering any custom alias or non-standard path. |
| Rate Limiting & Cache Bounds on Security/Upload Routes | `server.ts` | 362, 3380, 4430, 5827 | Security setup, password change, and WebAuthn registration endpoints lacked brute-force throttling, active upload sessions / video processing jobs were unbounded, and OAuth/token caches lacked periodic pruning. | Medium | Fixed | Added per-IP rate limiting on `/setup`, `/change-password`, and `/webauthn/register-verify`, capped active upload sessions (`20`) and video jobs (`3`), enforced strict `/^[a-z0-9-]+$/i` chunk session IDs and `MAX_MEDIA_BYTES`, and pruned caches periodically. |
| Residual Admin Emails & Role Checks in Client UI | `src/components/AdminTeamPasswordsPanel.tsx`, `src/utils/shortLinks.ts`, `src/utils/adminSecurity.ts` | 224, 181, 556 | Personal admin/catalog emails appeared in client-side checks for team management, deletion fallback, and short-link saving. | Medium | Fixed | Replaced all hardcoded personal emails in `src/` with server-verified roles (`owner`), server-returned `deactivated` flags, and `verifyAdminAccessOnServer` checks. |
| Protocol-Relative Open Redirect & Popup PostMessage Wildcard | `src/utils/social.ts`, `src/App.tsx`, `server.ts` | 256, 4135, 5114 | `normalizeSiteLinkUrl` and `navigateSiteLink` accepted protocol-relative `//domain` URLs, and TikTok OAuth callback posted messages with wildcard `'*'` target origin and unescaped message text. | Medium | Fixed | Blocked `//` protocol-relative paths, validated external targets via `sanitizeSafeHttpUrl` before `window.location.assign`, HTML-escaped popup errors, and targeted the validated origin in `postMessage`. |
| Database Validation Bounds, SVG Data URIs, and Tombstone Deletion | `firestore.rules` | 494, 619, 715, 743, 1140 | Orders lacked numeric upper bounds, public media/review/profile URLs permitted `data:image/svg` payloads or malformed emails, and the built-in catalog manager tombstone document could be deleted. | Medium | Fixed | Added upper bounds on order totals/shipping, blocked `data:image/svg` across review/public-media/profile schemas, validated customer email syntax, and barred deletion of the disabled catalog admin tombstone record. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Store Settings & Catalog Integrity | `firestore.rules` | Writes to `/products`, `/settings/siteConfig`, `/settings/hero3dShowcase`, `/settings/heroHighlightSlider`, `/mediaLibrary`, and `/publicMedia` require `isAdmin()` (`google.com` provider, verified email, matching administrator account), strict key allowlists (`hasAll`/`hasOnly`), field bounds, and `request.time` timestamps. |
| Admin Two-Factor Lock | `server.ts`, `src/utils/adminSecurity.ts` | Admin uploads, media management, and push broadcasts require both a valid Firebase Google ID token (`verifyAdminBearerToken`) and an HMAC-signed biometric WebAuthn / scrypt-hashed password unlock token (`verifyAdminUnlockToken`) held strictly in tab memory. |
| API Keys & Secrets | `server.ts`, `.env.example` | `GEMINI_API_KEY`, `WHATSAPP_CLOUD_ACCESS_TOKEN`, `CALLMEBOT_API_KEY`, `VAPID_PRIVATE_KEY`, `SESSION_SECRET`, `PAYMENT_HMAC_SECRET`, and `ADMIN_ACCESS_PASSWORD` are read strictly from server `process.env` and never bundled into client JS. |
| Customer Order & Profile Isolation | `firestore.rules` | `/orders` and `/customerProfiles` reads are strictly scoped to the owning signed-in `uid` or the store administrator; `/subscribers` and `/restockRequests` PII reads/lists are admin-only. |
| Dependency Audit Note | `package.json`, `bun.lock` | `bun audit` reported transitive advisories only in indirect dependencies (`@grpc/grpc-js` inside the Firebase client SDK, `cross-spawn`/`glob`/`minimatch` inside ESLint/Vite PWA build tooling, and `websocket-driver` inside dev/WS helpers). None are directly reachable from untrusted request handlers or browser DOM inputs. |

---

## PoC Verification

### Pre-Auth Upload Stream Buffering Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Request Body Buffering / Resource Exhaustion |
| Impact | High |
| Affected File | `server.ts:1392-1455` |
| Test Scenario | Unauthenticated caller sends `POST /api/media/upload` with an invalid bearer token and a multi-megabyte request body. |

#### How It Was Fixed
Added synchronous header, unlock-token, media-type, and `Content-Length` checks before touching the stream, paused request reading (`req.pause()`) while Firebase Admin verification completes, and capped single-shot uploads at `2 MB`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `POST /api/media/upload` (`server.ts:1392`). | Checks `Authorization: Bearer ...`, `X-Admin-Unlock-Token`, and `resolveUploadMediaMeta` |
| 2 | If `Content-Length > 2 MB`, rejects immediately (`413`). Otherwise calls `req.pause()` before `await verifyAdminBearerToken(...)`. | Zero unverified payload bytes are buffered into Node memory |
| 3 | `verifyAdminBearerToken` rejects the invalid token (`401`). | **Blocked before reading body (`401 Unauthorized`)** |

#### Conclusion
**Fix Verified** - Only verified, unlocked store administrators can stream upload payloads to the server, and oversized single-shot requests are rejected immediately.

### IPv6 & HTTP Redirect Outbound URL Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Private-Network / Redirect Outbound Request Bypass |
| Impact | Medium |
| Affected File | `server.ts:2940-3056, 3561, 4125` |
| Test Scenario | A push subscription or external logo URL specifies `https://[::1]/hook`, `https://[::ffff:127.0.0.1]/hook`, or a public URL returning a `302` redirect to an internal address. |

#### How It Was Fixed
Unified outbound URL validation in `isSafeExternalHttpUrl` (stripping IPv6 square brackets, blocking IPv4-mapped IPv6, numeric/hex IP literals, `.localhost`, and credentials) and set `redirect: 'error'` on outbound logo and webhook `fetch` calls.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Candidate URL `https://[::1]/hook` is passed to `isSafeExternalHttpUrl`. | `parsed.hostname` (`'[::1]'`) is normalized by stripping `[` and `]` -> `'::1'` |
| 2 | `isPrivateOrDisallowedHost('::1')` matches loopback address `'::1'`. | Returns `false` (`400 invalid_push_subscription`) |
| 3 | External URLs that pass validation and later attempt a `302` redirect during `fetch(..., { redirect: 'error' })`. | **Aborted before following redirect** |

#### Conclusion
**Fix Verified** - Bracketed IPv6 loopback/internal addresses, obfuscated IP literals, and redirect hops to private hosts are blocked across push, PWA icon, and webhook flows.


### Unauthenticated Product Stock Manipulation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authorization on Database Update |
| Impact | High |
| Affected File | `firestore.rules:674` |
| Test Scenario | Unauthenticated attacker sends `updateDoc(doc(db, 'products', 'prod-1'), { stockQuantity: 0, updatedAt: serverTimestamp() })` via Firestore REST API. |

#### How It Was Fixed
Removed the non-admin `stockQuantity` partial-update clause from `/products/{productId}` so all creates, updates, and deletes require `isAdmin()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Update request arrives at `/databases/{database}/documents/products/prod-1` with `request.auth == null`. | Enters product rule matcher |
| 2 | `firestore.rules:674` evaluates `isAdmin() && isValidId(productId) && isValidProduct(incoming()) && incoming().id == existing().id`. | `isAdmin()` checks `isSignedIn()` -> `false` |
| 3 | Firestore rejects the write before touching document data. | **Blocked (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Neither anonymous visitors nor signed-in customers can alter product stock, prices, or catalog entries.

### Admin Identity & Credential Exposure in Client Code
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Admin Metadata Exposure |
| Impact | High |
| Affected File | `src/firebase.ts:45`, `server.ts:2146` |
| Test Scenario | Unauthenticated visitor inspects the compiled client JavaScript bundle or public footer looking for the store administrator's login email or client-side admin bypasses. |

#### How It Was Fixed
Removed the administrator's email from `src/` and `.env.example`, moved admin identity checks behind `GET /api/auth/admin-check` (which verifies the signed-in Google Firebase ID token on the server), and enforced the same account restriction inside `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Attacker searches `src/` and default storefront JSON-LD/footer data for the administrator email. | No personal email exists in client source or defaults |
| 2 | Attacker signs in with a non-admin Google account and calls `GET /api/auth/admin-check` (or manipulates client React state). | `verifyFirebaseUserIdentity` at `server.ts:371` evaluates email match -> `isAdmin: false` |
| 3 | Attacker attempts an admin API call (`/api/admin/security/status`) or Firestore write (`/settings/siteConfig`). | Rejected at `server.ts:394` (`403 admin_only_upload`) and `firestore.rules:683` (`PERMISSION_DENIED`) |

#### Conclusion
**Fix Verified** - The administrator's login identity is hidden from the client bundle and cannot be forged from browser state.

### WhatsApp Order Notification Spoofing & Open Relay
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Notification Relay & Recipient Tampering |
| Impact | High |
| Affected File | `server.ts:3772-3825` |
| Test Scenario | External script sends `POST /api/orders/whatsapp-notify` with a fake order number `FG-FAKE99` and attacker-chosen `storeWhatsappNumber`. |

#### How It Was Fixed
Added per-IP rate limiting, removed trust in client-supplied `storeWhatsappNumber`, required Firestore verification of the order in `/orderTracking/{orderNumber}`, and validated outbound webhook URLs against local/private network hosts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/orders/whatsapp-notify` arrives with `order.orderNumber = "FG-FAKE99"` and `storeWhatsappNumber = "923000000000"`. | Enters rate limiter (`server.ts:3774`) |
| 2 | Handler calls `verifyOrderTrackingExistsInFirestore("FG-FAKE99")` at `server.ts:3803`, querying `/orderTracking/FG-FAKE99`. | Document does not exist (`resp.ok === false`) |
| 3 | Handler immediately returns HTTP `403 { ok: false, reason: "unverified_order" }`; `storeWhatsappNumber` in the request body is never read. | **Blocked (`403 Forbidden`)** |

#### Conclusion
**Fix Verified** - Attackers cannot spam arbitrary phone numbers or dispatch unverified order alerts through the notification endpoint.

### Unsafe Dynamic URL Scheme Injection (`href` Sinks)
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link Scheme Handling |
| Impact | Medium |
| Affected File | `src/utils/social.ts:115-149`, `src/components/Footer.tsx:643,680` |
| Test Scenario | A link field contains `javascript:alert(document.cookie)` or `data:text/html,<script>alert(1)</script>`. |

#### How It Was Fixed
Added `sanitizeSafeHttpUrl` (allowing only `http:` / `https:` URLs parsed by `new URL()`) and `sanitizeSafeMediaHref` (blocking `javascript:`, `vbscript:`, `data:text/*`, and `data:image/svg+xml`) and wrapped dynamic `<a href>` bindings across storefront components.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `javascript:alert(document.cookie)` is passed into `sanitizeSafeHttpUrl` or `sanitizeSafeMediaHref`. | Enters sanitizer (`src/utils/social.ts:115`) |
| 2 | `parsed.protocol` is `'javascript:'` (not `'http:'` or `'https:'`), and media sanitizer matches `lower.startsWith('javascript:')`. | Returns `""` (empty string) |
| 3 | Component checks truthiness before rendering `<a href={...}>` and omits the unsafe anchor from the DOM. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Script-scheme URLs cannot be rendered as clickable links anywhere in the storefront.

### Admin Password Override & Role-Bound Unlock Enforcement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Authentication Bypass & Privilege Downgrade Prevention |
| Impact | High |
| Affected File | `server.ts:1072-1155, 6086, 6785` |
| Test Scenario | An attacker knows an older vault password while `ADMIN_ACCESS_PASSWORD` is configured, or attempts to reuse a prior unlock token after role/password changes. |

#### How It Was Fixed
Removed the fallback branch in `verifyAdminPasswordAgainstVault` whenever `ADMIN_ACCESS_PASSWORD` is configured, blocked `/change-password` and owner password resets while the override is active (`409`), bound `expectedRole` inside `verifyAdminUnlockToken`, and cleared server identity caches on lock or password update.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Login hits `verifyAdminPasswordAgainstVault` (`server.ts:1072`) when `ADMIN_ACCESS_PASSWORD` is set. | Evaluates `crypto.timingSafeEqual` against `envOverride` and immediately returns `false` on mismatch without checking `vault.passwordHash` |
| 2 | Guarded admin routes invoke `verifyAdminUnlockToken(..., authCheck.uid, authCheck.email, authCheck.role)`. | Re-checks live role claim match in addition to HMAC signature, expiration, UID, and email |
| 3 | Account locks or password resets call `invalidateAdminAuthCachesForEmail`. | Stale cached authorization entries are evicted immediately |

#### Conclusion
**Fix Verified** - Server password overrides cannot be bypassed via older vault hashes, and unlock tokens stay strictly bound to the current verified role.

### Host Header Spoofing & Unauthenticated Short-Link Poisoning
#### Summary
| Field | Value |
|---|---|
| Issue Type | Spoofed Origin Headers & Unauthenticated Cache Mutation |
| Impact | Medium |
| Affected File | `server.ts:1208-1275, 5637-5735` |
| Test Scenario | Attacker sends `Host: evil.com` / `X-Forwarded-Host: evil.com` to manifest/association endpoints, or posts `customAlias: "hijack"` to `/api/short-links/shorten` without admin sign-in. |

#### How It Was Fixed
Introduced `isTrustedAppHostname` and `resolveValidatedRequestOrigin` to reject untrusted `Host` / `X-Forwarded-Host` values, and gated custom short-link alias registration behind rate limiting plus verified admin unlock tokens.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /.well-known/web-app-origin-association` or `/manifest.webmanifest` inspects `X-Forwarded-Host` / `Host` via `resolveValidatedRequestOrigin`. | Rejects `evil.com` as untrusted and falls back to configured safe app origin |
| 2 | Anonymous caller posts `{ customAlias: "hijack", targetPath: "/?x=1" }` to `POST /api/short-links/shorten` (`server.ts:5637`). | Enters custom-alias admin gate and calls `verifyAdminBearerToken` |
| 3 | Request lacks a valid administrator token and unlock header. | **Blocked (`401 Unauthorized`) before modifying memory or disk cache** |

#### Conclusion
**Fix Verified** - Untrusted host headers cannot poison manifests or origin associations, and only unlocked admins with settings/push permission can register custom short links.

### Protocol-Relative Navigation & Database Rule Hardening
#### Summary
| Field | Value |
|---|---|
| Issue Type | Open Redirect Navigation & Database Schema Validation |
| Impact | Medium |
| Affected File | `src/utils/social.ts:256`, `src/App.tsx:4135`, `firestore.rules:494, 619, 715, 743, 1140` |
| Test Scenario | A link target uses `//evil.com`, or a Firestore client writes `data:image/svg+xml` or extreme negative/oversized order values. |

#### How It Was Fixed
Rejected leading `//` in `normalizeSiteLinkUrl` and `navigateSiteLink`, routed navigation targets through `sanitizeSafeHttpUrl`, removed remaining hardcoded admin emails from client helpers, added numeric ceilings and SVG data-URI blocks in `firestore.rules`, and barred deletion of the disabled catalog admin record.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `normalizeSiteLinkUrl("//evil.com")` runs (`src/utils/social.ts:256`). | Matches `trimmed.startsWith('//')` and returns safe `#catalog` fallback |
| 2 | `navigateSiteLink` checks `trimmed.startsWith('/') && !trimmed.startsWith('//')`, then validates external links with `sanitizeSafeHttpUrl`. | Untrusted schemes and protocol-relative strings never reach `window.location.assign` |
| 3 | Firestore write containing `data:image/svg+xml` or order totals above ceiling enters `firestore.rules`. | **Rejected (`PERMISSION_DENIED`) before persistence** |

#### Conclusion
**Fix Verified** - Client navigation cannot be hijacked via protocol-relative redirects, no hardcoded admin emails remain in browser code, and deployed Firestore rules enforce strict payload bounds.

