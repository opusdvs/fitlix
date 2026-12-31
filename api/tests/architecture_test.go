package tests

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// ADR-0001. Only the composition root connects different modules. Their
// application and domain packages must also stay independent of HTTP and SQL.
func allowedDependency(module, layer, dep string) bool {
	const internal = "github.com/opusdvs/fitlix/api/internal/"
	local, project := strings.CutPrefix(dep, internal)
	if layer == "domain" || layer == "application" {
		if project {
			return local == module+"/domain" || local == module+"/"+layer
		}
		return !strings.HasPrefix(dep, "net/http") && !strings.HasPrefix(dep, "database/sql") &&
			!strings.HasPrefix(dep, "github.com/jackc/pgx/")
	}
	if !project || module == "app" || strings.HasPrefix(local, "platform/") {
		return true
	}
	if strings.HasPrefix(local, module+"/adapters/") {
		return local == module+"/"+layer
	}
	return strings.HasPrefix(local, module+"/")
}

func TestModuleBoundaries(t *testing.T) {
	files := token.NewFileSet()
	for _, module := range []string{"identity", "exercises", "workouts", "platform", "app"} {
		root := filepath.Join("..", "internal", module)
		err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
			if err != nil || entry.IsDir() || !strings.HasSuffix(path, ".go") {
				return err
			}
			file, err := parser.ParseFile(files, path, nil, parser.SkipObjectResolution)
			if err != nil {
				return err
			}
			layer, err := filepath.Rel(root, filepath.Dir(path))
			if err != nil {
				return err
			}
			layer = filepath.ToSlash(layer)
			for _, spec := range file.Imports {
				dep, err := strconv.Unquote(spec.Path.Value)
				if err != nil {
					return err
				}
				if !allowedDependency(module, layer, dep) {
					t.Errorf("%s: %s/%s cannot import %s", files.Position(spec.Pos()), module, layer, dep)
				}
			}
			if !strings.HasSuffix(path, "_test.go") {
				checkSchemaOwnership(t, files, file, module, layer)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

// Check schema-qualified table names in SQL literals, including joins and subqueries.
var tableReference = regexp.MustCompile(`(?i)\b(?:from|join|into|update|using|table|truncate)\s+(?:only\s+)?"?(identity|exercises|workouts)"?\s*\.`)

func checkSchemaOwnership(t *testing.T, files *token.FileSet, file *ast.File, module, layer string) {
	ast.Inspect(file, func(node ast.Node) bool {
		lit, ok := node.(*ast.BasicLit)
		if !ok || lit.Kind != token.STRING {
			return true
		}
		sql, err := strconv.Unquote(lit.Value)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range tableReference.FindAllStringSubmatch(sql, -1) {
			if layer != "adapters/postgres" || !strings.EqualFold(match[1], module) {
				t.Errorf("%s: only %s/adapters/postgres may query schema %s", files.Position(lit.Pos()), match[1], match[1])
			}
		}
		return true
	})
}
