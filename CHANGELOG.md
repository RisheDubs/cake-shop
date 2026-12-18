# Changelog

Format: [Keep a Changelog](https://keepachangelog.com). Versions follow semver.

## [Unreleased]

### Changed
- Payment gateway: Cashfree Payments (ADR 0008)
- Localised for a Bangalore client: prices in INR (paise), Diwali occasion, Indian payment gateways, English-first assistant
- Region Mumbai `ap-south-1` in a dedicated `cakeshop-dev` AWS account (ADR 0006); SAM profile, region and `project=cakeshop` tags in `samconfig.toml`

### Added
- Backend MVP (S2–S7 core): DynamoDB store (+ GSI2 for the owner's day view) and seed command; delivery slots with capacity, blocked days and lead time; orders with server-side pricing, atomic slot booking and a state machine; Cognito identity from the API Gateway JWT authorizer and an `admin` group; owner endpoints (menu, photos via pre-signed S3 + CloudFront, day orders, status, slots); Cashfree sandbox checkout + signed, idempotent webhook (fake gateway for local demos); "Ask the baker" chat on Bedrock with tools, history (30-day TTL), guardrails and `<thinking>` stripping
- SAM: chat Lambda, CloudFront for photos, API Gateway CORS, chat throttling; GitHub OIDC deploy role template and `deploy-dev` CI job
- Architecture blueprint v1, data model, API contract, ADRs 0001–0005
- Go API skeleton: health, cake catalogue, server-side quotes, tests
- SAM template (DynamoDB, S3, Cognito, HTTP API, Lambda), CI workflow
- Solo Scrumban process, sprint plan, backlog import script
