package store

import (
	"context"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
)

// fakeTable is a tiny in-memory stand-in for DynamoDB. It checks the item mapping
// (keys, indexes, JSON round trips, counters). It does NOT evaluate condition
// expressions; those are verified against the real table after deploy.
type fakeTable struct {
	items map[string]map[string]types.AttributeValue
}

func newFake() *fakeTable { return &fakeTable{items: map[string]map[string]types.AttributeValue{}} }

func id(item map[string]types.AttributeValue) string { return str(item, "PK") + "|" + str(item, "SK") }

func (f *fakeTable) GetItem(_ context.Context, in *dynamodb.GetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	return &dynamodb.GetItemOutput{Item: f.items[id(in.Key)]}, nil
}

func (f *fakeTable) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.items[id(in.Item)] = in.Item
	return &dynamodb.PutItemOutput{}, nil
}

func (f *fakeTable) DeleteItem(_ context.Context, in *dynamodb.DeleteItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error) {
	if _, ok := f.items[id(in.Key)]; !ok {
		return nil, &types.ConditionalCheckFailedException{}
	}
	delete(f.items, id(in.Key))
	return &dynamodb.DeleteItemOutput{}, nil
}

// UpdateItem supports "SET a = :x, b = :y" and "ADD booked :n".
func (f *fakeTable) UpdateItem(_ context.Context, in *dynamodb.UpdateItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.UpdateItemOutput, error) {
	f.update(in.Key, aws.ToString(in.UpdateExpression), in.ExpressionAttributeValues)
	return &dynamodb.UpdateItemOutput{}, nil
}

func (f *fakeTable) update(key map[string]types.AttributeValue, expr string, vals map[string]types.AttributeValue) {
	item := f.items[id(key)]
	if item == nil {
		item = map[string]types.AttributeValue{"PK": key["PK"], "SK": key["SK"]}
	}
	if rest, ok := strings.CutPrefix(expr, "ADD "); ok {
		parts := strings.Fields(rest)
		delta, _ := strconv.Atoi(vals[parts[1]].(*types.AttributeValueMemberN).Value)
		item[parts[0]] = n(int64(num(item, parts[0]) + delta))
	}
	if rest, ok := strings.CutPrefix(expr, "SET "); ok {
		for _, a := range strings.Split(rest, ",") {
			k, v, _ := strings.Cut(a, "=")
			item[strings.TrimSpace(k)] = vals[strings.TrimSpace(v)]
		}
	}
	f.items[id(key)] = item
}

func (f *fakeTable) Query(_ context.Context, in *dynamodb.QueryInput, _ ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error) {
	pkName, skName := "PK", "SK"
	if in.IndexName != nil {
		pkName, skName = aws.ToString(in.IndexName)+"PK", aws.ToString(in.IndexName)+"SK"
	}
	want := str(in.ExpressionAttributeValues, ":pk")
	prefix := str(in.ExpressionAttributeValues, ":o")
	var out []map[string]types.AttributeValue
	for _, it := range f.items {
		if str(it, pkName) == want && strings.HasPrefix(str(it, skName), prefix) {
			out = append(out, it)
		}
	}
	sort.Slice(out, func(i, j int) bool { return str(out[i], skName) < str(out[j], skName) })
	if in.ScanIndexForward != nil && !*in.ScanIndexForward {
		for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
			out[i], out[j] = out[j], out[i]
		}
	}
	if in.Limit != nil && int(*in.Limit) < len(out) {
		out = out[:*in.Limit]
	}
	return &dynamodb.QueryOutput{Items: out, Count: int32(len(out))}, nil
}

func (f *fakeTable) TransactWriteItems(_ context.Context, in *dynamodb.TransactWriteItemsInput, _ ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error) {
	for _, t := range in.TransactItems {
		switch {
		case t.Put != nil:
			f.items[id(t.Put.Item)] = t.Put.Item
		case t.Update != nil:
			f.update(t.Update.Key, aws.ToString(t.Update.UpdateExpression), t.Update.ExpressionAttributeValues)
		}
	}
	return &dynamodb.TransactWriteItemsOutput{}, nil
}

func TestDynamoCakesRoundTrip(t *testing.T) {
	d := NewDynamo(newFake(), "t")
	for _, c := range SeedCakes() {
		if err := d.SaveCake(c); err != nil {
			t.Fatal(err)
		}
	}
	list, err := d.ListCakes()
	if err != nil || len(list) != 4 || list[0].Name != "Chocolate Truffle" {
		t.Fatalf("list = %d %v", len(list), err)
	}
	c, err := d.GetCake("pistachio-rose")
	if err != nil || len(c.Sizes) != 3 || c.Sizes[1].Price.Amount != 160000 || c.LeadTimeHours != 48 {
		t.Errorf("cake = %+v %v", c, err)
	}
	if _, err := d.GetCake("nope"); err != cakes.ErrNotFound {
		t.Errorf("missing cake err = %v", err)
	}
	if err := d.DeleteCake("red-velvet"); err != nil {
		t.Fatal(err)
	}
	if err := d.DeleteCake("red-velvet"); err != cakes.ErrNotFound {
		t.Errorf("second delete err = %v", err)
	}
}

func TestDynamoOrdersAndSlots(t *testing.T) {
	d := NewDynamo(newFake(), "t")
	at := time.Date(2026, 12, 18, 4, 0, 0, 0, time.UTC)
	o := orders.Order{
		ID: "cs_aaaa", CustomerID: "sub-1", Status: orders.StatusPendingPayment,
		Delivery:  orders.Delivery{Date: "2026-12-20", SlotID: "16-18", SlotLabel: "4 – 6 pm"},
		Payment:   orders.Payment{Provider: "cashfree", Attempts: 1, OrderRef: "cs_aaaa_1"},
		Total:     cakes.Money{Amount: 160000, Currency: "INR"},
		CreatedAt: at, UpdatedAt: at,
	}
	if err := d.CreateOrder(o, 4); err != nil {
		t.Fatal(err)
	}
	o2 := o
	o2.ID, o2.CustomerID, o2.CreatedAt = "cs_bbbb", "sub-2", at.Add(time.Minute)
	_ = d.CreateOrder(o2, 4)

	got, err := d.GetOrder("cs_aaaa")
	if err != nil || got.CustomerID != "sub-1" || got.Payment.OrderRef != "cs_aaaa_1" || got.Total.Amount != 160000 {
		t.Fatalf("hidden fields lost: %+v %v", got, err)
	}
	if mine, _ := d.ListByCustomer("sub-1"); len(mine) != 1 {
		t.Errorf("by customer = %d", len(mine))
	}
	if day, _ := d.ListByDay("2026-12-20"); len(day) != 2 || day[0].ID != "cs_aaaa" {
		t.Errorf("by day = %+v", day)
	}
	sd, _ := d.GetSlotDay("2026-12-20")
	if sd.Booked["16-18"] != 2 {
		t.Errorf("booked = %v", sd.Booked)
	}

	got.Status = orders.StatusCancelled
	if err := d.UpdateOrder(got, orders.StatusPendingPayment, true); err != nil {
		t.Fatal(err)
	}
	sd, _ = d.GetSlotDay("2026-12-20")
	if sd.Booked["16-18"] != 1 {
		t.Errorf("booked after cancel = %v", sd.Booked)
	}

	yes, six := true, 6
	_ = d.SetSlotDay("2026-12-20", &yes, &six)
	sd, _ = d.GetSlotDay("2026-12-20")
	if !sd.Blocked || sd.Capacity != 6 || sd.Booked["16-18"] != 1 {
		t.Errorf("slot day = %+v", sd)
	}
}

func TestDynamoChatAndEvents(t *testing.T) {
	d := NewDynamo(newFake(), "t")
	at := time.Date(2026, 12, 18, 4, 0, 0, 0, time.UTC)
	for i := 0; i < 5; i++ {
		_ = d.AppendChat("c_x", chat.Turn{Role: "user", Text: strconv.Itoa(i), At: at.Add(time.Duration(i) * time.Second)})
	}
	last, _ := d.LoadChat("c_x", 3)
	if len(last) != 3 || last[0].Text != "2" || last[2].Text != "4" {
		t.Errorf("last 3 = %+v", last)
	}
	if c, _ := d.CountChat("c_x"); c != 5 {
		t.Errorf("count = %d", c)
	}
	if seen, _ := d.SeenEvent("e1"); seen {
		t.Error("unseen event reported seen")
	}
	_ = d.RecordEvent("e1")
	if seen, _ := d.SeenEvent("e1"); !seen {
		t.Error("recorded event not seen")
	}
}
