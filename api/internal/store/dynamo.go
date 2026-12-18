package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
)

// DynamoAPI is the part of the DynamoDB client the store uses (easy to fake in tests).
type DynamoAPI interface {
	GetItem(context.Context, *dynamodb.GetItemInput, ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	PutItem(context.Context, *dynamodb.PutItemInput, ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error)
	DeleteItem(context.Context, *dynamodb.DeleteItemInput, ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error)
	UpdateItem(context.Context, *dynamodb.UpdateItemInput, ...func(*dynamodb.Options)) (*dynamodb.UpdateItemOutput, error)
	Query(context.Context, *dynamodb.QueryInput, ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error)
	TransactWriteItems(context.Context, *dynamodb.TransactWriteItemsInput, ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error)
}

// Dynamo implements every repository on one DynamoDB table (see docs/architecture/data-model.md).
//
// Each entity is stored as its key attributes plus a "data" attribute holding the JSON
// of the Go struct. That keeps the mapping trivial; attributes we query or condition on
// (status, booked, blocked) are also stored as top-level attributes.
type Dynamo struct {
	db    DynamoAPI
	table string
	ctx   func() context.Context
}

// NewDynamo builds the store.
func NewDynamo(db DynamoAPI, table string) *Dynamo {
	// Request timeouts come from the SDK's HTTP client (set in cmd/server) and the
	// Lambda timeout, so a plain background context is enough here.
	return &Dynamo{db: db, table: table, ctx: context.Background}
}

func s(v string) types.AttributeValue { return &types.AttributeValueMemberS{Value: v} }
func n(v int64) types.AttributeValue {
	return &types.AttributeValueMemberN{Value: strconv.FormatInt(v, 10)}
}
func key(pk, sk string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"PK": s(pk), "SK": s(sk)}
}

func str(item map[string]types.AttributeValue, name string) string {
	if v, ok := item[name].(*types.AttributeValueMemberS); ok {
		return v.Value
	}
	return ""
}

func num(item map[string]types.AttributeValue, name string) int {
	if v, ok := item[name].(*types.AttributeValueMemberN); ok {
		i, _ := strconv.Atoi(v.Value)
		return i
	}
	return 0
}

func boolean(item map[string]types.AttributeValue, name string) bool {
	if v, ok := item[name].(*types.AttributeValueMemberBOOL); ok {
		return v.Value
	}
	return false
}

func decode[T any](item map[string]types.AttributeValue) (T, error) {
	var out T
	err := json.Unmarshal([]byte(str(item, "data")), &out)
	return out, err
}

func isConditionFailed(err error) bool {
	var ccf *types.ConditionalCheckFailedException
	return errors.As(err, &ccf)
}

func isTxConditionFailed(err error) bool {
	var tce *types.TransactionCanceledException
	if !errors.As(err, &tce) {
		return false
	}
	for _, r := range tce.CancellationReasons {
		if aws.ToString(r.Code) == "ConditionalCheckFailed" {
			return true
		}
	}
	return false
}

// queryAll follows pagination.
func (d *Dynamo) queryAll(in *dynamodb.QueryInput) ([]map[string]types.AttributeValue, error) {
	var items []map[string]types.AttributeValue
	for {
		out, err := d.db.Query(d.ctx(), in)
		if err != nil {
			return nil, err
		}
		items = append(items, out.Items...)
		if len(out.LastEvaluatedKey) == 0 {
			return items, nil
		}
		in.ExclusiveStartKey = out.LastEvaluatedKey
	}
}

// ---------- cakes: PK CAKE#<id>, SK META, GSI1PK CATALOG ----------

// ListCakes returns all cakes sorted by name.
func (d *Dynamo) ListCakes() ([]cakes.Cake, error) {
	items, err := d.queryAll(&dynamodb.QueryInput{
		TableName:                 &d.table,
		IndexName:                 aws.String("GSI1"),
		KeyConditionExpression:    aws.String("GSI1PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("CATALOG")},
	})
	if err != nil {
		return nil, fmt.Errorf("list cakes: %w", err)
	}
	out := make([]cakes.Cake, 0, len(items))
	for _, it := range items {
		c, err := decode[cakes.Cake](it)
		if err != nil {
			return nil, fmt.Errorf("decode cake %s: %w", str(it, "PK"), err)
		}
		out = append(out, c)
	}
	slices.SortFunc(out, func(a, b cakes.Cake) int { return strings.Compare(a.Name, b.Name) })
	return out, nil
}

// GetCake returns one cake or cakes.ErrNotFound.
func (d *Dynamo) GetCake(id string) (cakes.Cake, error) {
	out, err := d.db.GetItem(d.ctx(), &dynamodb.GetItemInput{TableName: &d.table, Key: key("CAKE#"+id, "META")})
	if err != nil {
		return cakes.Cake{}, fmt.Errorf("get cake: %w", err)
	}
	if len(out.Item) == 0 {
		return cakes.Cake{}, cakes.ErrNotFound
	}
	return decode[cakes.Cake](out.Item)
}

// SaveCake creates or replaces a cake.
func (d *Dynamo) SaveCake(c cakes.Cake) error {
	data, err := json.Marshal(c)
	if err != nil {
		return err
	}
	item := key("CAKE#"+c.ID, "META")
	item["GSI1PK"] = s("CATALOG")
	item["GSI1SK"] = s(strings.ToLower(c.Name) + "#" + c.ID)
	item["data"] = s(string(data))
	_, err = d.db.PutItem(d.ctx(), &dynamodb.PutItemInput{TableName: &d.table, Item: item})
	return err
}

// DeleteCake removes a cake.
func (d *Dynamo) DeleteCake(id string) error {
	_, err := d.db.DeleteItem(d.ctx(), &dynamodb.DeleteItemInput{
		TableName:           &d.table,
		Key:                 key("CAKE#"+id, "META"),
		ConditionExpression: aws.String("attribute_exists(PK)"),
	})
	if isConditionFailed(err) {
		return cakes.ErrNotFound
	}
	return err
}

// ---------- orders: PK ORDER#<id>, SK META, GSI1 by customer, GSI2 by delivery day ----------

func orderItem(o orders.Order) (map[string]types.AttributeValue, error) {
	data, err := json.Marshal(o.ToStored())
	if err != nil {
		return nil, err
	}
	item := key("ORDER#"+o.ID, "META")
	item["GSI1PK"] = s("CUST#" + o.CustomerID)
	item["GSI1SK"] = s("ORDER#" + o.CreatedAt.UTC().Format(time.RFC3339Nano))
	item["GSI2PK"] = s("DAY#" + o.Delivery.Date)
	item["GSI2SK"] = s(o.Delivery.SlotID + "#" + o.CreatedAt.UTC().Format(time.RFC3339Nano) + "#" + o.ID)
	item["status"] = s(string(o.Status))
	item["data"] = s(string(data))
	return item, nil
}

func decodeOrder(it map[string]types.AttributeValue) (orders.Order, error) {
	st, err := decode[orders.Stored](it)
	if err != nil {
		return orders.Order{}, err
	}
	return orders.FromStored(st), nil
}

func slotKey(date, slotID string) map[string]types.AttributeValue {
	return key("SLOTDAY#"+date, "SLOT#"+slotID)
}

// CreateOrder writes the order and books its slot in one transaction, so two customers
// can never take the last place in the same slot.
func (d *Dynamo) CreateOrder(o orders.Order, capacity int) error {
	item, err := orderItem(o)
	if err != nil {
		return err
	}
	_, err = d.db.TransactWriteItems(d.ctx(), &dynamodb.TransactWriteItemsInput{
		TransactItems: []types.TransactWriteItem{
			{Put: &types.Put{
				TableName: &d.table, Item: item,
				ConditionExpression: aws.String("attribute_not_exists(PK)"),
			}},
			{Update: &types.Update{
				TableName:                 &d.table,
				Key:                       slotKey(o.Delivery.Date, o.Delivery.SlotID),
				UpdateExpression:          aws.String("ADD booked :one"),
				ConditionExpression:       aws.String("attribute_not_exists(booked) OR booked < :cap"),
				ExpressionAttributeValues: map[string]types.AttributeValue{":one": n(1), ":cap": n(int64(capacity))},
			}},
			{ConditionCheck: &types.ConditionCheck{
				TableName:                 &d.table,
				Key:                       key("SLOTDAY#"+o.Delivery.Date, "DAY"),
				ConditionExpression:       aws.String("attribute_not_exists(blocked) OR blocked = :f"),
				ExpressionAttributeValues: map[string]types.AttributeValue{":f": &types.AttributeValueMemberBOOL{Value: false}},
			}},
		},
	})
	if isTxConditionFailed(err) {
		return orders.ErrSlotFull
	}
	return err
}

// GetOrder returns one order.
func (d *Dynamo) GetOrder(id string) (orders.Order, error) {
	out, err := d.db.GetItem(d.ctx(), &dynamodb.GetItemInput{TableName: &d.table, Key: key("ORDER#"+id, "META")})
	if err != nil {
		return orders.Order{}, fmt.Errorf("get order: %w", err)
	}
	if len(out.Item) == 0 {
		return orders.Order{}, orders.ErrNotFound
	}
	return decodeOrder(out.Item)
}

func (d *Dynamo) listOrders(in *dynamodb.QueryInput) ([]orders.Order, error) {
	items, err := d.queryAll(in)
	if err != nil {
		return nil, fmt.Errorf("list orders: %w", err)
	}
	out := make([]orders.Order, 0, len(items))
	for _, it := range items {
		o, err := decodeOrder(it)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, nil
}

// ListByCustomer returns a customer's orders, newest first.
func (d *Dynamo) ListByCustomer(customerID string) ([]orders.Order, error) {
	return d.listOrders(&dynamodb.QueryInput{
		TableName:                 &d.table,
		IndexName:                 aws.String("GSI1"),
		KeyConditionExpression:    aws.String("GSI1PK = :pk AND begins_with(GSI1SK, :o)"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("CUST#" + customerID), ":o": s("ORDER#")},
		ScanIndexForward:          aws.Bool(false),
	})
}

// ListByDay returns orders delivering on a date, by slot then creation time.
func (d *Dynamo) ListByDay(date string) ([]orders.Order, error) {
	return d.listOrders(&dynamodb.QueryInput{
		TableName:                 &d.table,
		IndexName:                 aws.String("GSI2"),
		KeyConditionExpression:    aws.String("GSI2PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("DAY#" + date)},
	})
}

// UpdateOrder replaces an order if its status is still the expected one.
func (d *Dynamo) UpdateOrder(o orders.Order, expected orders.Status, releaseSlot bool) error {
	item, err := orderItem(o)
	if err != nil {
		return err
	}
	put := types.Put{
		TableName:                 &d.table,
		Item:                      item,
		ConditionExpression:       aws.String("#st = :expected"),
		ExpressionAttributeNames:  map[string]string{"#st": "status"},
		ExpressionAttributeValues: map[string]types.AttributeValue{":expected": s(string(expected))},
	}
	if !releaseSlot {
		_, err = d.db.PutItem(d.ctx(), &dynamodb.PutItemInput{
			TableName: put.TableName, Item: put.Item, ConditionExpression: put.ConditionExpression,
			ExpressionAttributeNames: put.ExpressionAttributeNames, ExpressionAttributeValues: put.ExpressionAttributeValues,
		})
		if isConditionFailed(err) {
			return orders.ErrConflict
		}
		return err
	}
	_, err = d.db.TransactWriteItems(d.ctx(), &dynamodb.TransactWriteItemsInput{
		TransactItems: []types.TransactWriteItem{
			{Put: &put},
			{Update: &types.Update{
				TableName:                 &d.table,
				Key:                       slotKey(o.Delivery.Date, o.Delivery.SlotID),
				UpdateExpression:          aws.String("ADD booked :minus"),
				ConditionExpression:       aws.String("booked > :zero"),
				ExpressionAttributeValues: map[string]types.AttributeValue{":minus": n(-1), ":zero": n(0)},
			}},
		},
	})
	if isTxConditionFailed(err) {
		return orders.ErrConflict
	}
	return err
}

// GetSlotDay returns a day's bookings (SK SLOT#<id>) and overrides (SK DAY).
func (d *Dynamo) GetSlotDay(date string) (orders.SlotDay, error) {
	items, err := d.queryAll(&dynamodb.QueryInput{
		TableName:                 &d.table,
		KeyConditionExpression:    aws.String("PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("SLOTDAY#" + date)},
	})
	if err != nil {
		return orders.SlotDay{}, fmt.Errorf("get slot day: %w", err)
	}
	day := orders.SlotDay{Date: date, Booked: map[string]int{}}
	for _, it := range items {
		sk := str(it, "SK")
		switch {
		case sk == "DAY":
			day.Blocked = boolean(it, "blocked")
			day.Capacity = num(it, "capacity")
		case strings.HasPrefix(sk, "SLOT#"):
			day.Booked[strings.TrimPrefix(sk, "SLOT#")] = num(it, "booked")
		}
	}
	return day, nil
}

// SetSlotDay sets the owner's overrides for a day.
func (d *Dynamo) SetSlotDay(date string, blocked *bool, capacity *int) error {
	sets := []string{}
	vals := map[string]types.AttributeValue{}
	if blocked != nil {
		sets = append(sets, "blocked = :b")
		vals[":b"] = &types.AttributeValueMemberBOOL{Value: *blocked}
	}
	if capacity != nil {
		sets = append(sets, "capacity = :c")
		vals[":c"] = n(int64(*capacity))
	}
	_, err := d.db.UpdateItem(d.ctx(), &dynamodb.UpdateItemInput{
		TableName:                 &d.table,
		Key:                       key("SLOTDAY#"+date, "DAY"),
		UpdateExpression:          aws.String("SET " + strings.Join(sets, ", ")),
		ExpressionAttributeValues: vals,
	})
	return err
}

// ---------- payment events: PK PAYEVT#<id>, 90-day TTL ----------

// SeenEvent reports whether a webhook event was already processed.
func (d *Dynamo) SeenEvent(id string) (bool, error) {
	out, err := d.db.GetItem(d.ctx(), &dynamodb.GetItemInput{TableName: &d.table, Key: key("PAYEVT#"+id, "META")})
	if err != nil {
		return false, err
	}
	return len(out.Item) > 0, nil
}

// RecordEvent marks a webhook event as processed.
func (d *Dynamo) RecordEvent(id string) error {
	item := key("PAYEVT#"+id, "META")
	item["ttl"] = n(time.Now().Add(90 * 24 * time.Hour).Unix())
	_, err := d.db.PutItem(d.ctx(), &dynamodb.PutItemInput{TableName: &d.table, Item: item})
	return err
}

// ---------- chat: PK CHAT#<session>, SK MSG#<time>, 30-day TTL ----------

// LoadChat returns the last `limit` turns, oldest first.
func (d *Dynamo) LoadChat(sessionID string, limit int) ([]chat.Turn, error) {
	out, err := d.db.Query(d.ctx(), &dynamodb.QueryInput{
		TableName:                 &d.table,
		KeyConditionExpression:    aws.String("PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("CHAT#" + sessionID)},
		ScanIndexForward:          aws.Bool(false),
		Limit:                     aws.Int32(int32(limit)),
	})
	if err != nil {
		return nil, fmt.Errorf("load chat: %w", err)
	}
	turns := make([]chat.Turn, 0, len(out.Items))
	for i := len(out.Items) - 1; i >= 0; i-- {
		t, err := decode[chat.Turn](out.Items[i])
		if err != nil {
			return nil, err
		}
		turns = append(turns, t)
	}
	return turns, nil
}

// CountChat returns how many turns a session has.
func (d *Dynamo) CountChat(sessionID string) (int, error) {
	out, err := d.db.Query(d.ctx(), &dynamodb.QueryInput{
		TableName:                 &d.table,
		KeyConditionExpression:    aws.String("PK = :pk"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":pk": s("CHAT#" + sessionID)},
		Select:                    types.SelectCount,
	})
	if err != nil {
		return 0, err
	}
	return int(out.Count), nil
}

// AppendChat adds turns to a session.
func (d *Dynamo) AppendChat(sessionID string, turns ...chat.Turn) error {
	ttl := time.Now().Add(30 * 24 * time.Hour).Unix()
	for i, t := range turns {
		data, err := json.Marshal(t)
		if err != nil {
			return err
		}
		item := key("CHAT#"+sessionID, fmt.Sprintf("MSG#%s#%d", t.At.UTC().Format(time.RFC3339Nano), i))
		item["data"] = s(string(data))
		item["ttl"] = n(ttl)
		if _, err := d.db.PutItem(d.ctx(), &dynamodb.PutItemInput{TableName: &d.table, Item: item}); err != nil {
			return err
		}
	}
	return nil
}
