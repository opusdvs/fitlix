package domain

import (
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

var ErrForbidden = errors.New("forbidden")

type User struct {
	ID    int64
	Name  *string
	Email string
}

func NormalizeName(input *string) (*string, error) {
	if input == nil {
		return nil, nil
	}
	if utf8.RuneCountInString(*input) > 80 || strings.IndexFunc(*input, unicode.IsControl) >= 0 {
		return nil, ErrInvalidRequest
	}
	name := strings.TrimSpace(*input)
	if name == "" {
		return nil, nil
	}
	return &name, nil
}
