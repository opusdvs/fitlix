package mail

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"strconv"
	"time"
)

type SMTP struct {
	host, port, username, password, from string
	capture                              bool
}

func Mailpit() SMTP {
	return SMTP{host: "mailpit", port: "1025", from: "noreply@fitlix.test", capture: true}
}

func NewSMTP(host, port, username, password, from string) (SMTP, error) {
	n, err := strconv.ParseUint(port, 10, 16)
	sender, parseErr := mail.ParseAddress(from)
	if host == "" || err != nil || n == 0 || username == "" || password == "" || parseErr != nil || sender.Address != from {
		return SMTP{}, errors.New("invalid SMTP configuration")
	}
	return SMTP{host: host, port: port, username: username, password: password, from: from}, nil
}

func (s SMTP) SendCode(ctx context.Context, email, code string, ttl time.Duration) error {
	return s.send(ctx, email, code, ttl, "Код для входа в Fitlix", "")
}

func (s SMTP) SendDeletionCode(ctx context.Context, email, code string, ttl time.Duration) error {
	return s.send(ctx, email, code, ttl, "Код для удаления аккаунта Fitlix",
		"После подтверждения аккаунт и все его данные будут удалены без возможности восстановления.\r\n")
}

func (s SMTP) send(ctx context.Context, email, code string, ttl time.Duration, subject, warning string) error {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", net.JoinHostPort(s.host, s.port))
	if err != nil {
		return err
	}
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()

	tlsConfig := &tls.Config{ServerName: s.host, MinVersion: tls.VersionTLS12}
	implicit := s.port == "465"
	var transport net.Conn = conn
	if implicit {
		transport = tls.Client(conn, tlsConfig)
	}
	client, err := smtp.NewClient(transport, s.host)
	if err != nil {
		return err
	}
	defer client.Close()
	if !s.capture {
		if !implicit {
			if err = client.StartTLS(tlsConfig); err != nil {
				return err
			}
		}
		if err = client.Auth(smtp.PlainAuth("", s.username, s.password, s.host)); err != nil {
			return err
		}
	}
	if err = client.Mail(s.from); err != nil {
		return err
	}
	if err = client.Rcpt(email); err != nil {
		return err
	}
	data, err := client.Data()
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(data, "From: Fitlix <%s>\r\nTo: %s\r\nDate: %s\r\nSubject: %s\r\n"+
		"MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n"+
		"%s: %s\r\n\r\nКод действует %d минут. Никому его не сообщайте.\r\n"+
		"%sЕсли вы не запрашивали код, проигнорируйте это письмо.\r\n",
		s.from, email, time.Now().Format(time.RFC1123Z), mime.BEncoding.Encode("UTF-8", subject), subject, code, int(ttl/time.Minute), warning)
	if err != nil {
		return err
	}
	// The final DATA response determines acceptance, even if QUIT later fails.
	return data.Close()
}
