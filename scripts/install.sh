#!/usr/bin/env bash
#
# install the slasha cli on linux or macos.
#
#   curl -fsSL https://raw.githubusercontent.com/slashacom/slasha/main/scripts/install.sh | bash
#
# environment overrides:
#   SLASHA_VERSION      tag to install - default: latest.
#   SLASHA_INSTALL_DIR  install directory - default: ~/.local/bin.
#   SLASHA_SKIP_CHECKSUM set to 1 to skip SHA256SUMS verification (not recommended).

set -euo pipefail

REPO="slashacom/slasha"
BIN="slasha"
INSTALL_DIR="${SLASHA_INSTALL_DIR:-$HOME/.local/bin}"

COLOR_OFF=''
COLOR_RED=''
COLOR_GREEN=''
COLOR_DIM=''
COLOR_YELLOW=''

if [[ -t 1 ]]; then
    COLOR_OFF='\033[0m'
    COLOR_RED='\033[0;31m'
    COLOR_GREEN='\033[0;32m'
    COLOR_DIM='\033[0;2m'
    COLOR_YELLOW='\033[0;33m'
fi

err()     { echo -e "${COLOR_RED}error${COLOR_OFF}: $*" >&2; exit 1; }
info()    { echo -e "${COLOR_DIM}$*${COLOR_OFF}"; }
success() { echo -e "${COLOR_GREEN}$*${COLOR_OFF}"; }
warn()    { echo -e "${COLOR_YELLOW}$*${COLOR_OFF}"; }

detect_target() {
    local os arch
    os="$(uname -s)"
    arch="$(uname -m)"

    case "$os" in
        Linux)
            case "$arch" in
                x86_64 | amd64)  echo "x86_64-unknown-linux-gnu" ;;
                aarch64 | arm64) echo "aarch64-unknown-linux-gnu" ;;
                *) err "unsupported linux architecture: $arch" ;;
            esac
            ;;
        Darwin)
            case "$arch" in
                x86_64) echo "x86_64-apple-darwin" ;;
                arm64)  echo "aarch64-apple-darwin" ;;
                *) err "unsupported macos architecture: $arch" ;;
            esac
            ;;
        *)
            err "unsupported os: $os"
            ;;
    esac
}

get_latest_version() {
    local body tag
    if command -v curl &>/dev/null; then
        body="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest")"
    elif command -v wget &>/dev/null; then
        body="$(wget -qO- "https://api.github.com/repos/$REPO/releases/latest")"
    else
        err "curl or wget is required."
    fi
    tag="$(printf '%s' "$body" | grep -m1 '"tag_name"' | sed -E 's/.*"tag_name"[^"]*"([^"]+)".*/\1/')"
    [[ -n "$tag" ]] || err "could not determine the latest release tag."
    echo "$tag"
}

tmpdir=""
cleanup() { [[ -n "$tmpdir" ]] && rm -rf "$tmpdir"; }
trap cleanup EXIT

sha256_of() {
    local file="$1"
    if command -v sha256sum &>/dev/null; then
        sha256sum "$file" | awk '{print $1}'
    elif command -v shasum &>/dev/null; then
        shasum -a 256 "$file" | awk '{print $1}'
    elif command -v openssl &>/dev/null; then
        openssl dgst -sha256 -r "$file" | awk '{print $1}'
    fi
}

verify_checksum() {
    local base="$1" asset="$2" expected actual

    info "verifying checksum..."
    if command -v curl &>/dev/null; then
        curl -fsSL "$base/SHA256SUMS" -o "$tmpdir/SHA256SUMS" || \
            err "failed to download $base/SHA256SUMS; refusing to install an unverified binary (set SLASHA_SKIP_CHECKSUM=1 to override)."
    else
        wget -q "$base/SHA256SUMS" -O "$tmpdir/SHA256SUMS" || \
            err "failed to download $base/SHA256SUMS; refusing to install an unverified binary (set SLASHA_SKIP_CHECKSUM=1 to override)."
    fi

    expected="$(awk -v asset="$asset" '
        $2 == asset || $2 == "*" asset { count++; if (NF == 2) { hash = $1 } else { bad = 1 } }
        END { if (count == 1 && !bad) print hash }
    ' "$tmpdir/SHA256SUMS")"
    expected="$(printf '%s' "$expected" | tr 'A-F' 'a-f')"
    [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || err "no single valid checksum entry for $asset in SHA256SUMS."

    actual="$(sha256_of "$tmpdir/$asset")"
    actual="$(printf '%s' "$actual" | tr 'A-F' 'a-f')"
    [[ "$actual" =~ ^[0-9a-f]{64}$ ]] || \
        err "could not compute a SHA-256 checksum (need sha256sum, shasum or openssl); refusing to install an unverified binary (set SLASHA_SKIP_CHECKSUM=1 to override)."

    [[ "$actual" == "$expected" ]] || \
        err "checksum mismatch for $asset (expected $expected, got $actual)."
}

download_and_install() {
    local tag="$1" target="$2"
    local asset="slasha-$target.tar.gz"
    local base="https://github.com/$REPO/releases/download/$tag"

    tmpdir="$(mktemp -d)"

    info "downloading $BIN $tag for $target..."
    if command -v curl &>/dev/null; then
        curl -fsSL "$base/$asset" -o "$tmpdir/$asset" || err "download failed: $base/$asset"
    else
        wget -q "$base/$asset" -O "$tmpdir/$asset" || err "download failed: $base/$asset"
    fi

    if [[ "${SLASHA_SKIP_CHECKSUM:-}" == "1" ]]; then
        warn "SLASHA_SKIP_CHECKSUM=1 is set — skipping checksum verification."
    else
        verify_checksum "$base" "$asset"
    fi

    info "extracting..."
    tar -xzf "$tmpdir/$asset" -C "$tmpdir"
    [[ -f "$tmpdir/$BIN" ]] || err "binary '$BIN' not found in archive."

    info "installing to $INSTALL_DIR..."
    mkdir -p "$INSTALL_DIR"
    install -m 0755 "$tmpdir/$BIN" "$INSTALL_DIR/$BIN"
}

is_upgrade=false
installed_version=""
if [[ -x "$INSTALL_DIR/$BIN" ]]; then
    is_upgrade=true
    installed_version="$("$INSTALL_DIR/$BIN" --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' || true)"
    info "existing installation found: $INSTALL_DIR/$BIN${installed_version:+ (v$installed_version)}"
fi

if [[ -n "${SLASHA_VERSION:-}" ]]; then
    tag="$SLASHA_VERSION"
else
    info "fetching latest version..."
    tag="$(get_latest_version)"
fi

info "latest version: $tag"

if [[ "$is_upgrade" == true && "${installed_version:-}" == "${tag#v}" ]]; then
    success "$BIN is already up to date (v${installed_version})."
    exit 0
fi

info "detecting platform..."
target="$(detect_target)"
info "target: $target"

if [[ "$is_upgrade" == true ]]; then
    info "upgrading $BIN to $tag..."
else
    info "installing $BIN $tag..."
fi

download_and_install "$tag" "$target"

if [[ "$is_upgrade" == true ]]; then
    success "$BIN upgraded to $tag successfully!"
else
    success "$BIN $tag installed successfully!"
fi

case ":$PATH:" in
    *":$INSTALL_DIR:"*) ;;
    *) warn "note: add $INSTALL_DIR to your PATH (e.g. export PATH=\"\$PATH:$INSTALL_DIR\")" ;;
esac

info "run '$BIN --help' to get started."
