package chat

import "time"

// Turn is one stored message of a conversation. Only the customer's text and the
// assistant's final text are kept; tool calls are re-run against live data each turn,
// so a price in history is never reused as a fact.
type Turn struct {
	Role string    `json:"role"` // "user" or "assistant"
	Text string    `json:"text"`
	At   time.Time `json:"at"`
}

// History stores conversations (DynamoDB: PK CHAT#<session>, 30-day TTL).
type History interface {
	LoadChat(sessionID string, limit int) ([]Turn, error) // last `limit` turns, oldest first
	CountChat(sessionID string) (int, error)
	AppendChat(sessionID string, turns ...Turn) error
}
