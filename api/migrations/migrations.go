// Package migrations contains the SQL shipped with the API image.
package migrations

import "embed"

//go:embed *.sql
var Files embed.FS
