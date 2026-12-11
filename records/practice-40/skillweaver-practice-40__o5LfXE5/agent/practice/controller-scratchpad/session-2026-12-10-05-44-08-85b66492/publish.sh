#!/bin/bash
# Publish record for iteration N: bump versions, snapshot, copy library to OUT.
# Usage: publish.sh N "iter_N: [names...]"
source /opt/penguin-bench/home/projects/default_project/agents/sw_controller/scratchpad/session-2026-12-10-05-44-08-85b66492/env.sh
N=$1
$TOOL index $APIS
NEWSKILL=$(python3 - "$LIBRARY/SKILL.md" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
m=re.search(r'^version: (.+)$', s, re.M)
cur=m.group(1).strip()
today="2026.12.10"
if cur.startswith(today+"."):
    n=int(cur.rsplit(".",1)[1])+1
    new=f"{today}.{n}"
else:
    new=f"{today}.1"
s=s[:m.start(1)]+new+s[m.end(1):]
open(p,"w").write(s)
print(new)
PY
)
CURV=$(grep -m1 '^version: ' $STATE/system_config.yaml | sed 's/version: //')
NEWV=$((CURV+1))
python3 - "$STATE/system_config.yaml" "$NEWV" <<'PY'
import re,sys
p,v=sys.argv[1],sys.argv[2]
s=open(p).read()
s=re.sub(r'^version: .*$', f'version: {v}', s, count=1, flags=re.M)
open(p,"w").write(s)
PY
grep -m1 '^version' $STATE/system_config.yaml; grep -m1 '^version' $LIBRARY/SKILL.md
tar --exclude=./.vault.toml -czf $T/snapshots/v$NEWV.tar.gz -C $STATE .
mkdir -p $OUT/library/v$NEWV && cp -r $LIBRARY/. $OUT/library/v$NEWV/
D=$( $TOOL fingerprint $APIS | python3 -c 'import json,sys;print(json.load(sys.stdin)["digest"])' )
echo "{\"state_version\": $NEWV, \"skill_version\": \"$NEWSKILL\", \"library_fingerprint\": \"$D\"}" > $OUT/.last-publish.json
cat $OUT/.last-publish.json
