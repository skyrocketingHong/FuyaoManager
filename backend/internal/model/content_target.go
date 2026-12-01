package model

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"strings"

	"github.com/google/uuid"
)

var ErrContentTargetChanged = errors.New("the selected content changed before the build started")

type ContentTarget struct {
	Resource string    `json:"resource"`
	Scope    string    `json:"scope"`
	PostID   uuid.UUID `json:"postId,omitempty"`
	Digest   string    `json:"digest"`
}

func ParseContentTarget(data json.RawMessage) (*ContentTarget, error) {
	if len(data) == 0 {
		return nil, nil
	}
	var target ContentTarget
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	invalid := errors.New("invalid content target")
	if err := decoder.Decode(&target); err != nil || decoder.Decode(new(any)) != io.EOF {
		return nil, invalid
	}
	switch target.Resource {
	case "posts", "albums", "friends", "footprints":
	default:
		return nil, invalid
	}
	if (target.Scope != "platform" && target.Scope != "independent") || (target.PostID != uuid.Nil && target.Resource != "posts") {
		return nil, invalid
	}
	digest, ok := strings.CutPrefix(target.Digest, "sha256:")
	if _, err := hex.DecodeString(digest); !ok || err != nil || len(digest) != 64 || strings.ToLower(digest) != digest {
		return nil, invalid
	}
	return &target, nil
}
