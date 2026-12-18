// Package config reads settings from environment variables.
// Locally they come from api/.env (see .env.example); on AWS from the SAM template.
package config

import (
	"fmt"
	"os"
	"strings"
)

// Config holds runtime settings.
type Config struct {
	Port           string   // HTTP port (Lambda Web Adapter forwards to it)
	Env            string   // "local", "dev" or "prod"
	AllowedOrigins []string // CORS origins allowed to call the API
	StoreBackend   string   // "memory" or "dynamodb"
	TableName      string   // DynamoDB table name
	Region         string   // AWS region

	AuthMode string // "dev" (local only) or "apigw"

	SiteURL      string // website origin, used for the payment return URL
	PublicAPIURL string // this API's public https URL, used as the payment webhook URL

	PaymentsMode        string // "off", "fake" (local only) or "cashfree"
	CashfreeEnv         string // "sandbox" or "production"
	CashfreeAppID       string
	CashfreeSecretKey   string
	CashfreeAppIDParam  string // SSM parameter names, read at start-up when the values above are empty
	CashfreeSecretParam string
	CashfreeAPIVersion  string

	AIModelID string // Bedrock model / inference profile id; empty = assistant off
	AIRegion  string

	ImagesBucket  string
	ImagesBaseURL string
}

// Load reads the environment with sensible local defaults.
func Load() Config {
	env := get("APP_ENV", "local")
	local := env == "local"
	origins := split(get("ALLOWED_ORIGINS", "http://localhost:3000"))
	site := ""
	if len(origins) > 0 {
		site = origins[0]
	}
	region := get("AWS_REGION", "ap-south-1")
	return Config{
		Port:           get("PORT", "8080"),
		Env:            env,
		AllowedOrigins: origins,
		StoreBackend:   get("STORE_BACKEND", "memory"),
		TableName:      get("TABLE_NAME", "cakeshop-dev"),
		Region:         region,

		AuthMode: get("AUTH_MODE", pick(local, "dev", "apigw")),

		SiteURL:      get("SITE_URL", site),
		PublicAPIURL: get("PUBLIC_API_URL", ""),

		PaymentsMode:        get("PAYMENTS_MODE", pick(local, "fake", "off")),
		CashfreeEnv:         get("CASHFREE_ENV", "sandbox"),
		CashfreeAppID:       get("CASHFREE_APP_ID", ""),
		CashfreeSecretKey:   get("CASHFREE_SECRET_KEY", ""),
		CashfreeAppIDParam:  get("CASHFREE_APP_ID_PARAM", ""),
		CashfreeSecretParam: get("CASHFREE_SECRET_KEY_PARAM", ""),
		CashfreeAPIVersion:  get("CASHFREE_API_VERSION", "2023-08-01"),

		AIModelID: get("AI_MODEL_ID", ""),
		AIRegion:  get("AI_REGION", region),

		ImagesBucket:  get("IMAGES_BUCKET", ""),
		ImagesBaseURL: get("IMAGES_BASE_URL", ""),
	}
}

// Validate refuses settings that would be unsafe. Dev logins and fake payments must
// never run on AWS, where anyone could use them.
func (c Config) Validate() error {
	local := c.Env == "local"
	switch c.AuthMode {
	case "apigw":
	case "dev":
		if !local {
			return fmt.Errorf("AUTH_MODE=dev is only allowed with APP_ENV=local")
		}
	default:
		return fmt.Errorf("AUTH_MODE must be dev or apigw")
	}
	switch c.PaymentsMode {
	case "off":
	case "fake":
		if !local {
			return fmt.Errorf("PAYMENTS_MODE=fake is only allowed with APP_ENV=local")
		}
	case "cashfree":
		if c.CashfreeEnv != "sandbox" && c.CashfreeEnv != "production" {
			return fmt.Errorf("CASHFREE_ENV must be sandbox or production")
		}
		if c.CashfreeEnv == "production" && c.Env != "prod" {
			return fmt.Errorf("CASHFREE_ENV=production is only allowed with APP_ENV=prod")
		}
		if (c.CashfreeAppID == "" && c.CashfreeAppIDParam == "") || (c.CashfreeSecretKey == "" && c.CashfreeSecretParam == "") {
			return fmt.Errorf("PAYMENTS_MODE=cashfree needs CASHFREE_APP_ID(_PARAM) and CASHFREE_SECRET_KEY(_PARAM)")
		}
	default:
		return fmt.Errorf("PAYMENTS_MODE must be off, fake or cashfree")
	}
	if c.StoreBackend != "memory" && c.StoreBackend != "dynamodb" {
		return fmt.Errorf("STORE_BACKEND must be memory or dynamodb")
	}
	return nil
}

func pick(cond bool, a, b string) string {
	if cond {
		return a
	}
	return b
}

func get(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return def
}

func split(s string) []string {
	parts := strings.Split(s, ",")
	out := parts[:0]
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
