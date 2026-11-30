# 0008. Single admin password and a JWT session cookie

- **Status**: Accepted
- **Date**: 2026-11-30

## Context
The system is operated by one administrator. User accounts, roles, password reset and a user table would be large additions with little value for this scope. The check has to work in the Next.js middleware, which runs on the Edge runtime.

## Decision
Login compares the submitted password with `ADMIN_PASSWORD` in constant time (`checkPassword` in `apps/web/src/lib/auth.ts`). On success the server sets an HS256 JWT (`pim_session`, signed with `SESSION_SECRET`, at least 32 characters, valid 7 days) in an HttpOnly, SameSite=Lax cookie. The `Secure` flag is set in production unless `INSECURE_COOKIES=1` (`apps/web/src/app/login/actions.ts`). `apps/web/src/middleware.ts` verifies the token on every route except login and static assets, using `jose`, which works on the Edge runtime.

## Consequences
- No user table and no multi-user features; every logged-in person is the admin.
- Authorization lives only in the middleware. Server actions and `/api/export` do not check the session themselves; this is a recorded follow-up (defence in depth).
- There is no login rate limiting. Rotating `SESSION_SECRET` logs everyone out.
- The password and secret live in `.env`, which must never be committed or zipped.
