#!/usr/bin/env bash
# Kiosk Till Print Bridge: install from Terminal on macOS or Linux.
#
#   curl -fsSL https://kiosk.ke/downloads/install-print-bridge.sh | bash
#
# Why this exists: macOS blocks an installer downloaded through a browser unless it is signed
# by an Apple developer ("Apple could not verify ..."). Files fetched here are not marked
# that way, so the same installer runs without the warning. It downloads the same package
# the Cashier page offers and runs the installer inside it.

set -euo pipefail

main() {
  local origin="https://kiosk.ke"
  # For tests on this computer only.
  case "${KIOSK_BRIDGE_ORIGIN:-}" in
    http://127.0.0.1:*|http://localhost:*) origin="${KIOSK_BRIDGE_ORIGIN}" ;;
  esac

  local pkg run
  case "$(uname -s)" in
    Darwin)
      pkg="kiosk-till-print-bridge-macos.zip"
      run="Install Kiosk Print Bridge.command"
      ;;
    Linux)
      pkg="kiosk-till-print-bridge-linux.zip"
      run="install-kiosk-print-bridge.sh"
      ;;
    *)
      echo "This installer is for macOS and Linux."
      echo "On Windows, use Download in Kiosk Cashier > Printer."
      exit 1
      ;;
  esac

  for tool in curl unzip; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      echo "'$tool' is needed and was not found. Install it, then run this again."
      exit 1
    fi
  done

  # Not local: the clean-up below runs after this function has returned.
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  local work="$WORK"

  echo "=== Kiosk Till Print Bridge ==="
  echo "Downloading the printer helper..."
  if [ "${origin#https://}" != "$origin" ]; then
    curl -fsSL --proto '=https' --tlsv1.2 "$origin/downloads/$pkg" -o "$work/kit.zip"
  else
    curl -fsSL "$origin/downloads/$pkg" -o "$work/kit.zip"
  fi
  unzip -q "$work/kit.zip" -d "$work/kit"

  if [ ! -f "$work/kit/$run" ]; then
    echo "The download did not contain the installer. Try again in a minute."
    exit 1
  fi

  # The installer may ask a question: give it the keyboard, not this script's pipe.
  if (exec </dev/tty) 2>/dev/null; then
    bash "$work/kit/$run" </dev/tty
  else
    bash "$work/kit/$run" </dev/null
  fi
}

# Nothing runs until the whole file has arrived.
main "$@"
