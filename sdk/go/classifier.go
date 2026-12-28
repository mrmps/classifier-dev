// Package classifier is the official Go client for classifier.dev. Fast text
// classification works without a key. Media requires a funded workspace key.
//
//	results, err := classifier.Classify(ctx, []string{"the app crashes", "love it"}, []string{"bug", "praise"})
//	// results[0].Label == "bug", results[0].Confidence ~ 0.99
//
// One request carries up to 1,000 texts and returns in about a second. The
// zero value of Client uses https://classifier.dev and http.DefaultClient.
package classifier

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
)

// Client talks to one classifier.dev deployment. The zero value is ready to use.
type Client struct {
	// BaseURL defaults to https://classifier.dev.
	BaseURL string
	// HTTPClient defaults to http.DefaultClient.
	HTTPClient *http.Client
	// APIKey authorizes paid requests. Optional for Fast text.
	APIKey string
}

// Request is the body of POST /v1/classify.
type Request struct {
	Inputs        []string `json:"inputs,omitempty"`
	Input         string   `json:"input,omitempty"` // one text or inline media data URL
	Labels        []string `json:"labels"`
	Tier          string   `json:"tier,omitempty"`           // "fast" (default) or "smart" (paid API key required)
	Model         string   `json:"model,omitempty"`          // classifier-auto by default
	ProviderModel string   `json:"provider_model,omitempty"` // optional provider pin
	Processing    string   `json:"processing,omitempty"`     // Laya only: "fast" (default) or "bulk"
	Instructions  string   `json:"instructions,omitempty"`   // extra criteria
	Multi         bool     `json:"multi,omitempty"`          // every label that applies
	MaxLabels     int      `json:"max_labels,omitempty"`     // cap for multi-label
}

// Evidence is a source excerpt returned by Classifier Long.
type Evidence struct {
	Text  string  `json:"text"`
	Start int     `json:"start"`
	End   int     `json:"end"`
	Score float64 `json:"score"`
}

// Result is one answer, in the order of the inputs.
type Result struct {
	Label      string             `json:"label"`      // single-label
	Labels     []string           `json:"labels"`     // multi-label
	Confidence *float64           `json:"confidence"` // calibrated 0-1; nil when unavailable
	Scores     map[string]float64 `json:"scores"`
	Escalated  bool               `json:"escalated"`
	Unscored   string             `json:"unscored,omitempty"`
	Model      string             `json:"model"`
	Evidence   []Evidence         `json:"evidence,omitempty"`
}

// Model describes an available classifier from the public catalog.
type Model struct {
	ID          string   `json:"id"`
	Version     string   `json:"version"`
	Description string   `json:"description"`
	Inputs      []string `json:"inputs"`
	Pricing     string   `json:"pricing"`
	Limits      string   `json:"limits"`
	Access      string   `json:"access"`
	Providers   []string `json:"providers"`
}

// Classification describes the requested route and the model that answered.
// ProviderModel is empty when unknown. A nil cost means no price was reported.
type Classification struct {
	Requested      string   `json:"requested"`
	Resolved       string   `json:"resolved"`
	Version        string   `json:"version"`
	ProviderModel  string   `json:"provider_model"`
	ProviderModels []string `json:"provider_models,omitempty"`
	CostUSD        *float64 `json:"cost_usd"`
	LatencyMS      float64  `json:"latency_ms"`
}

// Response is the body of a successful call.
type Response struct {
	Classifier *Classification `json:"classifier,omitempty"`
	Tier       string          `json:"tier"`
	Model      string          `json:"model"`
	ModelsUsed []string        `json:"modelsUsed"`
	Results    []Result        `json:"results"`
	Usage      struct {
		Classifications  int `json:"classifications"`
		Escalated        int `json:"escalated"`
		EscalationFailed int `json:"escalation_failed"`
		MS               int `json:"ms"`
	} `json:"usage"`
}

// Error is a non-2xx answer: a message and a stable code. On 429, RetryAfter
// says how long to wait.
type Error struct {
	Status     int           `json:"-"`
	Message    string        `json:"error"`
	Code       string        `json:"code"`
	RetryAfter time.Duration `json:"-"`
}

func (e *Error) Error() string {
	return fmt.Sprintf("classifier.dev: %s (%s, HTTP %d)", e.Message, e.Code, e.Status)
}

func (c *Client) request(ctx context.Context, method, path string, req any) ([]byte, error) {
	base := c.BaseURL
	if base == "" {
		base = "https://classifier.dev"
	}
	hc := c.HTTPClient
	if hc == nil {
		hc = http.DefaultClient
	}
	var body io.Reader
	if req != nil {
		data, err := json.Marshal(req)
		if err != nil {
			return nil, err
		}
		body = bytes.NewReader(data)
	}
	httpReq, err := http.NewRequestWithContext(ctx, method, base+path, body)
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("User-Agent", "classifier-dev-go/0.4.0")
	if c.APIKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+c.APIKey)
	}
	res, err := hc.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		e := &Error{Status: res.StatusCode, Message: fmt.Sprintf("HTTP %d", res.StatusCode), Code: "http_" + strconv.Itoa(res.StatusCode)}
		_ = json.Unmarshal(raw, e)
		if s, err := strconv.Atoi(res.Header.Get("Retry-After")); err == nil {
			e.RetryAfter = time.Duration(s) * time.Second
		}
		return nil, e
	}
	return raw, nil
}

// Models lists classifier IDs, version pins, supported inputs, access and pricing.
func (c *Client) Models(ctx context.Context) ([]Model, error) {
	raw, err := c.request(ctx, http.MethodGet, "/v1/models", nil)
	if err != nil {
		return nil, err
	}
	var out struct {
		Classifiers []Model `json:"classifiers"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || out.Classifiers == nil {
		return nil, errors.New("classifier.dev: invalid model catalog")
	}
	for _, m := range out.Classifiers {
		if m.ID == "" {
			return nil, errors.New("classifier.dev: missing model ID")
		}
	}
	return out.Classifiers, nil
}

// TraceQuestion asks for a choice (label map), score (ordered criteria) or noul (no criteria).
type TraceQuestion struct {
	Type         string `json:"type"`
	Instructions string `json:"instructions"`
	Criteria     any    `json:"criteria,omitempty"`
}

type TraceAnswer struct {
	Type          string             `json:"type"`
	Choice        string             `json:"choice"`
	Score         float64            `json:"score"`
	Noul          float64            `json:"noul"`
	Confidence    float64            `json:"confidence"`
	Probabilities map[string]float64 `json:"probabilities"`
	Legend        map[string]string  `json:"legend"`
	Evidence      []Evidence         `json:"evidence"`
}

type TraceResponse struct {
	Model      string                 `json:"model"`
	Classifier *Classification        `json:"classifier,omitempty"`
	Answers    map[string]TraceAnswer `json:"answers"`
	Usage      struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

// Trace asks named questions about one ordered agent session with sharing disabled.
func (c *Client) Trace(ctx context.Context, messages []map[string]any, questions map[string]TraceQuestion) (*TraceResponse, error) {
	if c.APIKey == "" || len(messages) == 0 || len(questions) == 0 {
		return nil, errors.New("classifier.dev: traces require an API key, messages and questions")
	}
	raw, err := c.request(ctx, http.MethodPost, "/v1/systemone", map[string]any{
		"model": "classifier-auto", "trace": messages, "questions": questions, "share_data": false,
	})
	if err != nil {
		return nil, err
	}
	var out TraceResponse
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	for name, q := range questions {
		a, ok := out.Answers[name]
		if !ok || a.Type != q.Type || a.Evidence == nil || (q.Type == "choice" && a.Choice == "") {
			return nil, errors.New("classifier.dev: invalid trace answer")
		}
	}
	return &out, nil
}

// Classify sends one text or media data URL in Input, or 1-1,000 texts in Inputs.
func (c *Client) Classify(ctx context.Context, req Request) (*Response, error) {
	count := len(req.Inputs)
	if req.Input != "" {
		if count != 0 {
			return nil, errors.New("classifier.dev: supply Input or Inputs, not both")
		}
		count = 1
	}
	if count == 0 || count > 1000 {
		return nil, errors.New("classifier.dev: inputs must hold 1 to 1,000 texts")
	}
	if len(req.Labels) < 2 || len(req.Labels) > 100 {
		return nil, errors.New("classifier.dev: labels must hold 2 to 100 names")
	}
	if req.MaxLabels < 0 {
		return nil, errors.New("classifier.dev: max_labels must be a whole number above 0")
	}
	// The API treats max_labels as a multi-label request even when the caller
	// omitted multi. Make the response contract match what was sent.
	if req.MaxLabels > 0 {
		req.Multi = true
	}
	raw, err := c.request(ctx, http.MethodPost, "/v1/classify", req)
	if err != nil {
		return nil, err
	}
	var out Response
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("classifier.dev: bad response: %w", err)
	}
	if len(out.Results) != count {
		return nil, fmt.Errorf("classifier.dev: %d results for %d inputs", len(out.Results), count)
	}
	// json.Unmarshal accepts an empty object as a Result. Check the answer
	// shape as well, so a structurally invalid 200 cannot look like a valid
	// all-empty classification to a caller.
	var wire struct {
		Results []json.RawMessage `json:"results"`
	}
	if err := json.Unmarshal(raw, &wire); err != nil || len(wire.Results) != count {
		return nil, errors.New("classifier.dev: bad response: results is not an array")
	}
	for i, rawResult := range wire.Results {
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(rawResult, &fields); err != nil {
			return nil, fmt.Errorf("classifier.dev: bad response: result %d is not an object", i)
		}
		if req.Multi {
			var labels []string
			value, ok := fields["labels"]
			if !ok || json.Unmarshal(value, &labels) != nil || labels == nil {
				return nil, fmt.Errorf("classifier.dev: bad response: result %d has no multi-label answer", i)
			}
		} else {
			var label *string
			value, ok := fields["label"]
			if !ok || json.Unmarshal(value, &label) != nil || label == nil {
				return nil, fmt.Errorf("classifier.dev: bad response: result %d has no single-label answer", i)
			}
		}
	}
	return &out, nil
}

// Classify is the one-line form: one label per text, fast tier, default client.
func Classify(ctx context.Context, inputs, labels []string) ([]Result, error) {
	res, err := (&Client{}).Classify(ctx, Request{Inputs: inputs, Labels: labels})
	if err != nil {
		return nil, err
	}
	return res.Results, nil
}
