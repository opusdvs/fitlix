package domain

import (
	"errors"
	"regexp"
	"strings"
	"time"
)

const (
	CodeTTL    = 10 * time.Minute
	SessionTTL = 30 * 24 * time.Hour
	Attempts   = 5
	Cooldown   = time.Minute
	Window     = time.Hour
	EmailLimit = 5
	IPLimit    = 30
)

var (
	ErrInvalidRequest = errors.New("invalid request")
	ErrInvalidCode    = errors.New("invalid code")
	ErrUnauthorized   = errors.New("unauthorized")
	// Accept a single mailbox, never display names, quoted strings or header separators.
	mailbox   = regexp.MustCompile("^[a-z0-9!#$%&'*+/=?^_\x60{|}~.-]+@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$")
	ValidCode = regexp.MustCompile("^[0-9]{6}$")
)

// A login code belongs to an email address. A deletion code additionally
// requires the session that requested it.
type CodeTarget struct {
	Email         string
	SessionDigest []byte
}

func (t CodeTarget) IsDeletion() bool { return t.SessionDigest != nil }

type RateLimit struct{ RetryAfter time.Duration }

func (RateLimit) Error() string { return "too many requests" }

func NormalizeEmail(input string) (string, error) {
	email := strings.TrimSpace(input)
	if len(email) > 254 || strings.IndexFunc(email, func(r rune) bool { return r > 127 }) >= 0 {
		return "", ErrInvalidRequest
	}
	email = strings.ToLower(email)
	local, _, _ := strings.Cut(email, "@")
	if !mailbox.MatchString(email) || len(local) > 64 || strings.HasPrefix(local, ".") || strings.HasSuffix(local, ".") || strings.Contains(local, "..") {
		return "", ErrInvalidRequest
	}
	return email, nil
}
