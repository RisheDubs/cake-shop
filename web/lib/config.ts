// All runtime configuration comes from NEXT_PUBLIC_* env vars, inlined at build time.
// Document every variable in .env.example and README.md.

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/+$/, "");

export type AuthMode = "dev" | "cognito";
export const AUTH_MODE: AuthMode = process.env.NEXT_PUBLIC_AUTH_MODE === "cognito" ? "cognito" : "dev";

export const COGNITO_USER_POOL_ID = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || "";
export const COGNITO_CLIENT_ID = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || "";
export const COGNITO_REGION = "ap-south-1";

export const SHOP_NAME = process.env.NEXT_PUBLIC_SHOP_NAME || "The Cake Shop";
export const SHOP_CITY = "Bengaluru";
