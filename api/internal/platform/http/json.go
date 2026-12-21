package httpapi

import (
	"encoding/json"
	"io"
	"mime"
	"net/http"
)

func WriteError(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"code": code})
}

func DecodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	return DecodeJSONLimit(w, r, target, 4096)
}

func DecodeJSONLimit(w http.ResponseWriter, r *http.Request, target any, maxBytes int64) bool {
	kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/json" {
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes))
	decoder.DisallowUnknownFields()
	if decoder.Decode(target) != nil || decoder.Decode(new(any)) != io.EOF {
		return false
	}
	return true
}
