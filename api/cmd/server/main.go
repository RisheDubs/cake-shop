// Command server runs the Cake Shop API.
//
// Locally: go run ./cmd/server, then open http://localhost:8080/v1/cakes
// (in-memory data, dev logins, fake payments; no AWS needed).
//
// On AWS the same binary runs inside Lambda behind API Gateway, using the
// AWS Lambda Web Adapter layer (see infra/template.yaml). No code changes.
// The api and chat Lambdas both run this binary; API Gateway decides which routes reach which.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/bedrockruntime"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/ssm"

	"cakeshop/api/internal/auth"
	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/httpapi"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/payments"
	"cakeshop/api/internal/platform/config"
	"cakeshop/api/internal/platform/images"
	"cakeshop/api/internal/store"
)

// repo is everything the store implements.
type repo interface {
	cakes.Repository
	orders.Repository
	payments.EventStore
	chat.History
}

func main() {
	cfg := config.Load()
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("env", cfg.Env))
	if err := cfg.Validate(); err != nil {
		slog.Error("bad configuration", "err", err)
		os.Exit(1)
	}

	ctx := context.Background()
	var awsCfg *aws.Config
	needAWS := cfg.StoreBackend == "dynamodb" || cfg.AIModelID != "" || cfg.ImagesBucket != "" ||
		cfg.CashfreeAppIDParam != "" || cfg.CashfreeSecretParam != ""
	if needAWS {
		c, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(cfg.Region),
			awsconfig.WithHTTPClient(&http.Client{Timeout: 20 * time.Second}))
		if err != nil {
			slog.Error("aws config", "err", err)
			os.Exit(1)
		}
		awsCfg = &c
	}

	// Storage: in-memory locally, DynamoDB on AWS. Same interfaces.
	var r repo
	if cfg.StoreBackend == "dynamodb" {
		r = store.NewDynamo(dynamodb.NewFromConfig(*awsCfg), cfg.TableName)
	} else {
		r = store.NewMemory(store.SeedCakes())
	}

	cakeSvc := cakes.NewService(r)
	orderSvc := orders.NewService(r, cakeSvc, orders.DefaultSettings())

	gateway, err := buildGateway(ctx, cfg, awsCfg)
	if err != nil {
		slog.Error("payments", "err", err)
		os.Exit(1)
	}

	var assistant *chat.Assistant
	if cfg.AIModelID != "" {
		br := bedrockruntime.NewFromConfig(*awsCfg, func(o *bedrockruntime.Options) { o.Region = cfg.AIRegion })
		assistant = chat.NewAssistant(br, cfg.AIModelID, cakeSvc, orderSvc, r)
	}

	var uploader images.Uploader
	if cfg.ImagesBucket != "" {
		uploader = images.S3{
			Presigner: s3.NewPresignClient(s3.NewFromConfig(*awsCfg)),
			Bucket:    cfg.ImagesBucket,
			BaseURL:   cfg.ImagesBaseURL,
		}
	}

	handler := httpapi.NewRouter(httpapi.Deps{
		Cakes:          cakeSvc,
		Orders:         orderSvc,
		Payments:       gateway,
		PaymentEvents:  r,
		Assistant:      assistant,
		Images:         uploader,
		AuthMode:       auth.Mode(cfg.AuthMode),
		AllowedOrigins: cfg.AllowedOrigins,
		SiteURL:        cfg.SiteURL,
		PublicAPIURL:   cfg.PublicAPIURL,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		slog.Info("api listening", "port", cfg.Port, "store", cfg.StoreBackend, "auth", cfg.AuthMode,
			"payments", cfg.PaymentsMode, "ai", cfg.AIModelID != "", "images", cfg.ImagesBucket != "")
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server stopped", "err", err)
			os.Exit(1)
		}
	}()

	// Graceful shutdown on Ctrl+C (local) or SIGTERM (Lambda/containers).
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	slog.Info("api stopped")
}

func buildGateway(ctx context.Context, cfg config.Config, awsCfg *aws.Config) (payments.Gateway, error) {
	switch cfg.PaymentsMode {
	case "fake":
		return payments.Fake{}, nil
	case "cashfree":
		appID, secret := cfg.CashfreeAppID, cfg.CashfreeSecretKey
		if appID == "" || secret == "" {
			client := ssm.NewFromConfig(*awsCfg)
			var err error
			if appID == "" {
				if appID, err = param(ctx, client, cfg.CashfreeAppIDParam); err != nil {
					return nil, err
				}
			}
			if secret == "" {
				if secret, err = param(ctx, client, cfg.CashfreeSecretParam); err != nil {
					return nil, err
				}
			}
		}
		return payments.NewCashfree(appID, secret, cfg.CashfreeEnv, cfg.CashfreeAPIVersion), nil
	}
	return nil, nil
}

// param reads a SecureString from SSM Parameter Store (once, at cold start).
func param(ctx context.Context, c *ssm.Client, name string) (string, error) {
	out, err := c.GetParameter(ctx, &ssm.GetParameterInput{Name: aws.String(name), WithDecryption: aws.Bool(true)})
	if err != nil {
		return "", fmt.Errorf("read SSM parameter %s: %w", name, err)
	}
	return aws.ToString(out.Parameter.Value), nil
}
