#!/usr/bin/env bash
# Run once on the owner's Mac where SSH to the production VPS already works.
# This creates a dedicated write-only key, not a copy of your personal SSH key.
set -euo pipefail
repo="romadrugov/todolnik"
host="46.243.6.135"
target="romka@$host"
webroot="/var/www/todolnik"
key="$HOME/.ssh/todolnik-github-web-deploy"

if ! command -v gh >/dev/null; then
  echo 'Install GitHub CLI first: brew install gh'
  exit 1
fi
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
  gh auth login --hostname github.com --web --git-protocol https
fi

# Use the already-trusted personal SSH connection, never trust an unverified scan.
rrsync_path="$(ssh -o StrictHostKeyChecking=yes "$target" "test -w '$webroot' && command -v rrsync")"
case "$rrsync_path" in
  /usr/bin/rrsync|/usr/local/bin/rrsync) ;;
  *) echo "rrsync is required on the VPS (install the rsync package first)."; exit 1 ;;
esac
hostkey="$(ssh -o StrictHostKeyChecking=yes "$target" 'cat /etc/ssh/ssh_host_ed25519_key.pub' | awk '{print $1 " " $2}')"
case "$hostkey" in ssh-ed25519\ *) ;; *) echo 'Missing server Ed25519 host key'; exit 1;; esac
umask 077
mkdir -p "$HOME/.ssh"
if [ ! -f "$key" ]; then
  ssh-keygen -q -t ed25519 -N '' -f "$key" -C 'todolnik-github-web-deploy'
fi
test -s "$key.pub"
# The key can ONLY invoke restricted rsync into the website directory.
line="restrict,command=\"$rrsync_path -wo $webroot\" $(cat "$key.pub")"
printf '%s\n' "$line" | ssh -o StrictHostKeyChecking=yes "$target" 'umask 077; mkdir -p ~/.ssh; chmod 700 ~/.ssh; touch ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys; IFS= read -r line; grep -Fxq -- "$line" ~/.ssh/authorized_keys || printf "%s\n" "$line" >> ~/.ssh/authorized_keys'
gh secret set WEB_DEPLOY_SSH_KEY --repo "$repo" < "$key"
printf '%s %s\n' "$host" "$hostkey" | gh secret set WEB_DEPLOY_KNOWN_HOSTS --repo "$repo"
gh workflow run web-deploy.yml --repo "$repo" --ref main
echo 'Web deployment started: https://github.com/romadrugov/todolnik/actions/workflows/web-deploy.yml'
