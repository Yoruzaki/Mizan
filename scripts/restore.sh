#!/bin/sh
set -eu
exec node /scripts/archive.cjs restore "$1" "$2"
