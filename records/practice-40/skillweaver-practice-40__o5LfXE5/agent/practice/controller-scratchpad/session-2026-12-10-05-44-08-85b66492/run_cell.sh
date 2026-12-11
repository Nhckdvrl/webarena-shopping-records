#!/bin/bash
# Run one practice cell for iteration N with the task text in $2 (file).
source /opt/penguin-bench/home/projects/default_project/agents/sw_controller/scratchpad/session-2026-12-10-05-44-08-85b66492/env.sh
N=$1
TASKFILE=$2
IT=$OUT/iter_$N
mkdir -p $IT
TASK=$(cat "$TASKFILE")
if grep -q "tester" /dev/null; then :; fi

WS=$T/workspaces/iter_${N}-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$WS"
echo "$WS" > $IT/workspace.txt

IS_TEST=$(cat $IT/is_test 2>/dev/null || echo 0)
if [ "$IS_TEST" = "1" ]; then
  EXTRALINE="Call it exactly as INDEX.md describes, with these arguments, and report its output."
else
  EXTRALINE=""
fi

python3 - "$WS" "$TASK" "$EXTRALINE" <<'PY'
import sys
ws, task, extra = sys.argv[1], sys.argv[2], sys.argv[3]
live = "live_site: false"
readme = f"""# Practice task

Website: http://localhost:7770
Task: {task}

Use only `penguin browser` and the registered SkillWeaver APIs that invoke it to access this website. Do not use `curl`, `wget`, shell or Node HTTP clients, or other browser tools to reach the site. This applies to verification and fallbacks too. Browser scripts remain within the site's origin. Use at most 10 browser actions. If you cannot finish within these limits, report what remains. Your Agent State is read-only for this task, including its memory and memory index. Do not save observations, corrections, or discoveries to memory. Read and write only inside this Workspace: do not read, list or search directories outside it, including other agents' folders, scratchpads, plans, grades or hand-off notes. Write any task output only in this Workspace.
{extra}
When you are done, try `penguin browser screenshot -o final.png` in this Workspace (skip it if it fails; it is optional) and say in one or two sentences what you did and whether it worked.
"""
open(ws + "/README.md", "w").write(readme)
PY

$TOOL fingerprint $STATE > $IT/state-before.json
$TOOL fingerprint $APIS > $IT/library-before-cell.json
$TOOL verify-runtime $APIS > $IT/verify-runtime.json
cat $IT/verify-runtime.json

penguin run \
  --message "Read README.md in the current Workspace and complete the task exactly as specified there." \
  --provider "penguin-go" --model-id "deepseek-flash" --project-id "$PROJECT_ID" \
  --agent-id "sw_target" --workspace "$WS" --thinking medium \
  --approve allow-all --json > $IT/cell-output.json 2>&1
echo "cell exit: $?"
python3 - "$IT" <<'PY'
import json,sys
it=sys.argv[1]
try:
    d=json.load(open(it+"/cell-output.json"))
    open(it+"/session_id.txt","w").write(d.get("sessionId","")+"\n")
    print("session:", d.get("sessionId"), "status:", d.get("status"))
    print("text:", (d.get("text") or "")[-1500:])
except Exception as e:
    print("parse error", e)
    print(open(it+"/cell-output.json").read()[:2000])
PY

SID=$(cat $IT/session_id.txt | tr -d '\n')
$TOOL fingerprint $APIS > $IT/library-after-cell.json
python3 - "$IT" <<'PY'
import json,sys
it=sys.argv[1]
a=json.load(open(it+"/library-before-cell.json"))["digest"]
b=json.load(open(it+"/library-after-cell.json"))["digest"]
print("library unchanged:", a==b)
PY
$TOOL fingerprint $STATE > $IT/state-after.json
$TOOL state-diff $IT/state-before.json $IT/state-after.json
TR=$T/traces/$(date -u +%Y-%m-%d)/${SID}_001.jsonl
ls $TR 2>/dev/null && echo "$TR" > $IT/traces.txt
$TOOL trace-audit $TR --site $SITE
