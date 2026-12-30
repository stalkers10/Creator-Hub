# Jenkins CI/CD Setup Guide

This guide covers every configuration step needed before the `Jenkinsfile` pipeline can run successfully against a Minikube cluster.

---

## Prerequisites

| Tool | Minimum version | Install docs |
|------|----------------|--------------|
| Jenkins | 2.440 LTS | https://www.jenkins.io/doc/book/installing/ |
| Docker | 24+ | https://docs.docker.com/engine/install/ |
| kubectl | 1.28+ | https://kubernetes.io/docs/tasks/tools/ |
| Minikube | 1.32+ | https://minikube.sigs.k8s.io/docs/start/ |
| Node.js (on agent) | 22 | Configured via Jenkins tool, see §3 |

---

## 1. Required Jenkins plugins

Install all of these via **Manage Jenkins → Plugins → Available plugins**.

| Plugin | Why it's needed |
|--------|----------------|
| **Pipeline** (workflow-aggregator) | Declarative `pipeline {}` syntax |
| **Git** | `checkout scm` step |
| **NodeJS** | `tools { nodejs '...' }` block |
| **Credentials Binding** | `withCredentials([string(...)])` step |
| **Docker Pipeline** *(optional)* | Useful for future `docker.build()` DSL; not strictly required since the pipeline uses shell `docker` commands |
| **Timestamper** *(optional)* | Adds timestamps to console output |

---

## 2. Jenkins agent requirements

The pipeline runs on any agent labelled **`docker-agent`**.  That agent must have:

- Docker daemon running and the Jenkins agent user added to the `docker` group  
  ```bash
  sudo usermod -aG docker jenkins
  # restart the agent process after this
  ```
- `kubectl` installed and on `PATH`
- A `~/.kube/config` that includes a context named **`minikube`** (created automatically by `minikube start`)
- Write access to the Minikube insecure registry at `localhost:5000` — enable it once:
  ```bash
  minikube addons enable registry
  ```

To label an existing node:

1. **Manage Jenkins → Nodes**
2. Click the node → **Configure**
3. Set **Labels** to `docker-agent`

---

## 3. Node.js tool configuration

The pipeline declares `tools { nodejs 'NodeJS_22' }`. Register the tool name:

1. **Manage Jenkins → Tools**
2. Under **NodeJS installations**, click **Add NodeJS**
3. Set **Name** to exactly `NodeJS_22`
4. Set **Version** to `22.x` (or the latest 22 LTS)
5. Leave **Global npm packages to install** blank (the pipeline runs `npm ci` itself)
6. Save

---

## 4. Credentials

Create all credentials via **Manage Jenkins → Credentials → System → Global credentials → Add Credential**.  
Use **Kind: Secret text** for every entry.

| Credential ID | Secret value |
|---------------|-------------|
| `DB_URL` | Full PostgreSQL URL, e.g. `postgres://user:pass@postgres.content-platform.svc.cluster.local:5432/dbname` |
| `JWT_SECRET` | A long random string (32+ chars) |
| `BREVO_API_KEY` | Your Brevo (Sendinblue) API key |
| `CAMPAY_USERNAME` | CamPay app username |
| `CAMPAY_PASSWORD` | CamPay app password |
| `CLOUDINARY_URL` | Full Cloudinary URL, e.g. `cloudinary://api_key:api_secret@cloud_name` |
| `PG_USER` | PostgreSQL username for the cluster DB |
| `PG_PASSWORD` | PostgreSQL password for the cluster DB |
| `PG_DB` | PostgreSQL database name for the cluster DB |
| `EXPO_TOKEN` | Expo access token (from https://expo.dev/accounts/[user]/settings/access-tokens) |

> **Note on `DB_URL`:** This is the `DATABASE_URL` the API uses at runtime. Inside the cluster it should point at the postgres Service: `postgres://PG_USER:PG_PASSWORD@postgres.content-platform.svc.cluster.local:5432/PG_DB`. It can reference the same values as `PG_USER` / `PG_PASSWORD` / `PG_DB` — they are stored separately so the pipeline can also construct the postgres-secret independently.

---

## 5. Multibranch Pipeline job setup

1. **New Item → Multibranch Pipeline**
2. Under **Branch Sources**, add your Git repository (GitHub, GitLab, or plain Git)
3. Set **Build Configuration → Mode** to `by Jenkinsfile`
4. Set **Script Path** to `Jenkinsfile` (default)
5. Under **Scan Multibranch Pipeline Triggers**, enable periodic scanning (e.g. every 1 minute) or configure a webhook
6. Save and trigger an initial scan

The pipeline will only run the **EAS Build** stage when:
- The build is triggered on a tag matching `v*`, **or**
- The `BUILD_MOBILE` parameter is manually set to `true` when triggering a build

---

## 6. Minikube registry configuration

The pipeline pushes to `localhost:5000`, which is Minikube's built-in insecure registry.

Enable the registry addon (once):
```bash
minikube addons enable registry
```

Forward the registry port so the Jenkins agent can push to it:
```bash
# Run this on the host before the pipeline runs (or as a background service)
kubectl port-forward --namespace kube-system service/registry 5000:80 &
```

Configure Docker on the agent host to allow the insecure registry:

```json
// /etc/docker/daemon.json
{
  "insecure-registries": ["localhost:5000"]
}
```

Then restart Docker:
```bash
sudo systemctl restart docker
```

---

## 7. Minikube cluster (first-time setup)

```bash
# Start Minikube (the pipeline expects the context to be named 'minikube')
minikube start --driver=docker

# Verify the context name
kubectl config get-contexts
# Should show: minikube

# Verify cluster is reachable
kubectl cluster-info
```

The pipeline creates the `content-platform` namespace automatically on every run via `kubectl apply -f k8s/namespace.yaml`.

---

## 8. EAS (Expo Application Services) setup

The EAS Build stage uses the `eas.json` at the repo root. The `preview` build profile is configured for:

```json
"preview": {
  "distribution": "internal",
  "android": { "buildType": "apk" }
}
```

Before the stage can run you need:
1. An Expo account at https://expo.dev
2. The project linked: `cd apps/mobile && eas init` (one-time, commits an `extra.eas.projectId` to `app.json`)
3. The `EXPO_TOKEN` credential set in Jenkins (§4 above)

The stage is skipped automatically unless the build is on a `v*` tag or `BUILD_MOBILE` is `true`, so it won't block normal CI runs.

---

## 9. Pipeline parameter reference

| Parameter | Type | Default | Effect |
|-----------|------|---------|--------|
| `BUILD_MOBILE` | Boolean | `false` | When `true`, triggers the EAS Build stage even without a `v*` tag |

---

## 10. Environment variables set by the pipeline

These are set inside the pipeline and do not need to be pre-configured:

| Variable | Source | Value |
|----------|--------|-------|
| `REGISTRY` | `environment` block | `localhost:5000` |
| `IMAGE_NAME` | `environment` block | `content-platform-api` |
| `SHORT_SHA` | Checkout stage | 7-char git commit SHA |

---

## 11. Kubernetes secrets created by the pipeline

The pipeline creates two Kubernetes Secrets on every deploy run. They are **not** stored in the repo — values come from Jenkins credentials at runtime.

**`postgres-secret`** (namespace: `content-platform`)
```
POSTGRES_USER      ← PG_USER credential
POSTGRES_PASSWORD  ← PG_PASSWORD credential
POSTGRES_DB        ← PG_DB credential
```

**`api-secret`** (namespace: `content-platform`)
```
DATABASE_URL          ← DB_URL credential
JWT_SECRET            ← JWT_SECRET credential
BREVO_API_KEY         ← BREVO_API_KEY credential
CAMPAY_APP_USERNAME   ← CAMPAY_USERNAME credential
CAMPAY_APP_PASSWORD   ← CAMPAY_PASSWORD credential
CLOUDINARY_URL        ← CLOUDINARY_URL credential
NODE_ENV              = production (hardcoded)
PORT                  = 4000 (hardcoded)
CORS_ORIGIN           = * (hardcoded — change for production)
```

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| `Deploy aborted: 'minikube' context is not present` | kubeconfig on agent doesn't have minikube context | Run `minikube start` on the agent host; copy `~/.kube/config` to the Jenkins user's home |
| `Deploy aborted: Minikube cluster is unreachable` | Minikube stopped | Run `minikube start` |
| `docker push` fails with connection refused | Registry port-forward not running | Re-run `kubectl port-forward --namespace kube-system service/registry 5000:80 &` |
| `npm ci` fails with `EACCES` or permission errors | Node.js tool not configured | Verify `NodeJS_22` tool name matches exactly in Manage Jenkins → Tools |
| Migration job timed out (120s) | DB not ready or migration script errored | Check pod logs: `kubectl logs job/db-migrate-<sha> -n content-platform` |
| EAS build stage fails | Invalid `EXPO_TOKEN` or project not linked | Verify token at expo.dev; run `eas init` in `apps/mobile` |
| `Quality Checks` fails on `tsc --noEmit` in `apps/mobile` | TypeScript errors in mobile app | Fix type errors locally before pushing |
