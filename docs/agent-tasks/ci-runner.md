# CI runner (self-hosted)

Decision: product owner, 2026-12-07. The GitHub-hosted Actions minutes for this private repository ran out, so CI runs on a self-hosted runner on the development PC. GitHub does not currently charge for self-hosted runner minutes.

## What runs

| Item | Value |
|---|---|
| Image | `ghcr.io/actions/actions-runner:latest`: GitHub's official runner image, Ubuntu 24.04 |
| Container | `cat-ci-runner` in Docker Desktop, `--restart unless-stopped`, memory capped at 5 GB |
| Labels | `self-hosted`, `cat-ci` (the workflow uses `runs-on: [self-hosted, cat-ci]`) |
| Docker | The host socket is mounted, with `--group-add 0`, so Testcontainers starts sibling containers. `TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal` lets tests reach their mapped ports. |
| Light runner | Container `cat-ci-light`, runner `cat-ci-light-1`, label `cat-ci-light`, memory capped at 1 GB, **no Docker socket**. It runs only the `changes` and `secret-scan` jobs, so they never wait behind a build. Registered the same way as `cat-ci-1`. |
| Concurrency | One build runner, so build jobs run one at a time. A full pull request takes about 25 minutes. Docs-only pull requests use only the light runner and take about 2. |
| Stacked PRs | CI runs only for PRs whose base is `main`. A stacked PR gets CI when the Architect retargets it to `main` after its parent merges. |
| Sleep | The PC must stay awake. If it sleeps mid-job, GitHub fails the job after about 10 minutes without a heartbeat (seen 2026-12-07); re-run it with `gh run rerun <id> --failed`. |

## Extra packages in the container

The base image lacks one library that GitHub's hosted Ubuntu machines have. After creating the container, install it once:

```bash
docker exec -u root cat-ci-runner bash -c 'apt-get update && apt-get install -y libatomic1'
```

`libatomic1` is needed by pnpm's standalone binary, which `pnpm/action-setup` installs. Without it, the frontend job fails in `setup-node` with "libatomic.so.1: cannot open shared object file". The package survives container restarts, but not removing and recreating the container. Playwright installs its own browser dependencies with `--with-deps`, using the image's passwordless sudo.

## Operating it

- **Status:** `docker ps --filter name=cat-ci-runner`, and in GitHub under Settings → Actions → Runners.
- **Logs:** `docker logs --tail 100 cat-ci-runner`.
- **Stop:** `docker stop cat-ci-runner`. Jobs then wait in the queue.
- **Start:** `docker start cat-ci-runner`.
- **Re-register:** for example, after deleting the runner in GitHub, remove the container and run the registration again. The registration token comes from `gh api -X POST repos/<owner>/<repo>/actions/runners/registration-token`, expires after one hour, and is never committed.

## Security

- The repository is private, and every pull request comes from the team's own branches, so no untrusted fork code runs on the PC. Do not make the repository public while this runner is registered: public forks could then run code on it.
- A job can control Docker Desktop through the socket. Treat the runner as having the same access as Docker Desktop itself.

## Returning to hosted runners

Replace `[self-hosted, cat-ci]` with `ubuntu-24.04` in `.github/workflows/ci.yml`. Then stop and remove the container, and remove the runner in GitHub's settings.
