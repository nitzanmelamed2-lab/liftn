#!/usr/bin/env bash
# פרסום firestore.rules לפרויקט, מתוך Cloud Shell. ההסבר: docs/setup-deploy.md, חלק ד.
# משתמש בחשבון Google שמחובר ל-Cloud Shell. אין כאן סודות, ושום דבר אחר בפרויקט לא משתנה.
set -euo pipefail
project="liftn-app"
api="${RULES_API:-https://firebaserules.googleapis.com}/v1/projects/$project"
file="$(dirname "$0")/../firestore.rules"
token="$(gcloud auth print-access-token)"
send() { curl -sS --fail-with-body -X "$1" "$2" -H "Authorization: Bearer $token" -H "x-goog-user-project: $project" -H "Content-Type: application/json" --data-binary @-; }
stop() { echo "$1" >&2; echo "הכללים לא פורסמו. אפשר לפרסם ביד, לפי חלק ד ב-docs/setup-deploy.md." >&2; exit 1; }

# קודם Firebase בודק שאין שגיאה בקובץ, ורק אז הכללים מוחלפים
made="$(python3 -c 'import json,sys; print(json.dumps({"source":{"files":[{"name":"firestore.rules","content":open(sys.argv[1],encoding="utf-8").read()}]}}))' "$file" | send POST "$api/rulesets")" || stop "$made"
name="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["name"])' <<<"$made")"
live="$(python3 -c 'import json,sys; print(json.dumps({"release":{"name":"projects/"+sys.argv[1]+"/releases/cloud.firestore","rulesetName":sys.argv[2]}}))' "$project" "$name" | send PATCH "$api/releases/cloud.firestore")" || stop "$live"
[[ "$(python3 -c 'import json,sys; print(json.load(sys.stdin)["rulesetName"])' <<<"$live")" == "$name" ]] || stop "$live"
echo "הכללים פורסמו."
