# Deploying to Plesk

Every push runs `pnpm lint`, `pnpm typecheck` and `pnpm build` in GitLab CI (`.gitlab-ci.yml`). A push to `main` then deploys the build with `scripts/deploy-plesk.sh`:

1. `.output` is packed, sent over SSH and unpacked as `.output.new` next to the live build.
2. The folders are swapped: `.output` → `.output.previous`, `.output.new` → `.output`.
3. `tmp/restart.txt` is touched, so Passenger restarts the app on the next request.
4. The job waits until the site serves the JS files of the new build, and fails if it doesn't within a minute.

`.data/` (database, PNGs, cache) and `activitypub-key.pem` sit next to `.output` and are never touched. Environment variables stay in Plesk.

## One-time setup

### 1. A deploy key

On your own machine, create a key pair used only by GitLab:

```sh
ssh-keygen -t ed25519 -N "" -C "gitlab-deploy" -f plesk-deploy
```

This gives `plesk-deploy` (private) and `plesk-deploy.pub` (public). Don't commit either.

### 2. The public key on the server

Add the contents of `plesk-deploy.pub` as a line to `~/.ssh/authorized_keys` of the subscription's SSH user. In Plesk: **Websites & Domains → SSH Keys** if that extension is installed, otherwise over SSH:

```sh
mkdir -p ~/.ssh && chmod 700 ~/.ssh
echo "<contents of plesk-deploy.pub>" >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
```

Check that it works: `ssh -i plesk-deploy <user>@<host> "ls"` must list the subscription's folders without asking for a password.

### 3. The server's host key

So the pipeline can tell it's really talking to your server:

```sh
ssh-keyscan -p 22 <host> > known_hosts
```

### 4. GitLab CI/CD variables

GitLab → the project → **Settings → CI/CD → Variables**. Mark them **Protected** (only `main` gets them); mark the key **Masked** where GitLab allows it.

| Key | Type | Value |
|---|---|---|
| `SSH_PRIVATE_KEY` | File | contents of `plesk-deploy` |
| `SSH_KNOWN_HOSTS` | File | contents of `known_hosts` |
| `SSH_HOST` | Variable | the server's SSH host name |
| `SSH_USER` | Variable | the subscription's SSH user |
| `SSH_PORT` | Variable | only if it isn't 22 |
| `DEPLOY_PATH` | Variable | the app root as the SSH user sees it: the folder that holds `.output` and `.data` (e.g. `webtopics.jessejadonlatre.ikdoeict.be`, relative to the SSH user's home) |

A file variable must end with a newline, or SSH rejects the key.

### 5. Plesk settings (unchanged)

Document root `<app root>/.output/public`, startup file `.output/server/index.mjs`, environment variables in the Node.js panel.

## Rolling back

On the server, in the app root:

```sh
mv .output .output.broken && mv .output.previous .output && touch tmp/restart.txt
```

Or re-run the deploy job of an earlier pipeline in GitLab (its build is kept for a week).
