#!/bin/bash
# Rewrite OUT/state.yaml from the real State (version, skill version, fingerprint) and the log file.
source /opt/penguin-bench/home/projects/default_project/agents/sw_controller/scratchpad/session-2026-12-10-05-44-08-85b66492/env.sh
NEXT=$1
SV=$(grep -m1 '^version: ' $STATE/system_config.yaml | sed 's/version: //')
KV=$(grep -m1 '^version: ' $LIBRARY/SKILL.md | sed 's/version: //' | tr -d '"')
FP=$( $TOOL fingerprint $APIS | python3 -c 'import json,sys;print(json.load(sys.stdin)["digest"])' )
{
echo "next_iteration: $NEXT"
echo "phase: practice"
echo "state_version: $SV"
echo "skill_version: \"$KV\""
echo "library_fingerprint: $FP"
echo "published:"
cat $OUT/published.yaml 2>/dev/null
echo "stopped: null"
} > $OUT/state.yaml
cat $OUT/state.yaml
