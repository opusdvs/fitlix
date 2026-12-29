package tests

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisehttp "github.com/opusdvs/fitlix/api/internal/exercises/adapters/http"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workouthttp "github.com/opusdvs/fitlix/api/internal/workouts/adapters/http"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	workoutapp "github.com/opusdvs/fitlix/api/internal/workouts/application"
)

// Exercise the actual cookie, CSRF and SQL ownership checks together.
func TestIsolationPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	db, err := pgxpool.New(t.Context(), "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const (
		origin  = "https://fitlix.test"
		session = "/api/v1/auth/session"
		profile = "/api/v1/profile"
		catalog = "/api/v1/exercises"
		send    = "/api/v1/account/deletion-codes"
		confirm = "/api/v1/account/deletion"
	)
	mail := &inbox{}
	workoutStore := workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}}
	catalogStore := exercisepg.Catalog{DB: db, Workouts: workoutStore}
	auth := application.Auth{Store: postgres.Store{DB: db, Exercises: catalogStore, Workouts: workoutStore}, Mailer: mail, Key: bytes.Repeat([]byte{7}, 32)}
	mux := http.NewServeMux()
	identity := authhttp.Handler{Origin: origin, Auth: auth}
	identity.Register(mux)
	exercises := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalogStore}}
	mux.HandleFunc("GET "+catalog, identity.RequireSession(exercises.List))
	mux.HandleFunc("POST "+catalog, identity.RequireSession(exercises.Create))
	mux.HandleFunc("PUT "+catalog+"/{id}", identity.RequireSession(exercises.Update))
	mux.HandleFunc("DELETE "+catalog+"/{id}", identity.RequireSession(exercises.Archive))
	mux.HandleFunc("PUT "+catalog+"/{id}/archive", identity.RequireSession(exercises.Archive))
	mux.HandleFunc("PUT "+catalog+"/{id}/favorite", identity.RequireSession(exercises.SetFavorite))
	mux.HandleFunc("PUT "+catalog+"/{id}/note", identity.RequireSession(exercises.ChangeNote))
	mux.HandleFunc("DELETE "+catalog+"/{id}/note", identity.RequireSession(exercises.ChangeNote))
	workouts := workouthttp.Handler{Workouts: workoutapp.Workouts{Store: workoutStore}}
	mux.HandleFunc("POST /api/v1/workouts", identity.RequireSession(workouts.Start))
	mux.HandleFunc("GET /api/v1/workouts/active", identity.RequireSession(workouts.Active))
	router := contractRouter(t)
	request := func(method, path string, cookie *http.Cookie, csrf, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Origin", origin)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		w := checkContract(t, router, mux, req, status)
		if status == 403 && w.Header().Get("Set-Cookie") != "" {
			t.Fatal("forbidden request changed the browser session")
		}
		return w
	}

	type account struct {
		UserID, Email, Name, CSRFToken string
	}
	read := func(cookie *http.Cookie) account {
		t.Helper()
		var result account
		response := request("GET", session, cookie, "", "", 200)
		if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	login := func(email, name string) (*http.Cookie, account) {
		t.Helper()
		request("POST", "/api/v1/auth/codes", nil, "", `{"email":"`+email+`"}`, 204)
		w := request("POST", "/api/v1/auth/sessions", nil, "", `{"email":"`+email+`","code":"`+mail.code+`"}`, 204)
		cookie := w.Result().Cookies()[0]
		user := read(cookie)
		if user.Email != email || user.Name != "" {
			t.Fatal("unexpected initial profile")
		}
		request("PATCH", profile, cookie, user.CSRFToken, `{"name":"`+name+`"}`, 200)
		user.Name = name
		return cookie, user
	}

	const first, second = "isolation-a@example.com", "isolation-b@example.com"
	defer func() {
		for _, query := range []string{
			"DELETE FROM identity.users WHERE email IN ($1,$2)",
			"DELETE FROM identity.code_requests WHERE email IN ($1,$2)",
			"DELETE FROM identity.login_codes WHERE email IN ($1,$2)",
		} {
			if _, err := db.Exec(t.Context(), query, first, second); err != nil {
				t.Error(err)
			}
		}
	}()
	a, alice := login(first, "Алиса")
	b, boris := login(second, "Борис")
	if alice.UserID == boris.UserID || alice.CSRFToken == boris.CSRFToken {
		t.Fatal("accounts share an identity or CSRF token")
	}
	shared := request("GET", catalog, a, "", "", 200).Body.String()
	if request("GET", catalog, b, "", "", 200).Body.String() != shared {
		t.Fatal("accounts see different shared exercises")
	}
	const personal = `{"name":"  Бег   по склону ","type":"cardio"}`
	request("POST", catalog, b, alice.CSRFToken, personal, 403)
	request("POST", catalog, b, boris.CSRFToken, `{"name":"Бег по склону","type":"cardio","ownerId":"`+alice.UserID+`"}`, 400)
	conflict := request("POST", catalog, a, alice.CSRFToken, `{"name":"ЖИМ штанги  лежа","type":"cardio"}`, 409)
	if !strings.Contains(conflict.Body.String(), `"name":"Жим штанги лёжа","type":"strength","muscleGroup":"chest","isPersonal":false`) {
		t.Fatal("shared exercise was not suggested")
	}
	created := request("POST", catalog, a, alice.CSRFToken, personal, 201)
	item := strings.TrimSpace(created.Body.String())
	if !strings.Contains(item, `"name":"Бег по склону","type":"cardio","isPersonal":true`) {
		t.Fatal("personal exercise was not normalized")
	}
	conflict = request("POST", catalog, a, alice.CSRFToken, `{"name":"БЁГ ПО СКЛОНУ","type":"cardio"}`, 409)
	if !strings.Contains(conflict.Body.String(), item) {
		t.Fatal("wrong personal exercise was suggested")
	}
	own := request("GET", catalog, a, "", "", 200).Body.String()
	if !strings.Contains(own, item) || strings.Index(own, item) > strings.Index(own, "Велотренажёр") {
		t.Fatal("personal exercise missing or out of order")
	}
	if request("GET", catalog, b, "", "", 200).Body.String() != shared {
		t.Fatal("personal exercise exposed to another account")
	}
	other := request("POST", catalog, b, boris.CSRFToken, personal, 201)
	if other.Body.String() == created.Body.String() {
		t.Fatal("personal exercise IDs are shared")
	}
	sharedAndOwn := request("GET", catalog, b, "", "", 200).Body.String()
	if strings.Contains(sharedAndOwn, item) || !strings.Contains(sharedAndOwn, strings.TrimSpace(other.Body.String())) {
		t.Fatal("wrong personal exercise for second owner")
	}
	var target struct{ ID string }
	if err := json.Unmarshal(created.Body.Bytes(), &target); err != nil {
		t.Fatal(err)
	}
	path := catalog + "/" + target.ID
	const press = catalog + "/7/note"
	const note = `{"note":"Спинка тренажёра на 4"}`
	request("PUT", press, a, alice.CSRFToken, note, 204)
	request("PUT", path+"/note", a, alice.CSRFToken, `{"note":"Темп\nмедленный"}`, 204)
	request("PUT", path+"/note", b, boris.CSRFToken, note, 404)
	request("DELETE", path+"/note", b, boris.CSRFToken, "", 404)
	request("DELETE", press, b, alice.CSRFToken, "", 403)
	request("DELETE", press, b, boris.CSRFToken, "", 204)
	if request("GET", catalog, b, "", "", 200).Body.String() != sharedAndOwn {
		t.Fatal("notes exposed to another account")
	}
	if got := request("GET", catalog, a, "", "", 200).Body.String(); strings.Count(got, `"note":`) != 2 {
		t.Fatal("missing notes in the owner's catalog")
	}
	run := strings.Replace(cardioBlock, `"33"`, `"`+target.ID+`"`, 1)
	lift := strings.Replace(blockB, `"1"`, `"7"`, 1)
	start := `{"utcOffsetMinutes":0,"exercises":[` + blockA + "," + lift + "," + run + `]}`
	checkNotes := func(w *httptest.ResponseRecorder, want string) {
		t.Helper()
		var workout struct {
			Version   int
			Exercises []struct{ Exercise struct{ Note string } }
		}
		if err := json.Unmarshal(w.Body.Bytes(), &workout); err != nil {
			t.Fatal(err)
		}
		blocks := workout.Exercises
		if workout.Version != 1 || len(blocks) != 3 || blocks[0].Exercise.Note != "" ||
			blocks[1].Exercise.Note != want || blocks[2].Exercise.Note != "Темп\nмедленный" {
			t.Fatal("wrong notes or workout version", w.Body)
		}
	}
	checkNotes(request("POST", "/api/v1/workouts", a, alice.CSRFToken, start, 201), "Спинка тренажёра на 4")
	request("PUT", press, a, alice.CSRFToken, `{"note":"Спинка тренажёра на 5"}`, 204)
	checkNotes(request("GET", "/api/v1/workouts/active", a, "", "", 200), "Спинка тренажёра на 5")
	request("DELETE", press, a, alice.CSRFToken, "", 204)
	checkNotes(request("GET", "/api/v1/workouts/active", a, "", "", 200), "")
	request("DELETE", path+"/note", a, alice.CSRFToken, "", 204)
	if request("GET", catalog, a, "", "", 200).Body.String() != own {
		t.Fatal("removing notes changed the catalog")
	}
	const star = `{"isFavorite":true}`
	const unstar = `{"isFavorite":false}`
	for _, value := range []string{star, unstar} {
		request("PUT", path+"/favorite", b, boris.CSRFToken, value, 404)
		request("PUT", path+"/favorite", a, boris.CSRFToken, value, 403)
	}
	for _, favorite := range []string{catalog + "/1/favorite", path + "/favorite"} {
		request("PUT", favorite, a, alice.CSRFToken, star, 204)
		request("PUT", favorite, a, alice.CSRFToken, star, 204)
	}
	if got := request("GET", catalog, a, "", "", 200).Body.String(); strings.Count(got, `"isFavorite":true`) != 2 {
		t.Fatal("expected a shared and a personal favorite", got)
	}
	if request("GET", catalog, b, "", "", 200).Body.String() != sharedAndOwn {
		t.Fatal("favorites changed another account's catalog")
	}
	if !strings.Contains(request("POST", catalog, a, alice.CSRFToken, personal, 409).Body.String(), `"isFavorite":true`) {
		t.Fatal("duplicate lost its star")
	}
	for _, favorite := range []string{catalog + "/1/favorite", path + "/favorite"} {
		request("PUT", favorite, a, alice.CSRFToken, unstar, 204)
		request("PUT", favorite, a, alice.CSRFToken, unstar, 204)
	}
	if request("GET", catalog, a, "", "", 200).Body.String() != own {
		t.Fatal("removing favorites changed the catalog")
	}
	const edit = `{"name":"  Бег по    склону ","type":"strength","muscleGroup":"legs"}`
	for _, inaccessible := range []string{catalog + "/1", path} {
		request("PUT", inaccessible, b, boris.CSRFToken, edit, 404)
		request("PUT", inaccessible+"/archive", b, boris.CSRFToken, "", 404)
		request("DELETE", inaccessible, b, boris.CSRFToken, "", 404)
	}
	request("PUT", path, a, boris.CSRFToken, edit, 403)
	request("PUT", path+"/archive", a, boris.CSRFToken, "", 403)
	request("DELETE", path, a, boris.CSRFToken, "", 403)
	request("PUT", path, a, alice.CSRFToken, `{"name":"ЖИМ штанги лежа","type":"cardio"}`, 409)
	if request("GET", catalog, a, "", "", 200).Body.String() != own {
		t.Fatal("rejected mutations changed the catalog")
	}
	request("PUT", path+"/favorite", a, alice.CSRFToken, star, 204)
	updated := request("PUT", path, a, alice.CSRFToken, edit, 200)
	if !strings.Contains(updated.Body.String(), `"isFavorite":true`) {
		t.Fatal("editing lost the star")
	}
	if !strings.Contains(updated.Body.String(), `"id":"`+target.ID+`","name":"Бег по склону","type":"strength","muscleGroup":"legs"`) {
		t.Fatal("wrong update response", updated.Body.String())
	}
	const renamed = `{"name":"Мой забег","type":"cardio"}`
	request("PUT", path, a, alice.CSRFToken, renamed, 200)
	request("POST", catalog, a, alice.CSRFToken, personal, 201)
	request("PUT", path, a, alice.CSRFToken, `{"name":"БЁГ по  склону","type":"cardio"}`, 409)
	if !strings.Contains(request("GET", catalog, a, "", "", 200).Body.String(), `"name":"Мой забег","type":"cardio","isPersonal":true`) {
		t.Fatal("rename or type change did not persist")
	}
	request("PUT", path+"/archive", a, alice.CSRFToken, "", 204)
	request("PUT", path+"/archive", a, alice.CSRFToken, "", 204)
	request("DELETE", path, a, alice.CSRFToken, "", 204)
	if strings.Contains(request("GET", catalog, a, "", "", 200).Body.String(), "Мой забег") {
		t.Fatal("archived exercise still visible")
	}
	request("PUT", path, a, alice.CSRFToken, renamed, 404)
	request("PUT", path+"/favorite", a, alice.CSRFToken, star, 404)
	recreated := request("POST", catalog, a, alice.CSRFToken, renamed, 201)
	if strings.Contains(recreated.Body.String(), `"id":"`+target.ID+`"`) {
		t.Fatal("recreated exercise reused the archived id")
	}
	request("PATCH", profile, b, boris.CSRFToken, `{"name":"X","userId":"`+alice.UserID+`"}`, 400)
	request("PATCH", profile, b, boris.CSRFToken, `{"name":"X","email":"`+first+`"}`, 400)
	request("PATCH", profile, b, alice.CSRFToken, `{"name":"X"}`, 403)
	request("DELETE", session, b, alice.CSRFToken, "", 403)
	request("POST", send, b, alice.CSRFToken, "", 403)
	if mail.deletionCode != "" {
		t.Fatal("forbidden request sent a deletion code")
	}
	request("POST", send, a, alice.CSRFToken, "", 204)
	code := `{"code":"` + mail.deletionCode + `"}`
	request("POST", confirm, a, boris.CSRFToken, code, 403)
	request("POST", confirm, b, boris.CSRFToken, code, 422)
	if read(a) != alice || read(b) != boris {
		t.Fatal("a rejected request changed a profile or session")
	}

	request("POST", confirm, a, alice.CSRFToken, code, 204)
	request("GET", session, a, "", "", 401)
	request("GET", catalog, a, "", "", 401)
	if request("GET", catalog, b, "", "", 200).Body.String() != sharedAndOwn {
		t.Fatal("deletion changed another account’s catalog")
	}
	if read(b) != boris {
		t.Fatal("deletion affected another account")
	}
}
