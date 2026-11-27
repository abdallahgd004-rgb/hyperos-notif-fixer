#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Please install Node.js 18+ from https://nodejs.org/"
  exit 1
fi

echo "Starting HyperOS Notification Fixer..."
node server.js
