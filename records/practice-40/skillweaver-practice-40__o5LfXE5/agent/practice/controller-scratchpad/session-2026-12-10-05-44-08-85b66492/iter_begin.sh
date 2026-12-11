#!/bin/bash
# Start iteration N: go home, save page text + screenshot, draw u, pick test.
source /opt/penguin-bench/home/projects/default_project/agents/sw_controller/scratchpad/session-2026-12-10-05-44-08-85b66492/env.sh
N=$1
IT=$OUT/iter_$N
mkdir -p $IT
penguin browser open $SITE >/dev/null 2>&1
sleep 2
penguin browser scan --text --max-chars 12000 > $IT/page.txt 2>&1
if penguin browser screenshot -o $IT/page.png >/dev/null 2>&1; then echo "screenshot ok"; else echo "screenshot: none"; fi
node -e 'console.log(Math.random())' > $IT/u.txt
U=$(cat $IT/u.txt)
$TOOL pick-test $APIS --seed $N > $IT/pick-test.json
echo "u=$U"; cat $IT/pick-test.json
$TOOL fingerprint $APIS | python3 -c 'import json,sys;print(json.load(sys.stdin)["digest"])' > $IT/lib-digest-before-roles.txt
