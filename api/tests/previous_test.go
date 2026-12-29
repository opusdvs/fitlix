package tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
)

func checkPrevious(t *testing.T, response, expected string) {
	t.Helper()
	var active struct{ PreviousResults []any }
	var want []any
	if err := json.Unmarshal([]byte(response), &active); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(expected), &want); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(active.PreviousResults, want) {
		t.Fatalf("previous results: got %v, want %s", active.PreviousResults, expected)
	}
}

func checkComparisons(t *testing.T, response, expected string) {
	t.Helper()
	var summary struct{ Exercises []struct{ Comparison any } }
	var want []any
	if err := json.Unmarshal([]byte(response), &summary); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(expected), &want); err != nil {
		t.Fatal(err)
	}
	var got []any
	for _, block := range summary.Exercises {
		got = append(got, block.Comparison)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("comparisons: got %v, want %s", got, expected)
	}
}

func TestPreviousPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	auth := application.Auth{Store: postgres.Store{DB: db}}
	handler := workoutHandler(auth, workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}})
	router := contractRouter(t)
	const token = "previous"
	owner, csrf := loginWorkoutUser(t, db, auth, token)
	other, foreign := loginWorkoutUser(t, db, auth, "previous-other")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id IN ($1,$2)", owner, other)
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	workoutID := func(result string) string {
		t.Helper()
		var recording struct{ ID string }
		if err := json.Unmarshal([]byte(result), &recording); err != nil {
			t.Fatal(err)
		}
		return recording.ID
	}
	finish := func(session, key, date, blocks string) string {
		t.Helper()
		id := workoutID(check(workoutRequest(session, key, `{"utcOffsetMinutes":0,"date":"`+date+`"}`), 201))
		check(exerciseListRequest(session, key, id, `{"version":1,"exercises":[`+blocks+`]}`), 200)
		check(completionRequest(session, key, id, `{"version":2}`), 200)
		return id
	}
	weighted := strings.Replace(fullSet, "false", "true", 1)
	run := withCardio(cardioBlock, `{"durationMinutes":17,"distanceMeters":null,"completed":true}`)
	source := finish(token, csrf, "2024-02-28", withSets(blockB, fullSet, completedSet)+","+withSets(blockA, weighted))
	finish(token, csrf, "2024-02-29", withSets(blockB, completedSet))
	latest := finish(token, csrf, "2024-02-29", withSets(blockA, weighted)+","+run)
	march := finish(token, csrf, "2024-03-01", withSets(blockB, completedSet))
	finish("previous-other", foreign, "2024-02-29", withSets(blockB, completedSet))
	checkComparisons(t, check(summaryRequest(token, source), 200), `[null,null]`)
	checkComparisons(t, check(summaryRequest(token, latest), 200), `[
		{"date":"2024-02-29","sets":[{"previous":{"number":1,"weightGrams":null,"reps":10},"weightGramsDelta":null,"repsDelta":-2}]},
		null
	]`)
	const marchComparison = `[{"date":"2024-02-29","sets":[{"previous":{"number":1,"weightGrams":62750,"reps":8},"weightGramsDelta":null,"repsDelta":2}]}]`
	checkComparisons(t, check(summaryRequest(token, march), 200), marchComparison)

	blocks := withSets(blockB, blankSet, fullSet) + "," + withSets(blockA, blankSet) + "," + cardioBlock
	started := check(workoutRequest(token, csrf, `{"utcOffsetMinutes":0,"date":"2024-02-29","exercises":[`+blocks+`]}`), 201)
	id := workoutID(started)
	const last = `[
		{"blockId":"10000000-0000-4000-8000-000000000002","date":"2024-02-29","sets":[
			{"id":"20000000-0000-4000-8000-000000000002","weightGrams":62750,"reps":8}]},
		{"blockId":"10000000-0000-4000-8000-000000000003","date":"2024-02-29","cardio":{"durationMinutes":17,"distanceMeters":null}}
	]`
	checkPrevious(t, started, last)
	const edit = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2024-02-29","notes":"","exercises":[
		{"position":1,"sets":[{"number":1,"weightGrams":64000,"reps":8}]},
		{"position":2,"cardio":{"durationMinutes":17,"distanceMeters":null}}]}`
	check(editSummaryRequest(token, csrf, latest, edit), 200)
	checkComparisons(t, check(summaryRequest(token, march), 200), strings.Replace(marchComparison, "62750", "64000", 1))
	checkPrevious(t, check(workoutRequest(token, "", ""), 200), strings.Replace(last, "62750", "64000", 1))

	moved := check(detailsRequest(token, csrf, id, `{"version":1,"date":"2024-02-28","name":"","notes":""}`), 200)
	checkPrevious(t, moved, `[
		{"blockId":"10000000-0000-4000-8000-000000000002","date":"2024-02-28","sets":[
			{"id":"20000000-0000-4000-8000-000000000001","weightGrams":null,"reps":10}]},
		{"blockId":"10000000-0000-4000-8000-000000000001","date":"2024-02-28","sets":[
			{"id":"20000000-0000-4000-8000-000000000002","weightGrams":62750,"reps":8}]}
	]`)
	check(cancellationRequest(token, csrf, id, `{"version":2}`), 204)

	// A repeated block with only a skipped set left must not inherit newer results.
	repeated := check(repeatRequest(token, csrf, source, `{"version":3,"utcOffsetMinutes":0}`), 201)
	extra := strings.Replace(blockA, "8000-000000000001", "8000-000000000004", 1)
	reordered := withSets(blockA, blankSet, fullSet) + "," + withSets(blockB, fullSet) + "," + cardioBlock + "," + withSets(extra, blankSet)
	saved := check(exerciseListRequest(token, csrf, workoutID(repeated), `{"version":1,"exercises":[`+reordered+`]}`), 200)
	checkPrevious(t, saved, `[
		{"blockId":"10000000-0000-4000-8000-000000000001","date":"2024-02-28","sets":[
			{"id":"20000000-0000-4000-8000-000000000001","weightGrams":62750,"reps":8}]},
		{"blockId":"10000000-0000-4000-8000-000000000003","date":"2024-02-29","cardio":{"durationMinutes":17,"distanceMeters":null}}
	]`)
	// A second tab can put the same UUIDs back after a conflict. The snapshot
	// must outlive removal of either the whole block or an individual set.
	repeatID := workoutID(repeated)
	check(exerciseListRequest(token, csrf, repeatID, `{"version":2,"exercises":[`+withSets(blockB, fullSet)+`]}`), 200)
	check(exerciseListRequest(token, csrf, repeatID, `{"version":2,"exercises":[`+reordered+`]}`), 409)
	restored := check(exerciseListRequest(token, csrf, repeatID, `{"version":3,"exercises":[`+reordered+`]}`), 200)
	if restored != strings.Replace(saved, `"version":2`, `"version":4`, 1) {
		t.Fatal("restoring removed blocks changed their previous results", restored)
	}

	faster := withCardio(cardioBlock, `{"durationMinutes":15,"distanceMeters":3000,"completed":true}`)
	heavier := strings.NewReplacer("62750", "65250", `"reps":8`, `"reps":10`).Replace(weighted)
	performed := withSets(blockA, completedSet, heavier) + "," + withSets(blockB, weighted) + "," + faster
	check(exerciseListRequest(token, csrf, repeatID, `{"version":4,"exercises":[`+performed+`]}`), 200)
	check(completionRequest(token, csrf, repeatID, `{"version":5}`), 200)
	check(summaryRequest("previous-other", repeatID), 404)
	const repeatedResults = `[
		{"date":"2024-02-28","sets":[{"previous":{"number":2,"weightGrams":62750,"reps":8},"weightGramsDelta":2500,"repsDelta":2}]},
		null,
		{"date":"2024-02-29","cardio":{"previous":{"durationMinutes":17,"distanceMeters":null},"durationMinutesDelta":-2,"distanceMetersDelta":null}}
	]`
	checkComparisons(t, check(summaryRequest(token, repeatID), 200), repeatedResults)
	const changeSource = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2024-02-27","notes":"","exercises":[
		{"position":1,"sets":[{"number":2,"weightGrams":null,"reps":12}]},
		{"position":2,"sets":[{"number":1,"weightGrams":64000,"reps":5}]}]}`
	check(editSummaryRequest(token, csrf, source, changeSource), 200)
	checkComparisons(t, check(summaryRequest(token, repeatID), 200), repeatedResults)
	check(deleteSummaryRequest(token, csrf, source, "4"), 204)
	checkComparisons(t, check(summaryRequest(token, repeatID), 200), repeatedResults)
	check(deleteSummaryRequest(token, csrf, latest, "4"), 204)
	checkComparisons(t, check(summaryRequest(token, repeatID), 200), `[
		{"date":"2024-02-28","sets":[{"previous":{"number":2,"weightGrams":62750,"reps":8},"weightGramsDelta":2500,"repsDelta":2}]},
		null,null
	]`)

	// Skipped blocks and sets on both sides must still count towards their positions.
	prior := finish(token, csrf, "2024-04-15", withSets(blockB, weighted)+","+withSets(blockA, blankSet, heavier)+","+faster)
	longer := strings.Replace(faster, "3000", "3200", 1)
	next := finish(token, csrf, "2024-04-18", withSets(blockB, fullSet)+","+withSets(blockA, blankSet, weighted)+","+longer)
	checkComparisons(t, check(summaryRequest(token, next), 200), `[
		{"date":"2024-04-15","sets":[{"previous":{"number":2,"weightGrams":65250,"reps":10},"weightGramsDelta":-2500,"repsDelta":-2}]},
		{"date":"2024-04-15","cardio":{"previous":{"durationMinutes":15,"distanceMeters":3000},"durationMinutesDelta":0,"distanceMetersDelta":200}}
	]`)
	check(editSummaryRequest(token, csrf, prior, `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2024-04-19","notes":"","exercises":[
		{"position":1,"sets":[{"number":1,"weightGrams":62750,"reps":8}]},
		{"position":2,"sets":[{"number":2,"weightGrams":65250,"reps":10}]},
		{"position":3,"cardio":{"durationMinutes":15,"distanceMeters":3000}}]}`), 200)
	checkComparisons(t, check(summaryRequest(token, next), 200), `[null,null]`)

	t.Run("personal records use all earlier completed sets, independently of comparisons", func(t *testing.T) {
		squat := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"3"`, 1)
		second := strings.Replace(blockB, `"exerciseId":"1"`, `"exerciseId":"3"`, 1)
		set := func(n, grams, reps int) string {
			return fmt.Sprintf(`{"id":"20000000-0000-4000-8000-%012d","weightGrams":%d,"reps":%d,"completed":true}`, n, grams, reps)
		}
		wantRecords := func(response, expected string) {
			t.Helper()
			var summary struct{ PersonalRecords any }
			var want any
			if err := json.Unmarshal([]byte(response), &summary); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal([]byte(expected), &want); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(summary.PersonalRecords, want) {
				t.Fatalf("personal records: got %v, want %s", summary.PersonalRecords, expected)
			}
		}
		first := finish(token, csrf, "2025-01-11", withSets(squat, set(1, 80000, 6)))
		wantRecords(check(summaryRequest(token, first), 200), "null")
		finish("previous-other", foreign, "2025-01-12", withSets(squat, set(1, 90000, 20)))
		finish(token, csrf, "2025-01-15", withSets(squat, set(1, 77500, 10)))
		skipped := strings.Replace(set(2, 99000, 22), "true", "false", 1)
		current := finish(token, csrf, "2025-01-18", withSets(squat, skipped, set(3, 82500, 6))+","+
			withSets(second, set(4, 82500, 4), set(5, 60000, 12))+","+run)
		const records = `{"3":{
			"weightGrams":{"previousValue":80000,"previousDate":"2025-01-11","improvement":{"position":1,"number":2,"value":82500}},
			"reps":{"previousValue":10,"previousDate":"2025-01-15","improvement":{"position":2,"number":2,"value":12}}}}`
		wantRecords(check(summaryRequest(token, current), 200), records)
		// A later session on the same day repeats both bests in one set.
		tie := finish(token, csrf, "2025-01-18", withSets(squat, set(1, 82500, 12)))
		wantRecords(check(summaryRequest(token, tie), 200), `{"3":{
			"weightGrams":{"previousValue":82500,"previousDate":"2025-01-18"},
			"reps":{"previousValue":12,"previousDate":"2025-01-18"}}}`)
		wantRecords(check(summaryRequest(token, current), 200), records)

		// Re-reading history must see corrections and deletions, even after a later workout.
		const edit = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2025-01-11","notes":"",
			"exercises":[{"position":1,"sets":[{"number":1,"weightGrams":85000,"reps":6}]}]}`
		check(editSummaryRequest(token, csrf, first, edit), 200)
		wantRecords(check(summaryRequest(token, current), 200), `{"3":{
			"weightGrams":{"previousValue":85000,"previousDate":"2025-01-11"},
			"reps":{"previousValue":10,"previousDate":"2025-01-15","improvement":{"position":2,"number":2,"value":12}}}}`)
		check(deleteSummaryRequest(token, csrf, first, "4"), 204)
		check(deleteSummaryRequest(token, csrf, current, "3"), 204)
		const both = `{"3":{
			"weightGrams":{"previousValue":77500,"previousDate":"2025-01-15","improvement":{"position":1,"number":1,"value":82500}},
			"reps":{"previousValue":10,"previousDate":"2025-01-15","improvement":{"position":1,"number":1,"value":12}}}}`
		wantRecords(check(summaryRequest(token, tie), 200), both)
		// Clearing the weight keeps only the reps improvement, including in the PUT response.
		const clearWeight = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2025-01-18","notes":"",
			"exercises":[{"position":1,"sets":[{"number":1,"weightGrams":null,"reps":12}]}]}`
		wantRecords(check(editSummaryRequest(token, csrf, tie, clearWeight), 200), `{"3":{
			"weightGrams":{"previousValue":77500,"previousDate":"2025-01-15"},
			"reps":{"previousValue":10,"previousDate":"2025-01-15","improvement":{"position":1,"number":1,"value":12}}}}`)
		// Moving the workout before its baseline removes both records.
		move := strings.NewReplacer(`"version":3`, `"version":4`, "2025-01-18", "2025-01-11").Replace(clearWeight)
		wantRecords(check(editSummaryRequest(token, csrf, tie, move), 200), "null")
		// With no prior weight, only the highest reps set can break a record.
		next := finish(token, csrf, "2025-01-12", withSets(squat, set(1, 60000, 13), set(2, 50000, 15)))
		wantRecords(check(summaryRequest(token, next), 200), `{"3":{
			"reps":{"previousValue":12,"previousDate":"2025-01-11","improvement":{"position":1,"number":2,"value":15}}}}`)

		// Removing a marked set before completion must leave only the weight record.
		id := workoutID(check(workoutRequest(token, csrf, `{"utcOffsetMinutes":0,"date":"2025-01-20"}`), 201))
		weight := set(1, 82500, 6)
		check(exerciseListRequest(token, csrf, id, `{"version":1,"exercises":[`+withSets(squat, weight, set(2, 40000, 16))+`]}`), 200)
		check(exerciseListRequest(token, csrf, id, `{"version":2,"exercises":[`+withSets(squat, weight)+`]}`), 200)
		check(completionRequest(token, csrf, id, `{"version":3}`), 200)
		wantRecords(check(summaryRequest(token, id), 200), `{"3":{
			"weightGrams":{"previousValue":77500,"previousDate":"2025-01-15","improvement":{"position":1,"number":1,"value":82500}},
			"reps":{"previousValue":15,"previousDate":"2025-01-12"}}}`)
	})

	t.Run("compare whole workout volumes", func(t *testing.T) {
		bench := strings.Replace(blockB, `"exerciseId":"1"`, `"exerciseId":"18"`, 1)
		first := strings.Replace(completedSet, "null", "60000", 1)
		second := strings.Replace(weighted, "62750", "70000", 1)
		finish(token, csrf, "2024-12-15", withSets(blockA, strings.Replace(completedSet, "null", "100000", 1)))
		finish("previous-other", foreign, "2024-12-16", withSets(blockA, weighted))
		current := finish(token, csrf, "2024-12-18", withSets(bench, first, second)+","+run)
		wantComparison := func(response, expected string) {
			t.Helper()
			var summary struct{ Volume struct{ Comparison any } }
			var want any
			if err := json.Unmarshal([]byte(response), &summary); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal([]byte(expected), &want); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(summary.Volume.Comparison, want) {
				t.Fatalf("volume comparison: got %v, want %s", summary.Volume.Comparison, expected)
			}
		}
		wantComparison(check(summaryRequest(token, current), 200),
			`{"date":"2024-12-15","grams":"1000000","countedSets":1,"completedSets":1,"deltaGrams":"160000"}`)
		// Inserting an earlier session changes the baseline, even without usable weights.
		missing := finish(token, csrf, "2024-12-17", withSets(bench, completedSet))
		wantComparison(check(summaryRequest(token, current), 200),
			`{"date":"2024-12-17","grams":null,"countedSets":0,"completedSets":1,"deltaGrams":null}`)
		partial := finish(token, csrf, "2024-12-17", withSets(bench, completedSet, second))
		wantComparison(check(summaryRequest(token, current), 200),
			`{"date":"2024-12-17","grams":"560000","countedSets":1,"completedSets":2,"deltaGrams":null}`)
		check(deleteSummaryRequest(token, csrf, partial, "3"), 204)
		const move = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2024-12-19","notes":"",
			"exercises":[{"position":1,"sets":[{"number":1,"weightGrams":100000,"reps":10}]}]}`
		wantComparison(check(editSummaryRequest(token, csrf, missing, move), 200),
			`{"date":"2024-12-18","grams":"1160000","countedSets":2,"completedSets":2,"deltaGrams":"-160000"}`)
		equal := finish(token, csrf, "2024-12-19", withSets(bench, strings.Replace(completedSet, "null", "100000", 1)))
		wantComparison(check(summaryRequest(token, equal), 200),
			`{"date":"2024-12-19","grams":"1000000","countedSets":1,"completedSets":1,"deltaGrams":"0"}`)
		finish(token, csrf, "2024-12-20", run)
		afterRun := finish(token, csrf, "2024-12-21", withSets(bench, first))
		wantComparison(check(summaryRequest(token, afterRun), 200),
			`{"date":"2024-12-20","grams":null,"countedSets":0,"completedSets":0,"deltaGrams":null}`)
	})
}
