# ADR 0005: The JWT Travels in an HttpOnly Cookie, and CSRF Rests on SameSite Plus a Required Header

## Status
Accepted

## Context
`POST /authenticate` returned the JWT in the response body. The frontend persisted it to
`localStorage` and rebuilt an `Authorization: Bearer` header from it on every request. Any script
running on the page can read `localStorage`. One XSS flaw, a compromised dependency or an injected
third-party script was enough to steal a token that stays valid for 24 hours (issue #78).

Moving the token into an `HttpOnly` cookie closes that hole, but creates another. A browser attaches
cookies to requests on its own, including requests that another site starts. Both services had
`csrf.disable()` in their security configuration. That was safe only while the sole credential was a
header that a browser never sends by itself, and it had to be revisited deliberately, not inherited.

Two CSRF defences were considered:

1. **Spring Security's synchronizer tokens.** A readable `XSRF-TOKEN` cookie, echoed back in a
   header on every write.
2. **`SameSite` plus a required custom header.** The browser withholds the cookie from cross-site
   requests, and every cookie-authenticated write must carry a header that only the app's own scripts
   send.

## Decision

### The cookie
`user-service` sets the JWT in a cookie named `splitz_token` and no longer puts it in any response
body. Its attributes:

- **`HttpOnly`**: no script can read the token, which is the purpose of the change.
- **`Secure`**: the cookie is only sent over HTTPS. Chromium and Firefox make an exception for
  `http://localhost`, so local development and the E2E suite keep the flag on.
  `AUTH_COOKIE_SECURE=false` relaxes it for a plain-HTTP origin whose browser still refuses
  `Secure` cookies: Safari has done so even on `localhost`, and every browser does for a LAN
  address.
- **`SameSite=Strict`**: the browser does not attach the cookie to any request another site
  starts. `Strict` costs nothing here: the SPA's HTML needs no authentication, and every call that
  does need it comes from the SPA's own origin.
- **`Path=/`**, with no `Domain`: the cookie stays with the host that set it and reaches both services
  when the frontend proxies them under one origin (`/api/user`, `/api/expense`).
- **`Max-Age`** equal to the token's lifetime (`jwt.expiration`), so the browser drops the cookie
  when the token expires.

`AuthCookie` in `common-security` builds the cookie and reads it back. Login, logout and
`JwtRequestFilter` all go through it, so the name and attributes cannot drift apart.

`POST /logout` (user-service) expires the cookie, because script cannot delete an `HttpOnly` cookie.
It is public, so an expired or tampered cookie can still be cleared. It only clears a cookie the
request actually carries. A cross-site form post never carries the `Strict` cookie, so it cannot log
anyone out.

A wrong password on `/authenticate` returns **401**. Before this change it surfaced as a 500.

### Reading the token
`JwtRequestFilter` takes the token from `Authorization: Bearer` when that header is present, and from
the cookie otherwise. The bearer header stays for non-browser clients: the E2E suite's API helpers,
CLI use, and expense-service's calls to user-service, which forward the caller's token as a bearer
token. Either way, the raw token is stored as the authentication's credentials, which is what that
forwarding reads.

### CSRF: option 2
A state-changing request (anything but `GET`, `HEAD`, `OPTIONS` and `TRACE`) that authenticates with
the cookie must carry `X-Requested-With: XMLHttpRequest`. Otherwise it is rejected with 403. Both
axios instances in the frontend send the header on every request.

- **Why it works.** An HTML form cannot set a custom header. A cross-origin script can only set one
  after a CORS preflight, and both services allow only their configured origins, never a wildcard.
  `SameSite=Strict` already keeps the cookie off requests from other sites. The header also covers
  what `SameSite` cannot: other origins on the same site (sibling subdomains, or another port on
  `localhost`), and browsers that ignore `SameSite`.
- **Exact value.** The value must be exactly `XMLHttpRequest`. Some Android WebViews have sent
  `X-Requested-With: <app package>` on every request, forms included.
- **Bearer requests are exempt.** A browser never attaches a bearer header by itself, so such a
  request cannot be forged cross-site. Other `Authorization` schemes get no exemption, because
  browsers can replay cached Basic credentials on their own.
- **Why the filter enforces it.** The rule lives in `JwtRequestFilter`, the code that honours the
  cookie, not in each service's `SecurityConfig`. No service can accept the cookie without also
  enforcing the rule.
- **Why not synchronizer tokens.** Spring's tokens would need exemptions for bearer requests and
  public endpoints in both services. Without them, every bearer-authenticated write in the
  integration suites would start failing. Each service would also mint its own `XSRF-TOKEN` behind the
  shared proxy origin, and the frontend would have to fetch a token before its first write. The
  header check gives the same protection with none of that state. `csrf.disable()` therefore stays,
  with a comment pointing here.

## Consequences
- **XSS can no longer steal the token.** A script on the page can still act as the user while the
  page is open. It cannot take the token away and reuse it elsewhere for the rest of its life.
- **Old tokens are deleted.** Builds before this change left a live token in `localStorage` under
  `splitz-auth`. The frontend deletes that key on load.
- **The frontend no longer knows the session synchronously.** It holds no token, so on first load it
  asks `GET /users/me` whether the cookie is a live session, and shows a loader until the answer
  arrives.
- **Logout does not revoke the token.** Tokens are still stateless. Logout removes the cookie from
  the browser, but a token copied before logout stays valid until it expires. Revocation would need a
  server-side denylist or short-lived tokens with refresh, which this change does not add.
- **The frontend and the services must share a site.** `SameSite=Strict` withholds the cookie from
  cross-site requests, so the SPA and the APIs must share a registrable domain. Serving them from one
  origin behind a proxy, as in development, is simplest.
- **Clients that replay the cookie must send the header.** A non-browser client that writes using the
  cookie, such as `curl -b`, has to send `X-Requested-With: XMLHttpRequest`, or use the bearer header
  instead.
- **CORS must never allow a wildcard origin with credentials.** That restriction is now
  load-bearing for CSRF, not just for confidentiality.
- **"Remember me"** would be a per-login choice of `Max-Age` on this cookie. It is not implemented.
