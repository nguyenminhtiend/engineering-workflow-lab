# Hono health API

[TIE-14](https://linear.app/tien-nguyen-engineer/issue/TIE-14/add-a-hono-health-endpoint) · Feature

## Approved plan

- Add `apps/api` as a strict TypeScript workspace package with Hono as its only runtime dependency. Configure it as the public `engineering-workflow-lab-api` Cloudflare Worker.
- Serve `GET /api/health` with status `200`, an `application/json` content type, and body `{"status":"ok"}`. Unmatched routes such as `GET /api/missing` return `404`.
- Run typecheck and build for both workspace apps in PR CI. Keep the React app at `/` on `engineering-workflow-lab`.
- Deploy the API in its own GitHub Actions workflow on pushes to `master`, including the first PR merge. The two deployment workflows each build and deploy their own Worker and use the repository's Cloudflare credentials.

## Local verification

From the repository root, run the same checks as PR CI.

```sh
pnpm install --frozen-lockfile
pnpm tokens:check
pnpm lint
pnpm typecheck
pnpm test:workflow
pnpm build
```

Run `pnpm --dir apps/api dev` and send `GET /api/health` and `GET /api/missing` to the URL it prints. Check both statuses and the health response's content type and body. Run `pnpm dev` and open `/` on the web dev server to confirm the React welcome page renders.

Dry-run the API deployment against the build output.

```sh
pnpm --dir apps/api exec cf deploy --prebuilt --mode production --dry-run
```

## After merge

Check the **Deploy API** GitHub Actions run for the new Worker's public `workers.dev` URL. Repeat both API checks on that URL and open `/` on the existing web Worker's public URL to confirm the React app loads.
