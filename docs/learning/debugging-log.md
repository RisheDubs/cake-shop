# Debugging log (MVP sprint)

Things that went wrong while building the MVP, what they meant, and how I fixed them. When I was stuck I asked
Claude to explain the error, then made the fix myself. Each one links to the fix commit on `feature/mvp-backend`.

## 1. One index, two jobs (data model)

**What happened:** the data model put the order item in `GSI1` twice: `CUST#<sub>` for "my orders" and
`DAY#<date>` for the owner's day view.

**Why:** an item has one value per attribute, so `GSI1PK` can't be both. One of the two queries would never work.

**Fix:** added `GSI2` (`GSI2PK = DAY#<date>`, `GSI2SK = <slot>#<createdAt>#<id>`) for the day view. The table
wasn't deployed yet, so it cost nothing. Commit: `feat(infra): chat Lambda, CloudFront ... GSI2`.

**Lesson:** list the access patterns first, then check every index key is a single value per item.

## 2. Error matched by its message text

**What happened:** the HTTP layer turned a bad quantity into a 400 by checking
`err.Error() == "quantity must be between 1 and 20"`.

**Why it's bad:** reword the message and it silently becomes a 500.

**Fix:** `Quote` wraps `cakes.ErrInvalid` and the handler uses `errors.Is`, like every other error. Commit:
`refactor(api): typed error for bad quantity`.

**Lesson:** compare errors with `errors.Is` against a sentinel, never by string.

## 3. Circular dependency in the SAM template

**What happened:** I gave `ApiFunction` an env var `PUBLIC_API_URL: !Sub https://${HttpApi}...` so it could send
Cashfree a webhook URL.

**Why:** SAM generates the HTTP API's definition from the functions' ARNs, so the API already depends on the
function. The env var made the function depend on the API too, and CloudFormation rejects the loop
("Circular dependency between resources").

**Fix:** removed the env var. The webhook URL goes into the Cashfree dashboard (stack output `PaymentWebhookUrl`).
Commit: `fix(infra): circular dependency between ApiFunction and HttpApi`.

**Lesson:** a function can't reference the API that its own events create.

## 4. cfn-lint W3011

**Error:** `W3011: Both 'UpdateReplacePolicy' and 'DeletionPolicy' are needed to protect resource from deletion`
from `sam validate --lint`.

**Why:** `DeletionPolicy: Retain` only covers deleting the stack. If a change replaces the bucket, the old one
(and the photos) would still be deleted.

**Fix:** added `UpdateReplacePolicy: Retain`. Commit: `fix(infra): cfn-lint W3011 on ImagesBucket`.

## 5. CORS preflight vs the JWT authorizer

**What happened:** routes like `POST /v1/orders` need a Cognito token. Before that request, the browser sends an
`OPTIONS` preflight with no token.

**Why:** API Gateway would run the authorizer on the preflight, answer 401, and the browser would block the real
request. My Go CORS middleware never got the chance to answer.

**Fix:** `CorsConfiguration` on the HTTP API, so API Gateway answers preflights itself, before the authorizer. Also
added the missing `/v1/me` route (`/v1/me/{proxy+}` doesn't match `/v1/me`). Commit: `fix(infra): CORS preflight
blocked by the JWT authorizer`.

**Lesson:** with an authorizer on a route, let API Gateway handle CORS.

## 6. `sam build` on Windows

**Errors:** `sam build` needs `make` (the template uses `BuildMethod: makefile`), and there is no `make` or Docker
on my PC. In Git Bash, `sam: command not found`: only PowerShell has `sam.cmd` on its PATH.

**Fix:** build and deploy in GitHub Actions (Linux) with an OIDC role, so no AWS keys are stored anywhere
(`infra/github-oidc.yaml` and the `deploy-dev` job). WSL Ubuntu is the local fallback. Commit:
`ci: deploy dev from GitHub Actions`.

## 7. gofmt on Windows

**What happened:** `gofmt -l .` listed lots of files.

**Why:** most were only CRLF line endings, which Windows adds. That's harmless, because `.gitattributes`
(`eol=lf`) stores LF in git. Three files really were missing their final newline, which the CI format check
rejects.

**Fix:** `gofmt -w .`. Commit: `style(api): gofmt - missing final newline`.

## 8. Return URL 404 on the static site

**What happened:** after payment, Cashfree sends the customer to `return_url`, which the API built as
`<site>/order?id=...`.

**Why:** the website is a static export with `trailingSlash: true`, so the page is `/order/index.html`.
`next dev` redirects, which hid the bug, but static hosting would 404 without a rewrite.

**Fix:** the API returns `<site>/order/?id=...`. Commit: `fix: payment return URL 404s on the static site`.

## 9. `missing ',' before newline in composite literal`

**What happened:** while making fix 8, I wrote the trailing comment before the comma:
`ReturnURL: base + "/order/?id=" + o.ID // comment,`

**Why:** in Go everything after `//` is a comment, so the comma was inside it and the struct literal lost its
comma.

**Fix:** `ReturnURL: base + "/order/?id=" + o.ID, // comment`.

## 10. Testing the AI without AWS on this PC

**What happened:** `The config profile (cakeshop-dev) could not be found`. This PC has no AWS profile, so I
couldn't call Bedrock locally.

**Fix for now:** the chat loop is tested with a fake model (`chat/assistant_test.go`): tool calls, real prices,
`<thinking>` stripped, one retry on `ModelErrorException`, then a fallback reply. The first live test happens after
the dev deploy, with `AiModelId` set.

## Expected, not bugs

- Browser 404s for `/images/*.jpg`: the sample menu points at photos that don't exist yet. The site falls back to
  SVG cakes. Real photos go in `web/public/images/` or are uploaded from the owner dashboard (S3 + CloudFront).
- `CRLF will be replaced by LF` warnings from git: `.gitattributes` doing its job.
