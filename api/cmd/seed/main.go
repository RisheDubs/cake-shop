// Command seed loads the cake menu into DynamoDB.
//
//	go run ./cmd/seed -table cakeshop-dev                      # the sample menu in store/seed.go
//	go run ./cmd/seed -table cakeshop-dev -file menu.json      # the client's real menu
//	go run ./cmd/seed -file menu.json -dry-run                 # only validate the file
//
// menu.json is a JSON array of cakes in the API's cake shape (see docs/architecture/api-contract.md).
// Prices are integer paise. Every cake is validated before anything is written.
// Uses your AWS profile/region (AWS_PROFILE=cakeshop-dev, ap-south-1). Re-running overwrites cakes with
// the same id and leaves other cakes untouched.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"

	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/store"
)

func main() {
	table := flag.String("table", "cakeshop-dev", "DynamoDB table name")
	region := flag.String("region", "ap-south-1", "AWS region")
	file := flag.String("file", "", "JSON file with an array of cakes (default: built-in sample menu)")
	dry := flag.Bool("dry-run", false, "validate only, write nothing")
	flag.Parse()

	menu := store.SeedCakes()
	if *file != "" {
		b, err := os.ReadFile(*file)
		if err != nil {
			fail("read %s: %v", *file, err)
		}
		menu = nil
		if err := json.Unmarshal(b, &menu); err != nil {
			fail("parse %s: %v", *file, err)
		}
	}

	// Validate everything first through the same rules the admin API uses.
	mem := cakes.NewService(store.NewMemory(nil))
	valid := make([]cakes.Cake, 0, len(menu))
	seen := map[string]bool{}
	for i, c := range menu {
		saved, err := mem.Save(c.ID, c)
		if err != nil {
			fail("cake #%d (%q): %v", i+1, c.ID, err)
		}
		if seen[saved.ID] {
			fail("cake id %q appears twice", saved.ID)
		}
		seen[saved.ID] = true
		valid = append(valid, saved)
	}
	fmt.Printf("%d cakes valid\n", len(valid))
	if *dry {
		return
	}

	cfg, err := config.LoadDefaultConfig(context.Background(), config.WithRegion(*region))
	if err != nil {
		fail("aws config: %v", err)
	}
	db := store.NewDynamo(dynamodb.NewFromConfig(cfg), *table)
	for _, c := range valid {
		if err := db.SaveCake(c); err != nil {
			fail("save %s: %v", c.ID, err)
		}
		fmt.Printf("  saved %-24s %d sizes, available=%v\n", c.ID, len(c.Sizes), c.Available)
	}
	fmt.Printf("done: %d cakes in %s\n", len(valid), *table)
}

func fail(format string, a ...any) {
	fmt.Fprintf(os.Stderr, "seed: "+format+"\n", a...)
	os.Exit(1)
}
