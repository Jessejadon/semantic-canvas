#!/bin/sh
# Deploys .output to the Plesk app over SSH, restarts it and checks the site serves the new build.
# Needs: SSH_HOST, SSH_USER, DEPLOY_PATH (the app root, next to .data), optional SSH_PORT, and CI_ENVIRONMENT_URL.
set -eu

SSH="ssh -i $HOME/.ssh/id_deploy -p ${SSH_PORT:-22} -o BatchMode=yes $SSH_USER@$SSH_HOST"

# Unpacked beside the live build and swapped in one move: the site never serves a half-uploaded build.
# .data/ and the ActivityPub key live next to .output and are never touched.
echo "Uploading .output to $SSH_HOST:$DEPLOY_PATH"
tar -czf - -C .output . | $SSH "set -e
  cd '$DEPLOY_PATH'
  rm -rf .output.new && mkdir .output.new
  tar -xzf - -C .output.new
  rm -rf .output.previous
  if [ -d .output ]; then mv .output .output.previous; fi
  mv .output.new .output
  mkdir -p tmp && touch tmp/restart.txt"

# Passenger restarts on the next request after tmp/restart.txt changes. Until it does, the old server
# keeps sending HTML with the old build's file names, so this waits for names from this build.
fresh() {
  refs=$(curl -fsS "$CI_ENVIRONMENT_URL/" | grep -o '/_nuxt/[A-Za-z0-9_.-]*\.js' | sort -u) || return 1
  [ -n "$refs" ] || return 1
  for ref in $refs; do
    [ -f ".output/public$ref" ] || return 1
    curl -fsS -o /dev/null "$CI_ENVIRONMENT_URL$ref" || return 1
  done
}

for attempt in $(seq 1 20); do
  if fresh; then
    curl -fsS -o /dev/null "$CI_ENVIRONMENT_URL/feed.xml"
    echo "Deployed: $CI_ENVIRONMENT_URL serves this build."
    exit 0
  fi
  echo "Waiting for the new build to be served ($attempt/20)"
  sleep 3
done

echo "The site still serves another build. Restart the app in Plesk (Node.js > Restart App) and check its log." >&2
echo "Rollback: on the server, swap .output and .output.previous, then touch tmp/restart.txt." >&2
exit 1
