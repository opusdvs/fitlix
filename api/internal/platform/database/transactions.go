// Package database binds a set of application ports to one PostgreSQL transaction.
package database

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The bound ports are valid only for the duration of the callback.
type Transactions[T any] struct {
	DB   *pgxpool.Pool
	Bind func(pgx.Tx) T
}

func (t Transactions[T]) Read(ctx context.Context, read func(T) error) error {
	opts := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	return pgx.BeginTxFunc(ctx, t.DB, opts, func(tx pgx.Tx) error {
		return read(t.Bind(tx))
	})
}

func (t Transactions[T]) Write(ctx context.Context, write func(T) error) error {
	return pgx.BeginFunc(ctx, t.DB, func(tx pgx.Tx) error {
		return write(t.Bind(tx))
	})
}
