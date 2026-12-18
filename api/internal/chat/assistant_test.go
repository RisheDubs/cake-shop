package chat_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/bedrockruntime"
	"github.com/aws/aws-sdk-go-v2/service/bedrockruntime/document"
	"github.com/aws/aws-sdk-go-v2/service/bedrockruntime/types"

	"cakeshop/api/internal/cakes"
	"cakeshop/api/internal/chat"
	"cakeshop/api/internal/orders"
	"cakeshop/api/internal/store"
)

// script is a fake model that plays back canned outputs and records what it saw.
type script struct {
	outs  []func() (*bedrockruntime.ConverseOutput, error)
	calls []*bedrockruntime.ConverseInput
}

func (s *script) Converse(_ context.Context, in *bedrockruntime.ConverseInput, _ ...func(*bedrockruntime.Options)) (*bedrockruntime.ConverseOutput, error) {
	s.calls = append(s.calls, in)
	if len(s.calls) > len(s.outs) {
		return nil, errors.New("script exhausted")
	}
	return s.outs[len(s.calls)-1]()
}

func toolUse(id, name string, input map[string]any) func() (*bedrockruntime.ConverseOutput, error) {
	return func() (*bedrockruntime.ConverseOutput, error) {
		return &bedrockruntime.ConverseOutput{
			StopReason: types.StopReasonToolUse,
			Output: &types.ConverseOutputMemberMessage{Value: types.Message{
				Role: types.ConversationRoleAssistant,
				Content: []types.ContentBlock{&types.ContentBlockMemberToolUse{Value: types.ToolUseBlock{
					ToolUseId: aws.String(id), Name: aws.String(name), Input: document.NewLazyDocument(input),
				}}},
			}},
		}, nil
	}
}

func say(text string) func() (*bedrockruntime.ConverseOutput, error) {
	return func() (*bedrockruntime.ConverseOutput, error) {
		return &bedrockruntime.ConverseOutput{
			StopReason: types.StopReasonEndTurn,
			Output: &types.ConverseOutputMemberMessage{Value: types.Message{
				Role: types.ConversationRoleAssistant, Content: []types.ContentBlock{&types.ContentBlockMemberText{Value: text}},
			}},
		}, nil
	}
}

func newAssistant(llm chat.Converser) (*chat.Assistant, *store.Memory) {
	mem := store.NewMemory(store.SeedCakes())
	cs := cakes.NewService(mem)
	os := orders.NewService(mem, cs, orders.DefaultSettings())
	now := time.Date(2026, 12, 18, 9, 0, 0, 0, orders.IST)
	os.Now = func() time.Time { return now }
	a := chat.NewAssistant(llm, "test-model", cs, os, mem)
	a.Now = func() time.Time { return now }
	return a, mem
}

// lastToolResult returns the JSON of the tool result the model received in its latest call.
func lastToolResult(t *testing.T, in *bedrockruntime.ConverseInput) (map[string]any, types.ToolResultStatus) {
	t.Helper()
	last := in.Messages[len(in.Messages)-1]
	tr, ok := last.Content[0].(*types.ContentBlockMemberToolResult)
	if !ok {
		t.Fatalf("last message is not a tool result: %T", last.Content[0])
	}
	doc := tr.Value.Content[0].(*types.ToolResultContentBlockMemberJson).Value
	b, err := doc.MarshalSmithyDocument()
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	return m, tr.Value.Status
}

func TestToolLoopQuotesRealPricesAndPreparesOrder(t *testing.T) {
	llm := &script{outs: []func() (*bedrockruntime.ConverseOutput, error){
		toolUse("t1", "quote", map[string]any{"cake_id": "pistachio-rose", "size_id": "8in", "quantity": 1}),
		toolUse("t2", "prepare_order", map[string]any{
			"cake_id": "pistachio-rose", "size_id": "8in", "quantity": 1,
			"date": "2026-12-24", "slot_id": "16-18", "message_on_cake": "Happy Birthday Asha",
		}),
		say("<thinking>they want eggless</thinking>Our Pistachio Rose 8 inch is ₹1,600 and serves 14."),
	}}
	a, mem := newAssistant(llm)
	reply, err := a.Reply(context.Background(), "", "Eggless cake for 12 on Thursday 4-6pm?")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(reply.Reply, "thinking") || !strings.HasPrefix(reply.Reply, "Our Pistachio") {
		t.Errorf("reply not cleaned: %q", reply.Reply)
	}
	q, _ := lastToolResult(t, llm.calls[1])
	if q["total"] != "₹1,600" {
		t.Errorf("quote tool result = %v", q)
	}
	if len(reply.Suggestions) != 1 {
		t.Fatalf("suggestions = %+v", reply.Suggestions)
	}
	s := reply.Suggestions[0]
	if s.Total.Amount != 160000 || s.SlotID != "16-18" || s.Date != "2026-12-24" || s.MessageOnCake != "Happy Birthday Asha" {
		t.Errorf("suggestion = %+v", s)
	}
	if !strings.HasPrefix(reply.SessionID, "c_") {
		t.Errorf("session id = %q", reply.SessionID)
	}
	if n, _ := mem.CountChat(reply.SessionID); n != 2 {
		t.Errorf("history turns = %d, want 2", n)
	}
	// System prompt carries today's date so "Thursday" can be resolved.
	sys := llm.calls[0].System[0].(*types.SystemContentBlockMemberText).Value
	if !strings.Contains(sys, "Thursday 2026-12-24") {
		t.Errorf("system prompt lacks the date table")
	}
}

func TestToolErrorsGoBackToTheModel(t *testing.T) {
	llm := &script{outs: []func() (*bedrockruntime.ConverseOutput, error){
		toolUse("t1", "get_cake", map[string]any{"cake_id": "mango-seasonal"}),
		toolUse("t2", "prepare_order", map[string]any{"cake_id": "pistachio-rose", "size_id": "8in", "quantity": 1, "date": "2026-12-19", "slot_id": "10-12"}),
		say("Mango is not on the menu right now."),
	}}
	a, _ := newAssistant(llm)
	reply, err := a.Reply(context.Background(), "", "Do you have mango cake?")
	if err != nil {
		t.Fatal(err)
	}
	r1, st1 := lastToolResult(t, llm.calls[1])
	if st1 != types.ToolResultStatusError || r1["error"] == nil {
		t.Errorf("unavailable cake should be a tool error: %v %v", r1, st1)
	}
	_, st2 := lastToolResult(t, llm.calls[2]) // 48h cake, slot only 25h away
	if st2 != types.ToolResultStatusError {
		t.Errorf("too-soon slot should be a tool error")
	}
	if len(reply.Suggestions) != 0 {
		t.Errorf("no suggestion expected, got %+v", reply.Suggestions)
	}
}

func TestRetriesModelErrorOnceThenFallsBack(t *testing.T) {
	modelErr := func() (*bedrockruntime.ConverseOutput, error) {
		return nil, &types.ModelErrorException{Message: aws.String("invalid tool use sequence")}
	}
	ok := &script{outs: []func() (*bedrockruntime.ConverseOutput, error){modelErr, say("Hello! What are you celebrating?")}}
	a, _ := newAssistant(ok)
	if r, err := a.Reply(context.Background(), "", "hi"); err != nil || !strings.HasPrefix(r.Reply, "Hello") {
		t.Errorf("retry failed: %q %v", r.Reply, err)
	}
	bad := &script{outs: []func() (*bedrockruntime.ConverseOutput, error){modelErr, modelErr}}
	a2, _ := newAssistant(bad)
	r, err := a2.Reply(context.Background(), "", "hi")
	if err != nil || !strings.HasPrefix(r.Reply, "Sorry") {
		t.Errorf("fallback = %q %v", r.Reply, err)
	}
}

func TestGuardrails(t *testing.T) {
	a, mem := newAssistant(&script{})
	if _, err := a.Reply(context.Background(), "", strings.Repeat("a", 501)); !errors.Is(err, chat.ErrInvalid) {
		t.Errorf("long message: %v", err)
	}
	if _, err := a.Reply(context.Background(), "", "  "); !errors.Is(err, chat.ErrInvalid) {
		t.Errorf("empty message: %v", err)
	}
	sid := "c_abcdefghjk"
	for i := 0; i < a.MaxSessionTurns; i++ {
		_ = mem.AppendChat(sid, chat.Turn{Role: "user", Text: "x"})
	}
	if _, err := a.Reply(context.Background(), sid, "one more"); !errors.Is(err, chat.ErrTooManyTurns) {
		t.Errorf("turn limit: %v", err)
	}
}

func TestFormatINR(t *testing.T) {
	for paise, want := range map[int64]string{160000: "₹1,600", 85000: "₹850", 12345600: "₹1,23,456", 380000: "₹3,800", 10000050: "₹1,00,000.50"} {
		if got := chat.FormatINR(paise); got != want {
			t.Errorf("FormatINR(%d) = %q, want %q", paise, got, want)
		}
	}
}
