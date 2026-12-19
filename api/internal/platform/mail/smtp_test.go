package mail

import (
	"bufio"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"
)

func TestSMTPRequiresTLSBeforeAuthentication(t *testing.T) {
	server, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	host, port, err := net.SplitHostPort(server.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	sender, err := NewSMTP(host, port, "user", "secret", "noreply@example.com")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- sender.SendCode(t.Context(), "test@example.com", "000001", 10*time.Minute) }()
	conn, err := server.Accept()
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(3 * time.Second))
	reader := bufio.NewReader(conn)
	fmt.Fprint(conn, "220 smtp.example.com\r\n")
	if line, _ := reader.ReadString('\n'); !strings.HasPrefix(line, "EHLO ") {
		t.Fatal("expected EHLO")
	}
	fmt.Fprint(conn, "250-smtp.example.com\r\n250 AUTH PLAIN\r\n")
	if line, _ := reader.ReadString('\n'); line != "STARTTLS\r\n" {
		t.Fatal("expected mandatory STARTTLS")
	}
	fmt.Fprint(conn, "454 TLS temporarily unavailable\r\n")
	if line, err := reader.ReadString('\n'); err == nil || line != "" {
		t.Fatal("SMTP continued without TLS")
	}
	if err := <-done; err == nil {
		t.Fatal("plaintext delivery accepted")
	}
}

func TestSMTPConfiguration(t *testing.T) {
	for _, args := range [][5]string{
		{"", "587", "user", "secret", "noreply@example.com"},
		{"smtp.test", "0", "user", "secret", "noreply@example.com"},
		{"smtp.test", "465", "user", "", "noreply@example.com"},
		{"smtp.test", "465", "user", "secret", "not an address"},
	} {
		if _, err := NewSMTP(args[0], args[1], args[2], args[3], args[4]); err == nil {
			t.Error("expected invalid SMTP configuration")
		}
	}
}
