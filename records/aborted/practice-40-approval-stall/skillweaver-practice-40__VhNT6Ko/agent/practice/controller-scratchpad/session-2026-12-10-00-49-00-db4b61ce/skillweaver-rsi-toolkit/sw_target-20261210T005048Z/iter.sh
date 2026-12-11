#!/bin/bash
# Controller helper for the SkillWeaver run: mechanical steps only.
# usage: iter.sh <n> prepare        go home, save page.txt/page.png, draw u, pick-test, write choose.json
#        iter.sh <n> before-cell    verify-runtime + state/lib fingerprints
#        iter.sh <n> after-cell      state-diff, library fingerprint, trace-audit, tool-call list
#        iter.sh <n> mkws <taskfile> create workspace, README, print path
#        iter.sh <n> reply <role>    role-reply from the role trace, audit it
#        iter.sh <n> fingerprint    library + state fingerprint summary
set -u
N="$1"; STEP="$2"; shift 2
PD=/opt/penguin-bench/home/projects/default_project
OUT="$PD/agents/sw_controller/scratchpad/session-2026-12-10-00-49-00-db4b61ce/skillweaver-rsi-toolkit/sw_target-20261210T005048Z"
TOOL="node $PD/agents/sw_controller/agent_state/skills/skillweaver-rsi-toolkit/scripts/skillweaver.mjs"
STATE="$PD/agents/sw_target/agent_state"
LIB="$STATE/skills/skillweaver-apis"
APIS="$LIB/apis"
I="$OUT/iter_$N"
mkdir -p "$I"
digest() { node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).digest)' "$1"; }

case "$STEP" in
  prepare)
    penguin browser open http://localhost:7770 >/dev/null 2>&1
    sleep 2
    penguin browser scan --text --max-chars 12000 > "$I/page.txt" 2>&1
    ( cd "$I" && timeout 60 penguin browser screenshot -o page.png >/dev/null 2>&1 ); [ -f "$I/page.png" ] && echo "screenshot: yes" || echo "screenshot: none"
    U=$(node -e 'console.log(Math.random())')
    PICK=$($TOOL pick-test "$APIS" --seed "$N")
    NAME=$(node -e 'console.log(JSON.parse(process.argv[1]).name ?? "null")' "$PICK")
    DEC=explore
    if node -e 'process.exit(parseFloat(process.argv[1]) < parseFloat(process.argv[2]) ? 0 : 1)' "$U" 0.5 && [ "$NAME" != "null" ]; then DEC=test; fi
    node -e '
      const fs = require("fs");
      const [u, pick, dec, n, file] = process.argv.slice(1);
      fs.writeFileSync(file, JSON.stringify({ iteration: Number(n), u: Number(u), test_probability: 0.5, decision: dec, pick: JSON.parse(pick) }, null, 2) + "\n");
    ' "$U" "$PICK" "$DEC" "$N" "$I/choose.json"
    cat "$I/choose.json"
    echo "u=$U decision=$DEC pick=$PICK"
    ;;
  before-cell)
    $TOOL verify-runtime "$APIS"
    $TOOL fingerprint "$STATE" > "$I/state-before.json"
    $TOOL fingerprint "$LIB" > "$I/lib-before-cell.json"
    echo "lib-before $(digest "$I/lib-before-cell.json")"
    ;;
  after-cell)
    $TOOL fingerprint "$STATE" > "$I/state-after.json"
    $TOOL fingerprint "$LIB" > "$I/lib-after-cell.json"
    echo "state-diff: $($TOOL state-diff "$I/state-before.json" "$I/state-after.json")"
    echo "lib-before $(digest "$I/lib-before-cell.json")"
    echo "lib-after  $(digest "$I/lib-after-cell.json")"
    TR="$PD/agents/sw_target/traces/$(date -u +%Y-%m-%d)/$(cat "$I/session.txt" 2>/dev/null)_001.jsonl"
    echo "trace-audit: $($TOOL trace-audit "$TR" --site http://localhost:7770)"
    node -e '
      const fs=require("fs");
      for(const l of fs.readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean)){const r=JSON.parse(l);if(r.type!=="model_msg")continue;const m=r.payload;
       if(m.type==="tool_call"){console.log("TOOL:",m.name,"|",(m.arguments||"").replace(/\s+/g," ").slice(0,240));}
      }' "$TR"
    ;;
  mkws)
    TASKFILE="$1"
    WS="$PD/agents/sw_target/workspaces/iter$N-$(date -u +%Y%m%dT%H%M%SZ)"
    mkdir -p "$WS"
    cp "$TASKFILE" "$WS/README.md"
    cp "$TASKFILE" "$I/practice-README.md"
    echo "$WS" > "$I/workspace.txt"
    echo "$WS"
    ;;
  reply)
    ROLE="$1"
    TR="$PD/agents/sw_controller/traces/$(date -u +%Y-%m-%d)/$(cat "$I/${ROLE}-session.txt")_001.jsonl"
    $TOOL role-reply "$TR" > "$I/${ROLE}-reply.json"; RC=$?
    echo "role-reply exit=$RC -> $I/${ROLE}-reply.json"
    echo "trace-audit: $($TOOL trace-audit "$TR" --site http://localhost:7770)"
    echo "lib $(digest <($TOOL fingerprint "$LIB") 2>/dev/null || true)"
    exit $RC
    ;;
  fingerprint)
    echo "lib $(digest <($TOOL fingerprint "$LIB"))"
    echo "state $(digest <($TOOL fingerprint "$STATE"))"
    ;;
  *)
    echo "unknown step $STEP" >&2; exit 2
    ;;
esac
