package tests

import (
	"context"
	"crypto/sha256"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisehttp "github.com/opusdvs/fitlix/api/internal/exercises/adapters/http"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
)

type catalogStub struct {
	calls int
	items []domain.Exercise
	err   error
}

func TestExercisesPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	db, err := pgxpool.New(t.Context(), "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	items, err := (exercisepg.Catalog{DB: db}).List(t.Context(), 0)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]domain.MuscleGroup{
		"Жим штанги лёжа":                  domain.Chest,
		"Жим гантелей лёжа":                domain.Chest,
		"Жим гантелей на наклонной скамье": domain.Chest,
		"Разведение гантелей лёжа":         domain.Chest,
		"Отжимания от пола":                domain.Chest,
		"Отжимания на брусьях":             domain.Chest,
		"Подтягивания":                     domain.Back,
		"Становая тяга":                    domain.Back,
		"Тяга верхнего блока":              domain.Back,
		"Тяга горизонтального блока":       domain.Back,
		"Тяга гантели":                     domain.Back,
		"Тяга штанги в наклоне":            domain.Back,
		"Гиперэкстензия":                   domain.Back,
		"Жим штанги стоя":                  domain.Shoulders,
		"Жим гантелей сидя":                domain.Shoulders,
		"Махи гантелями в стороны":         domain.Shoulders,
		"Сгибание рук с гантелями":         domain.Arms,
		"Разгибание рук на блоке":          domain.Arms,
		"Приседания":                       domain.Legs,
		"Приседания с гантелями":           domain.Legs,
		"Приседания со штангой":            domain.Legs,
		"Выпады вперёд":                    domain.Legs,
		"Выпады назад":                     domain.Legs,
		"Болгарские выпады":                domain.Legs,
		"Жим ногами":                       domain.Legs,
		"Разгибание ног в тренажёре":       domain.Legs,
		"Сгибание ног в тренажёре":         domain.Legs,
		"Подъёмы на носки стоя":            domain.Legs,
		"Ягодичный мост":                   domain.Glutes,
		"Румынская тяга":                   domain.Glutes,
		"Скручивания":                      domain.Abs,
		"Подъём ног в висе":                domain.Abs,
	}
	for _, item := range items {
		if item.Type == domain.Cardio {
			if item.MuscleGroup != nil {
				t.Errorf("%s: unexpected muscle group for cardio", item.Name)
			}
			continue
		}
		group, ok := want[item.Name]
		if !ok || item.MuscleGroup == nil || *item.MuscleGroup != group {
			t.Errorf("%s: expected muscle group %q", item.Name, group)
		}
		delete(want, item.Name)
	}
	if len(want) > 0 {
		t.Errorf("missing strength exercises: %v", want)
	}

	var owner int64
	if err := db.QueryRow(t.Context(), "INSERT INTO identity.users(email) VALUES ('exercises@example.com') RETURNING id").Scan(&owner); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(t.Context(), "DELETE FROM identity.users WHERE id=$1", owner)
	catalog := exerciseapp.Catalog{Store: exercisepg.Catalog{DB: db}}
	type result struct {
		item    domain.Exercise
		created bool
		err     error
	}
	results := make(chan result, 8)
	for i := range cap(results) {
		go func() {
			name := []string{"  Жим   Арнольда", "ЖИМ Арнольда"}[i%2]
			item, created, err := catalog.Create(t.Context(), owner, domain.Draft{Name: name, Type: domain.Strength, MuscleGroup: new(domain.Shoulders)})
			results <- result{item, created, err}
		}()
	}
	var id int64
	created := 0
	for range cap(results) {
		r := <-results
		if r.err != nil || !r.item.IsPersonal || r.item.ID <= 40 || (id != 0 && id != r.item.ID) || r.item.MuscleGroup == nil || *r.item.MuscleGroup != domain.Shoulders {
			t.Errorf("wrong insert result: %v, %v", r.item, r.err)
		}
		id = r.item.ID
		if r.created {
			created++
		}
	}
	if created != 1 {
		t.Errorf("created %d exercises", created)
	}

	second, ok, err := catalog.Create(t.Context(), owner, domain.Draft{Name: "Второе упражнение", Type: domain.Cardio})
	if err != nil || !ok {
		t.Fatal("create second exercise:", err)
	}
	edits := make(chan error, 2)
	for _, target := range []int64{id, second.ID} {
		go func() {
			_, err := catalog.Update(t.Context(), owner, target, domain.Draft{Name: "Общее название", Type: domain.Cardio})
			edits <- err
		}()
	}
	firstEdit, secondEdit := <-edits, <-edits
	if firstEdit != nil {
		firstEdit, secondEdit = secondEdit, firstEdit
	}
	if firstEdit != nil || !errors.Is(secondEdit, domain.ErrExerciseExists) {
		t.Fatalf("concurrent renames: %v, %v", firstEdit, secondEdit)
	}
}

func (c *catalogStub) List(context.Context, int64) ([]domain.Exercise, error) {
	c.calls++
	return c.items, c.err
}

func TestExercisesContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	store := &authStore{session: digest[:]}
	auth := authhttp.Handler{Auth: application.Auth{Store: store}}
	catalog := &catalogStub{}
	handler := auth.RequireSession(exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalog}}.List)
	get := func(token string, status int) string {
		t.Helper()
		req := httptest.NewRequest("GET", "/api/v1/exercises", nil)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: "__Host-fitlix_session", Value: token})
		}
		return strings.TrimSpace(checkContract(t, router, handler, req, status).Body.String())
	}

	get("", 401)
	get("expired", 401)
	store.err = errors.New("offline")
	get("valid", 503)
	if catalog.calls != 0 {
		t.Fatal("catalog was read without verifying the session")
	}
	store.err = nil
	if got := get("valid", 200); got != `{"exercises":[]}` {
		t.Fatalf("unexpected empty catalog: %s", got)
	}
	catalog.items = []domain.Exercise{
		{ID: 9007199254740993, Name: "Бег", Type: domain.Cardio},
		{ID: 11, Name: "Подтягивания", Type: domain.Strength, MuscleGroup: new(domain.Back)},
	}
	const want = `{"exercises":[{"id":"9007199254740993","name":"Бег","type":"cardio","isPersonal":false},{"id":"11","name":"Подтягивания","type":"strength","muscleGroup":"back","isPersonal":false}]}`
	if got := get("valid", 200); got != want {
		t.Fatalf("unexpected catalog: %s", got)
	}
	catalog.err = errors.New("database offline")
	if got := get("valid", 503); got != `{"code":"unavailable"}` {
		t.Fatalf("unexpected failure: %s", got)
	}
}

func (c *catalogStub) Insert(_ context.Context, ownerID int64, draft domain.Draft) (domain.Exercise, bool, error) {
	c.calls++
	return domain.Exercise{ID: ownerID, Name: draft.Name, Type: draft.Type, MuscleGroup: draft.MuscleGroup, IsPersonal: true}, true, c.err
}

func (c *catalogStub) Update(context.Context, int64, int64, domain.Draft) error {
	c.calls++
	return c.err
}

func (c *catalogStub) Delete(context.Context, int64, int64) error {
	c.calls++
	return c.err
}

func TestExerciseWritesContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	store := &authStore{session: digest[:]}
	store.user.ID = 42
	const origin = "https://fitlix.test"
	auth := authhttp.Handler{Origin: origin, Auth: application.Auth{Store: store}}
	session, err := auth.Auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	catalog := &catalogStub{}
	exercises := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalog}}
	handler := http.NewServeMux()
	handler.HandleFunc("POST /api/v1/exercises", auth.RequireSession(exercises.Create))
	handler.HandleFunc("PUT /api/v1/exercises/{id}", auth.RequireSession(exercises.Update))
	handler.HandleFunc("DELETE /api/v1/exercises/{id}", auth.RequireSession(exercises.Delete))
	write := func(method, path, token, from, csrf, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, "/api/v1/exercises"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", from)
		req.Header.Set("X-CSRF-Token", csrf)
		req.AddCookie(&http.Cookie{Name: "__Host-fitlix_session", Value: token})
		return strings.TrimSpace(checkContract(t, router, handler, req, status).Body.String())
	}
	post := func(token, from, csrf, body string, status int) string {
		t.Helper()
		return write("POST", "", token, from, csrf, body, status)
	}
	csrf := session.CSRFToken
	const valid = `{"name":"  Жим    Арнольда  ","type":"strength","muscleGroup":"shoulders"}`
	const path = "/9007199254740993"
	for _, op := range []struct{ method, suffix, body string }{{"POST", "", valid}, {"PUT", path, valid}, {"DELETE", path, ""}} {
		write(op.method, op.suffix, "expired", origin, csrf, op.body, 401)
		write(op.method, op.suffix, "valid", "https://other.test", csrf, op.body, 403)
		write(op.method, op.suffix, "valid", origin, "", op.body, 403)
	}
	for _, id := range []string{"0", "-1", "01", "+1", "abc", "9223372036854775808"} {
		write("PUT", "/"+id, "valid", origin, csrf, valid, 400)
		write("DELETE", "/"+id, "valid", origin, csrf, "", 400)
	}
	write("DELETE", path, "valid", origin, csrf, valid, 400)
	for _, body := range []string{
		`{}`, `null`, `{"type":"cardio","name":null}`, `{"name":"   ","type":"cardio"}`,
		`{"name":"Тест","type":"strength"}`, `{"name":"Тест","type":"strength","muscleGroup":"other"}`,
		`{"name":"Тест","type":"cardio","muscleGroup":"abs"}`, `{"name":"Тест","type":"cardio","muscleGroup":null}`,
		`{"name":"Тест","type":"other"}`, `{"name":"Тест","type":"cardio","isPersonal":false}`,
		`{"name":"Тест\n","type":"cardio"}`, `{"name":"` + strings.Repeat("я", 101) + `","type":"cardio"}`,
		valid + valid,
	} {
		post("valid", origin, csrf, body, 400)
		write("PUT", path, "valid", origin, csrf, body, 400)
	}
	if catalog.calls != 0 {
		t.Fatal("invalid request reached the store")
	}
	if got := post("valid", origin, csrf, valid, 201); got != `{"id":"42","name":"Жим Арнольда","type":"strength","muscleGroup":"shoulders","isPersonal":true}` {
		t.Fatal(got)
	}
	post("valid", origin, csrf, `{"name":"`+strings.Repeat("я", 100)+`","type":"cardio"}`, 201)
	if got := write("PUT", path, "valid", origin, csrf, valid, 200); got != `{"id":"9007199254740993","name":"Жим Арнольда","type":"strength","muscleGroup":"shoulders","isPersonal":true}` {
		t.Fatal(got)
	}
	write("DELETE", path, "valid", origin, csrf, "", 204)
	catalog.err = domain.ErrExerciseExists
	write("PUT", path, "valid", origin, csrf, valid, 409)
	catalog.err = domain.ErrExerciseNotFound
	write("PUT", path, "valid", origin, csrf, valid, 404)
	write("DELETE", path, "valid", origin, csrf, "", 404)
	catalog.err = errors.New("offline")
	post("valid", origin, csrf, valid, 503)
	write("PUT", path, "valid", origin, csrf, valid, 503)
	write("DELETE", path, "valid", origin, csrf, "", 503)
}
