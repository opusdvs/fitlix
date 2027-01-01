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
	catalog := testModules(db).Catalog
	list, err := catalog.List(t.Context(), 0)
	if err != nil {
		t.Fatal(err)
	}
	items := list.Items
	want := map[string]domain.MuscleGroup{
		"Скручивания":       domain.Abs,
		"Подъём ног в висе": domain.Abs,
		"Скручивания на скамье с обратным наклоном": domain.Abs,
		"Наклоны в стороны в нижнем блоке":          domain.Abs,
		"Скручивания в тренажёре":                   domain.Abs,
		"Обратные скручивания":                      domain.Abs,
		"Планка": domain.Abs,
		"Сгибание рук с гантелями":                       domain.Arms,
		"Разгибание рук в верхнем блоке с прямой ручкой": domain.Arms,
		"Сгибание рук со штангой":                        domain.Arms,
		"Концентрированное сгибание руки с гантелью":     domain.Arms,
		"Сгибание рук с гантелями молотковым хватом":     domain.Arms,
		"Сгибание рук со штангой на скамье Скотта":       domain.Arms,
		"Жим лёжа узким хватом в Смите":                  domain.Arms,
		"Разгибание рук из-за головы в нижнем блоке":     domain.Arms,
		"Разгибание рук в верхнем блоке с канатом":       domain.Arms,
		"Подтягивания":                                   domain.Back,
		"Вертикальная тяга на верхнем блоке":             domain.Back,
		"Горизонтальная тяга сидя в блоке":               domain.Back,
		"Тяга гантели":                                   domain.Back,
		"Тяга штанги в наклоне":                          domain.Back,
		"Гиперэкстензия":                                 domain.Back,
		"Тяга Т-грифа в наклоне":                         domain.Back,
		"Тяга в наклоне одной рукой в нижнем блоке":      domain.Back,
		"Пуловер с канатом в блоке":                      domain.Back,
		"Гиперэкстензия с отягощением за головой":        domain.Back,
		"Гиперэкстензия со штангой в руках":              domain.Back,
		"Жим штанги лёжа":                                domain.Chest,
		"Жим гантелей лёжа":                              domain.Chest,
		"Жим гантелей лёжа на наклонной скамье":          domain.Chest,
		"Разведение гантелей лёжа":                       domain.Chest,
		"Отжимания":                domain.Chest,
		"Отжимания на брусьях":     domain.Chest,
		"Жим штанги лёжа с паузой": domain.Chest,
		"Сведение рук с гантелями на наклонной скамье": domain.Chest,
		"Сведение согнутых рук в тренажёре":            domain.Chest,
		"Жим лёжа на горизонтальной скамье в Смите":    domain.Chest,
		"Жим лёжа на наклонной скамье в Смите":         domain.Chest,
		"Ягодичный мост":                           domain.Glutes,
		"Классическая становая тяга со штангой":    domain.Legs,
		"Приседания":                               domain.Legs,
		"Приседания с гантелями":                   domain.Legs,
		"Приседания со штангой на плечах":          domain.Legs,
		"Фронтальные приседания со штангой":        domain.Legs,
		"Доброе утро со штангой":                   domain.Legs,
		"Выпады вперёд":                            domain.Legs,
		"Выпады назад":                             domain.Legs,
		"Болгарские выпады":                        domain.Legs,
		"Жим ногами":                               domain.Legs,
		"Разгибание ног в тренажёре":               domain.Legs,
		"Сгибание ног в тренажёре":                 domain.Legs,
		"Подъёмы на носки стоя":                    domain.Legs,
		"Румынская тяга":                           domain.Legs,
		"Приседания со штангой на плечах с паузой": domain.Legs,
		"Гакк-приседания в тренажёре":              domain.Legs,
		"Ягодичный мост в тренажёре Смита":         domain.Legs,
		"Ягодичный мост со штангой":                domain.Legs,
		"Становая тяга сумо со штангой":            domain.Legs,
		"Жим штанги стоя":                          domain.Shoulders,
		"Жим гантелей сидя":                        domain.Shoulders,
		"Подъём рук с гантелями в стороны":         domain.Shoulders,
		"Жим из-за головы в тренажёре Смита":       domain.Shoulders,
		"Подъём одной руки с гантелью в сторону":   domain.Shoulders,
		"Разведение одной рукой в нижнем блоке":    domain.Shoulders,
		"Отведение руки в кроссовере":              domain.Shoulders,
	}
	bodyweight := map[string]bool{
		"Скручивания на скамье с обратным наклоном": true, "Обратные скручивания": true, "Планка": true,
		"Отжимания": true, "Отжимания на брусьях": true,
		"Подтягивания": true, "Гиперэкстензия": true,
		"Приседания": true, "Выпады вперёд": true, "Выпады назад": true,
		"Болгарские выпады": true, "Подъёмы на носки стоя": true,
		"Ягодичный мост": true, "Скручивания": true, "Подъём ног в висе": true,
	}
	for _, item := range items {
		if item.IsBodyweight != bodyweight[item.Name] {
			t.Errorf("%s: unexpected isBodyweight=%t", item.Name, item.IsBodyweight)
		}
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
	match, inserted, err := catalog.Create(t.Context(), owner, domain.Draft{Name: "подтягивания", Type: domain.Cardio})
	if err != nil || inserted || match.IsPersonal || !match.IsBodyweight || match.MuscleGroup == nil || *match.MuscleGroup != domain.Back {
		t.Fatalf("duplicate must return the shared exercise: %+v, %v", match, err)
	}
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
		if r.err != nil || !r.item.IsPersonal || r.item.ID <= int64(len(items)) || (id != 0 && id != r.item.ID) || r.item.MuscleGroup == nil || *r.item.MuscleGroup != domain.Shoulders {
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

func TestArchiveHistoryPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var owner, workout int64
	if err := db.QueryRow(ctx, `
        SELECT owner_id, w.id FROM workouts.workouts w JOIN identity.users u ON u.id=w.owner_id
        WHERE u.email='archive@example.com' AND w.status='completed'`).Scan(&owner, &workout); err != nil {
		t.Fatal(err)
	}
	catalog := testModules(db).Catalog
	draft := domain.Draft{Name: "Тяга с резинкой", Type: domain.Strength, MuscleGroup: new(domain.Back)}
	item, created, err := catalog.Create(ctx, owner, draft)
	if err != nil || !created {
		t.Fatal("create exercise", err)
	}
	if _, err := db.Exec(ctx, `
        WITH block AS (
            INSERT INTO workouts.workout_exercises(workout_id, id, exercise_id, position)
            VALUES ($1, gen_random_uuid(), $2, 1) RETURNING workout_id, id
        ) INSERT INTO workouts.workout_sets(workout_id, block_id, id, position, weight_grams, reps, completed)
          SELECT workout_id, id, gen_random_uuid(), 1, 12500, 8, true FROM block`, workout, item.ID); err != nil {
		t.Fatal(err)
	}
	if err := catalog.Archive(ctx, owner, item.ID); err != nil {
		t.Fatal(err)
	}
	if next, created, err := catalog.Create(ctx, owner, draft); err != nil || !created || next.ID == item.ID {
		t.Fatal("reusing a name must create a separate exercise", err)
	}
	var name string
	err = db.QueryRow(ctx, `
        SELECT e.name FROM workouts.workout_exercises b
        JOIN workouts.workout_sets s ON s.workout_id=b.workout_id AND s.block_id=b.id
        JOIN exercises.personal_exercises e ON e.id=b.exercise_id
        WHERE b.workout_id=$1 AND e.id=$2 AND e.archived_at IS NOT NULL
          AND s.weight_grams=12500 AND s.reps=8 AND s.completed`, workout, item.ID).Scan(&name)
	if err != nil || name != draft.Name {
		t.Fatal("missing archived result", name, err)
	}
}

func (c *catalogStub) Read(_ context.Context, read func(exerciseapp.Transaction) error) error {
	return read(exerciseapp.Transaction{Catalog: c, Workouts: c})
}

func (c *catalogStub) Write(_ context.Context, write func(exerciseapp.Transaction) error) error {
	return write(exerciseapp.Transaction{Catalog: c, Workouts: c})
}

func (c *catalogStub) Visible(context.Context, int64) ([]domain.Exercise, error) {
	c.calls++
	return c.items, c.err
}

func (c *catalogStub) RecentExercises(context.Context, int64, []int64, int) ([]domain.RecentExercise, error) {
	return nil, nil
}

func (c *catalogStub) LockActive(context.Context, int64) error {
	return nil
}

func (c *catalogStub) RemoveIncompatibleResults(context.Context, int64, int64, domain.ExerciseType) error {
	return nil
}

func TestExercisesContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	store := &authStore{session: digest[:]}
	auth := authhttp.Handler{Auth: application.Auth{Store: store}}
	catalog := &catalogStub{}
	handler := http.NewServeMux()
	exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalog, Transactions: catalog}}.Register(auth.SessionRoutes(handler))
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
		{ID: 11, Name: "Подтягивания", Type: domain.Strength, MuscleGroup: new(domain.Back), IsBodyweight: true},
	}
	const want = `{"exercises":[{"id":"9007199254740993","name":"Бег","type":"cardio","isPersonal":false},{"id":"11","name":"Подтягивания","type":"strength","muscleGroup":"back","isPersonal":false,"isBodyweight":true}]}`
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

func (c *catalogStub) Update(_ context.Context, _, id int64, draft domain.Draft) (domain.Exercise, error) {
	c.calls++
	return domain.Exercise{ID: id, Name: draft.Name, Type: draft.Type, MuscleGroup: draft.MuscleGroup, IsPersonal: true}, c.err
}

func (c *catalogStub) SetFavorite(context.Context, int64, int64, bool) error {
	c.calls++
	return c.err
}

func (c *catalogStub) SetNote(context.Context, int64, int64, string) error {
	c.calls++
	return c.err
}

func (c *catalogStub) Archive(context.Context, int64, int64) error {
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
	exercises := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalog, Transactions: catalog}}
	handler := http.NewServeMux()
	exercises.Register(auth.SessionRoutes(handler))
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
	const favorite = `{"isFavorite":false}`
	const note = `{"note":"Спинка тренажёра на 4"}`
	for _, op := range []struct{ method, suffix, body string }{
		{"POST", "", valid}, {"PUT", path, valid}, {"DELETE", path, ""}, {"PUT", path + "/archive", ""},
		{"PUT", path + "/favorite", favorite},
		{"PUT", path + "/note", note}, {"DELETE", path + "/note", ""},
	} {
		write(op.method, op.suffix, "expired", origin, csrf, op.body, 401)
		write(op.method, op.suffix, "valid", "https://other.test", csrf, op.body, 403)
		write(op.method, op.suffix, "valid", origin, "", op.body, 403)
	}
	for _, id := range []string{"0", "-1", "01", "+1", "abc", "9223372036854775808"} {
		write("PUT", "/"+id, "valid", origin, csrf, valid, 400)
		write("PUT", "/"+id+"/archive", "valid", origin, csrf, "", 400)
		write("PUT", "/"+id+"/favorite", "valid", origin, csrf, favorite, 400)
		write("PUT", "/"+id+"/note", "valid", origin, csrf, note, 400)
		write("DELETE", "/"+id+"/note", "valid", origin, csrf, "", 400)
		write("DELETE", "/"+id, "valid", origin, csrf, "", 400)
	}
	write("DELETE", path, "valid", origin, csrf, valid, 400)
	write("DELETE", path+"/note", "valid", origin, csrf, note, 400)
	for _, body := range []string{
		`{}`, `{"note":null}`, `{"note":1}`, `{"note":""}`, `{"note":" \t\n"}`, `{"note":"x\u0000"}`,
		`{"note":"x","ownerId":"7"}`, note + note, `{"note":"` + strings.Repeat("я", 2001) + `"}`,
	} {
		write("PUT", path+"/note", "valid", origin, csrf, body, 400)
	}
	write("PUT", path+"/archive", "valid", origin, csrf, valid, 400)
	for _, body := range []string{"", `{}`, `{"isFavorite":null}`, `{"isFavorite":1}`, `{"isFavorite":true,"ownerId":"7"}`, favorite + favorite} {
		write("PUT", path+"/favorite", "valid", origin, csrf, body, 400)
	}
	for _, body := range []string{
		`{}`, `null`, `{"type":"cardio","name":null}`, `{"name":"   ","type":"cardio"}`,
		`{"name":"Тест","type":"strength"}`, `{"name":"Тест","type":"strength","muscleGroup":"other"}`,
		`{"name":"Тест","type":"strength","muscleGroup":"back","isBodyweight":true}`,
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
	write("PUT", path+"/archive", "valid", origin, csrf, "", 204)
	write("PUT", path+"/favorite", "valid", origin, csrf, favorite, 204)
	write("PUT", path+"/note", "valid", origin, csrf, `{"note":"`+strings.Repeat("🏋", 2000)+`"}`, 204)
	write("DELETE", path+"/note", "valid", origin, csrf, "", 204)
	catalog.err = domain.ErrExerciseExists
	write("PUT", path, "valid", origin, csrf, valid, 409)
	catalog.err = domain.ErrExerciseNotFound
	write("PUT", path, "valid", origin, csrf, valid, 404)
	write("DELETE", path, "valid", origin, csrf, "", 404)
	write("PUT", path+"/archive", "valid", origin, csrf, "", 404)
	write("PUT", path+"/favorite", "valid", origin, csrf, favorite, 404)
	write("PUT", path+"/note", "valid", origin, csrf, note, 404)
	write("DELETE", path+"/note", "valid", origin, csrf, "", 404)
	catalog.err = errors.New("offline")
	post("valid", origin, csrf, valid, 503)
	write("PUT", path, "valid", origin, csrf, valid, 503)
	write("DELETE", path, "valid", origin, csrf, "", 503)
	write("PUT", path+"/archive", "valid", origin, csrf, "", 503)
	write("PUT", path+"/favorite", "valid", origin, csrf, favorite, 503)
	write("PUT", path+"/note", "valid", origin, csrf, note, 503)
	write("DELETE", path+"/note", "valid", origin, csrf, "", 503)
}
