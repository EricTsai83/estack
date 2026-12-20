#!/usr/bin/env bash
set -euo pipefail
git init -q -b main .
git -c user.name=Fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit --allow-empty -qm "Initial state"
