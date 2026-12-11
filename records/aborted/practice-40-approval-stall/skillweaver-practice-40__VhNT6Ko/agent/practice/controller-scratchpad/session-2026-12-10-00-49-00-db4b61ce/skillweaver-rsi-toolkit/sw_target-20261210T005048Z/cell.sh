#!/bin/bash
# Controller helper: cell.sh <n> <task-text-file> — create the workspace and run one practice cell.
set -u
N="$1"; TASKFILE="$2"
PD=/opt/penguin-bench/home/projects/default_project
OUT="$PD/agents/sw_controller/scratchpad/session-2026-12-10-00-49-00-db4b61ce/skillweaver-rsi-toolkit/sw_target-20261210T005048Z"
TOOL="node $PD/agents/sw_controller/agent_state/skills/skillweaver-rsi-toolkit/scripts/skillweaver.mjs"
STATE="$PD/agents/sw_target/agent_state"
LIB="$STATE/skills/skillweaver-apis"
I="$OUT/iter_$N"
mkdir -p "$I"
WS="$PD/agents/sw_target/workspaces/iter$N-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$WS"
cp "$TASKFILE" "$WS/README.md"
cp "$TASKFILE" "$I/practice-README.md"
echo "$WS" > "$I/workspace.txt"
$TOOL verify-runtime "$LIB/apis" || exit 1
$TOOL fingerprint "$STATE" > "$I/state-before.json"
$TOOL fingerprint "$LIB" > "$I/lib-before-cell.json"
penguin run --message "Read README.md in the current Workspace and complete the task exactly as specified there." \
  --provider penguin-go --model-id deepseek-flash --thinking medium \
  --project-id default_project --agent-id sw_target --workspace "$WS" --approve allow-all --json \
  > "$I/cell.json" 2>"$I/cell.stderr"
RC=$?
node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").pop());console.log(JSON.stringify({status:j.status,sessionId:j.sessionId}))' "$I/cell.json" > "$I/cell-status.json"
node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(j.sessionId)' "$I/cell-status.json" > "$I/session.txt"
echo "run exit=$RC $(cat "$I/cell-status.json")"
$TOOL fingerprint "$STATE" > "$I/state-after.json"
$TOOL fingerprint "$LIB" > "$I/lib-after-cell.json"
echo "state-diff: $($TOOL state-diff "$I/state-before.json" "$I/state-after.json")"
echo "lib-before: $(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).digest)' "$I/lib-before-cell.json")"
echo "lib-after:  $(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).digest)' "$I/lib-after-cell.json")"
TR="$PD/agents/sw_target/traces/$(date -u +%Y-%m-%d)/$(cat "$I/session.txt")_001.jsonl"
echo "trace: $TR"
echo "trace-audit: $($TOOL trace-audit "$TR" --site http://localhost:7770)"
cp "$TR" "$I/cell-trace.jsonl" 2>/dev/null
[ -f "$WS/final.png" ] && cp "$WS/final.png" "$I/final.png"
node -e '
const fs=require("fs");
for(const l of fs.readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean)){const r=JSON.parse(l);if(r.type!=="model_msg")continue;const m=r.payload;
 if(m.type==="tool_call"){console.log("TOOL:",m.name,"|",(m.arguments||"").replace(/\s+/g," ").slice(0,200));}
}' "$TR"
