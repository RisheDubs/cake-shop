# Infrastructure

Everything on AWS is defined as code in `template.yaml` (AWS SAM). Nothing is clicked together by hand except the
one-time setup below.

**Region:** Asia Pacific (Mumbai) `ap-south-1`, closest to the client in Bangalore. See
[ADR 0006](../docs/architecture/adr/0006-region-and-account.md).

## What the stack creates

| Resource | Purpose |
|---|---|
| DynamoDB `cakeshop-<stage>` | Single table: cakes, orders (GSI1 by customer, GSI2 by delivery day), slot days, payment events, chat history (TTL) |
| Cognito user pool + `admin` group | Customer logins; the shop owner is in `admin` |
| HTTP API + JWT authorizer | Public: menu, slots, chat, payment webhook. Token: orders, `/v1/me`. Admin: `/v1/admin/*` (group checked in Go). CORS answered by API Gateway |
| `ApiFunction` (Go, arm64) | Everything except chat. Reads Cashfree keys from SSM at cold start |
| `ChatFunction` (same Go binary) | `POST /v1/chat` only, 30 s timeout, Bedrock permission, throttled to 2 req/s (burst 5) |
| S3 images bucket + CloudFront (OAC) | Cake photos. Bucket is private; owner uploads with pre-signed URLs |
| CloudWatch alarms | Errors on both functions |

## Accounts

| Account | What it is | Region |
|---|---|---|
| Main (management) account | Your existing account. Owns the AWS Organization, Identity Center and the bill. | any |
| `cakeshop-dev` | Member account only for this project. All dev resources. | `ap-south-1` |
| `cakeshop-prod` | Client-owned account, created or handed over in Sprint 12. | `ap-south-1` |

## Deploy checklist (dev)

Do these in order. Each step says how to check it worked.

### 1. Log in

```bash
aws configure sso                 # first time only: profile name cakeshop-dev, region ap-south-1
export AWS_PROFILE=cakeshop-dev   # PowerShell: $env:AWS_PROFILE = "cakeshop-dev"
aws sso login
aws sts get-caller-identity       # Account must be the cakeshop-dev ID
```

### 2. Lambda Web Adapter layer

Open https://github.com/awslabs/aws-lambda-web-adapter, section "Lambda functions packaged as Zip", and copy the
**ARM64** layer ARN, with `ap-south-1` as the region:
`arn:aws:lambda:ap-south-1:753240598075:layer:LambdaAdapterLayerArm64:<latest version>`.

### 3. (Optional now) Cashfree sandbox keys in SSM

Only if you deploy with `PaymentsMode=cashfree`. Use **sandbox** keys from the Cashfree merchant dashboard
(Developers > API keys, test mode). Never paste keys into chat or commit them.

```bash
aws ssm put-parameter --name /cakeshop/dev/cashfree/app-id     --type SecureString --value '<sandbox app id>'
aws ssm put-parameter --name /cakeshop/dev/cashfree/secret-key --type SecureString --value '<sandbox secret key>'
```

### 4. (Optional now) Bedrock model access for "Ask the baker"

Bedrock console (ap-south-1) > Model access: enable the model you want, then use its id as `AiModelId`.
ADR 0007: Nova works today; Claude Haiku (`global.anthropic.claude-haiku-5-5`, or the India-only Haiku 4.5 profile)
once access is granted. Empty `AiModelId` = assistant offline, everything else still works.

### 5. Deploy, option A (recommended): GitHub Actions

`sam build` uses the Makefile in `api/`, which needs `make` and a Unix shell, so it does not run in plain Windows
PowerShell. Let GitHub's Linux runners do it:

1. Create the deploy role once (no build needed):
   ```bash
   aws cloudformation deploy --region ap-south-1 --stack-name cakeshop-github-oidc \
     --template-file infra/github-oidc.yaml --capabilities CAPABILITY_NAMED_IAM
   aws cloudformation describe-stacks --stack-name cakeshop-github-oidc \
     --query "Stacks[0].Outputs" --output table
   ```
   If the account already has a GitHub OIDC provider, add
   `--parameter-overrides ExistingOidcProviderArn=<its arn>`.
2. GitHub > cake-shop > Settings > Secrets and variables > Actions > **Variables**:

   | Variable | Value |
   |---|---|
   | `AWS_DEPLOY_ROLE_ARN` | `DeployRoleArn` output from step 1 |
   | `LAMBDA_ADAPTER_LAYER_ARN` | from step 2 |
   | `ALLOWED_ORIGINS` | `http://localhost:3000` for now; later `https://develop.<id>.amplifyapp.com,http://localhost:3000` (**site first**: it is the payment return URL) |
   | `PAYMENTS_MODE` | `off` or `cashfree` (after step 3) |
   | `AI_MODEL_ID` | empty, or the model id from step 4 |
3. Push to `develop` (or re-run the latest `api-ci` workflow on `develop`). The `deploy-dev` job builds, deploys and
   smoke-tests `/health` and `/v1/cakes`.

### 5. Deploy, option B: from this PC through WSL (Ubuntu is installed)

```bash
# inside WSL, once: install Go, AWS CLI v2 and SAM CLI for Linux, then `aws configure sso`
cd "/mnt/c/Users/<you>/Downloads/Job search/cake-shop/infra"
sam build
sam deploy --config-env dev --parameter-overrides \
  "Stage=dev LambdaAdapterLayerArn=<arn> AllowedOrigins=http://localhost:3000 PaymentsMode=off AiModelId="
```

### 6. Load the menu

```bash
cd api
go run ./cmd/seed -table cakeshop-dev                 # sample menu
go run ./cmd/seed -table cakeshop-dev -file menu.json # the client's real menu (validated first; -dry-run to only check)
```

Check: `curl <ApiUrl>/v1/cakes` lists the cakes.

### 7. Make yourself the shop owner

Sign up on the website (or in the Cognito console), confirm the email code, then:

```bash
aws cognito-idp admin-add-user-to-group --user-pool-id <UserPoolId> --username <your email> --group-name admin
```

Sign out and in again (the group is read from a fresh token). `/v1/me` should say `"isAdmin": true`.

### 8. Cashfree webhook (if `PaymentsMode=cashfree`)

Cashfree dashboard (test mode) > Developers > Webhooks: add the stack output `PaymentWebhookUrl`
(`<ApiUrl>/v1/webhooks/payments`) for payment events, API version **2023-08-01**. Test card / UPI details are in
Cashfree's sandbox docs. After paying, the order page should flip to "paid" within seconds.

### 9. Website on Amplify

Amplify console > New app > GitHub `cake-shop`, branch `develop`, monorepo app root `web` (the repo's
`web/amplify.yml` holds the build). Environment variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | stack output `ApiUrl` |
| `NEXT_PUBLIC_AUTH_MODE` | `cognito` |
| `NEXT_PUBLIC_COGNITO_USER_POOL_ID` | stack output `UserPoolId` |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | stack output `UserPoolClientId` |

Then put the Amplify URL **first** in `ALLOWED_ORIGINS` and redeploy the stack (CORS, photo uploads and the payment
return URL all use it).

## Every session

```bash
export AWS_PROFILE=cakeshop-dev
aws sso login
aws sts get-caller-identity     # Account must be the cakeshop-dev ID
```

## Region notes

- Everything runs in `ap-south-1` **except** the SSL certificate for a CloudFront custom domain, which AWS requires in
  `us-east-1`. So never block other regions with an organization policy.
- Claude on Bedrock from Mumbai: Haiku 4.5 can run inside India; Haiku 5.5 only through the global cross-region
  profile. See ADR 0007.

## Stacks

| Stack | Branch | Account | Who uses it |
|---|---|---|---|
| `cakeshop-github-oidc` | — | `cakeshop-dev` | Lets GitHub Actions deploy |
| `cakeshop-dev` | `develop` | `cakeshop-dev` | You, testing |
| `cakeshop-prod` | `main` | client's account | The client's customers |
