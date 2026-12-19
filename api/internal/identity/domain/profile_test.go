package domain

import (
	"strings"
	"testing"
)

func TestNormalizeName(t *testing.T) {
	spaces := "  \u00a0 "
	for _, input := range []*string{nil, new(string), &spaces} {
		if got, err := NormalizeName(input); got != nil || err != nil {
			t.Fatalf("clear: %v, %v", got, err)
		}
	}
	for _, input := range []string{"  Анна-Мария  ", "Łukasz O’Connor", "李 雷", strings.Repeat("🎾", 80)} {
		if got, err := NormalizeName(&input); err != nil || got == nil || *got != strings.TrimSpace(input) {
			t.Errorf("normalize %q: %v, %v", input, got, err)
		}
	}
	for _, input := range []string{"\tАнна", "а\x00б", "Ва\nся", "a\u0085", strings.Repeat("я", 81)} {
		if _, err := NormalizeName(&input); err != ErrInvalidRequest {
			t.Errorf("accepted %q", input)
		}
	}
}
