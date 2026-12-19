package domain

import (
	"strings"
	"testing"
)

func TestEmail(t *testing.T) {
	if got, err := NormalizeEmail(" User+test@Example.COM "); err != nil || got != "user+test@example.com" {
		t.Fatalf("normalize: %q, %v", got, err)
	}
	for _, input := range []string{"", "no-domain", "a@localhost", "a@b..test", "a@-b.test",
		"name <a@b.com>", "a@b.com\r\nBcc: other@b.com", "a..b@test.com", "имя@example.com", strings.Repeat("x", 65) + "@example.com"} {
		if _, err := NormalizeEmail(input); err == nil {
			t.Errorf("accepted %q", input)
		}
	}
}

func TestCodeFormat(t *testing.T) {
	if !ValidCode.MatchString("000001") {
		t.Fatal("leading zeros are valid")
	}
	for _, input := range []string{"", "12345", "1234567", "abcdef", " 123456", "123456\n", "１２３４５６"} {
		if ValidCode.MatchString(input) {
			t.Errorf("accepted %q", input)
		}
	}
}
