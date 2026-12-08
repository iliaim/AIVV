## Single Finding Schema

```json
{
  "finding_id": "F001",
  "domain": "code",
  "category": "code-bug",
  "original_finding": "MAJOR: Missing input validation in save_task()",
  "related_findings": [],
  "shared_root_cause": false,

  "root_cause_analysis": {
    "surface_symptom": "save_task() accepts user input without validation",
    "problem_specification": {
      "is_what": "save_task() accepts any string as task name without type or length validation",
      "is_where": "scripts/dashboard/blueprints/task_management.py:142",
      "is_when": "On any POST /task request — no conditional; always missing",
      "is_not_what": "Projects endpoint has schema validation via Flask-WTF",
      "is_not_where": "scripts/dashboard/blueprints/projects.py — validates form input",
      "boundary_explanation": "projects.py was written after Flask-WTF was added to the project; task_management.py predates it and was never updated"
    },
    "hypotheses": [
      {
        "hypothesis": "The project never adopted input validation",
        "prediction_if_true": "No endpoint uses a validation library",
        "discriminating_check": "projects.py:87 validates through a Flask-WTF form",
        "result": "refuted"
      },
      {
        "hypothesis": "Endpoints written before Flask-WTF were never migrated",
        "prediction_if_true": "Every unvalidated endpoint predates the Flask-WTF commit; every later one validates",
        "discriminating_check": "git --no-pager log --follow on each endpoint file against the commit adding Flask-WTF",
        "result": "supported"
      }
    ],
    "why_1": "save_task() reads request.json directly instead of a Flask-WTF form",
    "why_2": "task_management.py predates the project's adoption of Flask-WTF",
    "why_3": "Adopting Flask-WTF changed new endpoints only; the four older endpoints were never migrated, so two input-handling paths coexist",
    "root_cause": "The project's validation mechanism (Flask-WTF forms) was adopted without migrating the endpoints written before it, leaving a second, unvalidated input path at four sites",
    "root_cause_category": "design-flaw",
    "confidence": "high",
    "verification_method": "code-trace",
    "verification_evidence": "scripts/dashboard/blueprints/task_management.py:142",
    "evidence": [],
    "class_signature": "request\\.(json|form)\\[",
    "scope_search_seed": null
  },

  "codebase_scan": {
    "similar_patterns_found": 4,
    "locations": [
      "scripts/dashboard/blueprints/task_management.py:142",
      "scripts/dashboard/blueprints/approvals.py:203",
      "scripts/dashboard/server.py:445",
      "scripts/dashboard/server.py:512"
    ],
    "pattern_description": "Direct use of request.json/request.form instead of a Flask-WTF form",
    "systemic_assessment": "Systemic — every endpoint older than the Flask-WTF adoption, 4 locations across 3 files"
  },

  "incident_context": {
    "introduced_by": {
      "last_commit_sha": "<commit-sha>",
      "last_commit_message": "feat: add task management endpoints",
      "last_commit_author": "dev@example.com",
      "last_commit_date": "2026-03-15T14:22:00Z",
      "blame_lines_touched": [142],
      "confidence": "programmatic"
    },
    "detection_failure": "No test covers the task_management.py endpoint, and nothing tracked which endpoints were still on the old input path",
    "contributing_factors": [
      {
        "factor": "Flask-WTF added to project after task_management.py was written; no retrofit pass performed",
        "factor_type": "process"
      }
    ]
  },

  "best_practices": {
    "industry_standard": "OWASP Input Validation Cheat Sheet: validate all input at system boundaries using allowlists",
    "relevant_sources": ["OWASP Top 10 A03:2021 Injection", "Flask-WTF validation patterns"],
    "current_vs_recommended": "Current: four endpoints pass raw request.json to processing. Recommended: every endpoint uses the project's existing Flask-WTF forms."
  },

  "confidence_gap": "Unclear whether empty-string and null-object are both expected inputs",
  "confidence_gap_shape": "context-shaped",

  "fix_proposal": {
    "approach": "strategic",
    "description": "Migrate the four remaining endpoints to Flask-WTF forms, following projects.py, so the project has one input-handling path",
    "net_complexity": "Removes the second, unvalidated input path at four sites; adds three small form classes in the existing pattern; no new mechanism",
    "verbatim_doc_content": null,
    "files_to_modify": [
      "scripts/dashboard/blueprints/task_management.py",
      "scripts/dashboard/blueprints/approvals.py",
      "scripts/dashboard/server.py"
    ],
    "estimated_scope": "medium",
    "risks": [
      "Form validation could reject inputs the old path accepted; confirm expected inputs first (see confidence_gap)"
    ],
    "alternatives_considered": [
      {
        "approach": "Fix only the reported endpoint",
        "rejected_because": "Leaves other endpoints vulnerable — treats symptom not root cause"
      }
    ],
    "approach_id": "A1",
    "alternative_approaches": [
      {
        "approach_id": "A1",
        "description": "Migrate the four endpoints to the existing Flask-WTF forms",
        "addresses_root_cause": true,
        "trade_offs": {
          "pros": ["Leaves one input-handling path", "Reuses the mechanism new endpoints already follow"],
          "cons": ["Touches three files"]
        },
        "estimated_scope": "medium",
        "recommended": true
      },
      {
        "approach_id": "A2",
        "description": "Add a new validate_input() decorator and a pre-commit hook that flags direct request.json use",
        "addresses_root_cause": false,
        "trade_offs": {
          "pros": ["One wrapper call per endpoint"],
          "cons": ["Adds a third input-handling mechanism beside Flask-WTF", "Adds a hook to maintain while the old path still exists"]
        },
        "estimated_scope": "small",
        "recommended": false
      }
    ]
  },

  "prevention_plan": {
    "mechanism": "none-new",
    "rationale": "fix-eliminates-class",
    "description": "After migration no endpoint uses the old input path, and new endpoints already follow the Flask-WTF pattern in projects.py"
  },

  "prerequisite_probe": {
    "ran": false,
    "categories_checked": [],
    "findings": []
  },

  "verdict": "fix-required"
}
```
