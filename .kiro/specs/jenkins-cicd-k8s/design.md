# Design Document: Jenkins CI/CD → Minikube (jenkins-cicd-k8s)

## Overview

This feature wires the `content-platform` npm-workspaces monorepo to a fully local CI/CD pipeline. Jenkins (a Docker container on the developer machine) runs the same quality gate as GitHub Actions, then builds a Docker image of the API service, pushes it to a local registry, runs Drizzle database migrations inside a Kubernetes Job, and performs a rolling deployment to Minikube.

Nothing leaves the developer's machine. No cloud account, no internet connection, and no changes to the application source code are required.

### High-Level Flow

```mermaid
flowchart TD
    A[Git push / manual trigger] --> B[Checkout]
    B --> C[Install Dependencies\nnpm ci + shared build]
    C --> D[Quality Checks\nformat · lint · typecheck · test\nexpo lint · tsc --noEmit]
    D -- any check fails --> FAIL[Build Failed]
    D -- all pass --> E[Build\ntsc compile apps/api]
    E --> F[Docker Build\napps/api/Dockerfile]
    F --> G[Docker Push\nlocalhost:5000/api:sha7 + :latest]
    G --> H[Deploy]
    H --> H1[kubectl context = minikube]
    H1 --> H2[Create namespace + secrets]
    H2 --> H3[Apply PostgreSQL StatefulSet]
    H3 --> H4[Run Migration Job\nwait 120 s]
    H4 -- migration fails --> FAIL
    H4 -- migration OK --> H5[kubectl apply api-deployment]
    H5 --> H6[kubectl rollout status\nwait 120 s]
    H6 -- rollout fails --> FAIL
    H6 -- rollout OK --> H7{v* tag or\nBUILD_MOBILE=true?}
    H7 -- yes --> H8[EAS Build\neas build --platform android\n--profile preview]
    H7 -- no --> PASS[Build Passed]
    H8 -- EAS fails --> EASFAIL[EAS Build Stage Failed\nAPI deployment unaffected]
    H8 -- EAS OK --> PASS
```

### Infrastructure Topology

```mermaid
graph LR
    subgraph Host Machine
        J[Jenkins container\nport 8080]
        R[registry:2\nlocalhost:5000]
        MK[Minikube VM\nhost.minikube.internal]
    end
    subgraph Minikube – namespace: content-platform
        PG[postgres StatefulSet\nport 5432]
        MJ[Migration Job\ndb-migrate-sha7]
        API[API Deployment\nport 4000]
        SVC_PG[Service: postgres\nClusterIP :5432]
        SVC_API[Service: api\nNodePort :4000]
    end
    J -->|push image| R
    R -->|pull via host.minikube.internal:5000| MK
    API -->|envFrom api-secret| API
    PG -->|envFrom postgres-secret| PG
    MJ -->|DATABASE_URL from api-secret| MJ
    SVC_PG --> PG
    SVC_API --> API
```

---

## Architecture

The pipeline is a **Jenkins declarative pipeline** (`Jenkinsfile`) at the monorepo root. It is the single source of truth for the build process and version-controlled alongside the application.

### Technology choices

| Concern | Choice | Rationale |
|---|---|---|
| CI server | Jenkins (Docker) | Runs entirely on developer hardware; no SaaS account |
| Cluster | Minikube | Single-node local Kubernetes; standard tooling |
| Image registry | `registry:2` on `localhost:5000` | No TLS, no authentication — matches Minikube's `--insecure-registry` flag |
| DB migration | Kubernetes Job (same API image) | Migrations run in-cluster, same environment as the app; `backoffLimit: 0` prevents silent partial retries |
| Secrets | Jenkins Credentials → `kubectl apply` → `K8s Secret` | Secrets never enter the Jenkinsfile text or git history |
| Deployment strategy | `RollingUpdate` (`maxUnavailable: 0`, `maxSurge: 1`) | Zero-downtime even on a single-node cluster |
| Mobile CI | `expo lint` + `tsc --noEmit` in Quality Checks stage | Validates mobile workspace without a separate stage; no test script exists for `@content-platform/mobile` |
| Mobile build | `eas-cli` / Expo Application Services | Cloud-side Android build; triggered conditionally so normal dev runs are unaffected |

### Stage sequence and dependencies

```
Checkout
  └─ Install Dependencies (npm ci + shared build)
        └─ Quality Checks (format:check, lint, typecheck, test)
              │             expo lint (apps/mobile)
              │             tsc --noEmit (apps/mobile)
              └─ Build (tsc apps/api)
                    └─ Docker Build
                          └─ Docker Push
                                └─ Deploy
                                      ├─ verify context + reachability
                                      ├─ apply namespace
                                      ├─ apply postgres-secret + api-secret
                                      ├─ apply postgres StatefulSet + Service
                                      ├─ delete old Migration Job (if any)
                                      ├─ apply + wait Migration Job
                                      ├─ delete Migration Job
                                      └─ apply API Deployment + rollout status
                                            └─ EAS Build  [only when: git tag matches v* OR BUILD_MOBILE=true]
                                                  eas build --platform android --profile preview --non-interactive --json
                                                  parse + log build URL from JSON output
                                                  (failure marks EAS Build stage only; does not affect Deploy result)
```

Each stage runs only if all prior stages passed (`failFast` implicit in declarative pipelines).

---

## Components and Interfaces

### 1. `Jenkinsfile` (monorepo root)

A single Jenkins **declarative pipeline** file. Key structural elements:

- `agent { label 'docker-agent' }` — requires a Jenkins agent with Docker and `kubectl` on `PATH`.
- `tools { nodejs 'NodeJS_22' }` — binds the Node.js 22 installation registered in Jenkins' Global Tool Configuration.
- `environment` block — non-secret pipeline-wide values (e.g. `IMAGE_NAME`, `REGISTRY`).
- `withCredentials` blocks inside the Deploy stage — binds Jenkins Credential IDs to shell variables without echoing them.
- `post { always }` / `post { failure }` — console logging and `currentBuild.description` update.

**Stages** (in order):

| Stage | Key commands |
|---|---|
| Checkout | `git` SCM checkout (populated by Jenkins) |
| Install Dependencies | `npm ci`, `npm run build -w @content-platform/shared` |
| Quality Checks | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test --workspaces --if-present`; `expo lint` (apps/mobile); `tsc --noEmit` (apps/mobile) — no test command for mobile (no test script declared) |
| Build | `npm run build -w @content-platform/api` |
| Docker Build | `docker build -f apps/api/Dockerfile -t $REGISTRY/$IMAGE_NAME:$SHORT_SHA .` |
| Docker Push | `docker push` commit-SHA tag; `docker push` `latest` tag (default branch only) |
| Deploy | credential binding, namespace, secrets, postgres, migration job, API deployment |
| EAS Build | `eas build --platform android --profile preview --non-interactive --json` (runs only when git tag matches `v*` or `BUILD_MOBILE=true`; failure does not affect Deploy result) |

**Credential IDs referenced in Jenkinsfile:**

| Credential ID | Mapped env var | Purpose |
|---|---|---|
| `DB_URL` | `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | `JWT_SECRET` | JWT signing key |
| `BREVO_API_KEY` | `BREVO_API_KEY` | Transactional email |
| `CAMPAY_USERNAME` | `CAMPAY_APP_USERNAME` | Mobile money |
| `CAMPAY_PASSWORD` | `CAMPAY_APP_PASSWORD` | Mobile money |
| `CLOUDINARY_URL` | `CLOUDINARY_URL` | Media storage |
| `PG_USER` | `PG_USER` | Postgres StatefulSet |
| `PG_PASSWORD` | `PG_PASSWORD` | Postgres StatefulSet |
| `PG_DB` | `PG_DB` | Postgres StatefulSet |
| `EXPO_TOKEN` | `EXPO_TOKEN` | EAS CLI authentication for the EAS Build stage |

Non-sensitive values (`NODE_ENV=production`, `PORT=4000`, `CORS_ORIGIN`) are supplied as pipeline parameters or hardcoded non-secret environment variables in the `environment` block — never as Jenkins Credentials, but also never hard-coded inside `withCredentials`.

### 2. `apps/api/Dockerfile`

Multi-stage build producing a minimal runtime image.

**Stage 1 — `builder`** (`node:22-alpine`):
1. Set `WORKDIR /app`
2. Copy monorepo root `package*.json` and all workspace `package.json` files.
3. `npm ci` (installs all deps including devDependencies).
4. Copy source; run `npm run build -w @content-platform/shared` then `npm run build -w @content-platform/api`.

**Stage 2 — `runtime`** (`node:22-alpine`):
1. Set `WORKDIR /app`, `NODE_ENV=production`.
2. Copy `package*.json` from builder; run `npm ci --omit=dev` (production deps only).
3. Copy `packages/shared/dist/` and `apps/api/dist/` from builder stage.
4. Copy `apps/api/drizzle/` migration files (needed by `drizzle-kit migrate`).
5. `EXPOSE 4000`; `CMD ["node", "apps/api/dist/server.js"]`

The entry point `dist/server.js` matches `apps/api/package.json` `"main": "dist/server.js"`.

### 3. `k8s/` directory (monorepo root)

All manifests use `namespace: content-platform`.

| File | Resource(s) |
|---|---|
| `k8s/namespace.yaml` | `Namespace: content-platform` |
| `k8s/postgres-statefulset.yaml` | `StatefulSet: postgres`, `PersistentVolumeClaim`, `Service: postgres` (ClusterIP) |
| `k8s/migration-job.yaml` | `Job: db-migrate-<sha>` (templated, applied per-run) |
| `k8s/api-deployment.yaml` | `Deployment: api`, `Service: api` (NodePort) |

Secrets are **not** stored as YAML files in the repository. They are created by the Deploy stage via `kubectl apply` using values from Jenkins Credentials (see Data Models → Kubernetes Secrets).

### 4. Local infrastructure (pre-requisites, not pipeline-managed)

These run on the developer machine before Jenkins is first triggered:

- **Local registry**: `docker run -d -p 5000:5000 --restart=always --name registry registry:2`
- **Minikube**: `minikube start --insecure-registry="host.minikube.internal:5000"`

The pipeline does not start or configure these; it assumes they are running and fails fast if the Docker daemon or the `minikube` kubectl context is absent.

---

## Data Models

### Docker image tagging

```
REGISTRY=localhost:5000
IMAGE_NAME=content-platform-api
SHORT_SHA=$(git rev-parse --short=7 HEAD)   # e.g. a1b2c3d

Commit-SHA tag : localhost:5000/content-platform-api:a1b2c3d
Latest tag     : localhost:5000/content-platform-api:latest  (main branch only)
```

Minikube pulls from `host.minikube.internal:5000/content-platform-api:<tag>`. The tag in every Kubernetes manifest uses the `SHORT_SHA` so each pipeline run is isolated by content.

### Kubernetes namespace

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: content-platform
```

### Kubernetes Secrets (applied at deploy time, never committed)

**`postgres-secret`** (applied before the StatefulSet):
```
POSTGRES_USER      ← Jenkins credential PG_USER
POSTGRES_PASSWORD  ← Jenkins credential PG_PASSWORD
POSTGRES_DB        ← Jenkins credential PG_DB
```

**`api-secret`** (applied before Migration Job and Deployment):
```
DATABASE_URL   ← Jenkins credential DB_URL
JWT_SECRET     ← Jenkins credential JWT_SECRET
BREVO_API_KEY  ← Jenkins credential BREVO_API_KEY
CAMPAY_APP_USERNAME  ← Jenkins credential CAMPAY_USERNAME
CAMPAY_APP_PASSWORD  ← Jenkins credential CAMPAY_PASSWORD
CLOUDINARY_URL ← Jenkins credential CLOUDINARY_URL
NODE_ENV       = production
PORT           = 4000
CORS_ORIGIN    = <pipeline parameter or env default>
```

Both secrets are applied with `kubectl apply -f -` (stdin) using `--dry-run=client` validated YAML, so re-applying when the secret already exists updates it without error (idempotent).

### PostgreSQL StatefulSet spec (key fields)

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: content-platform
spec:
  selector:
    matchLabels:
      app: postgres
  serviceName: postgres
  replicas: 1
  template:
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          envFrom:
            - secretRef:
                name: postgres-secret
          volumeMounts:
            - name: pgdata
              mountPath: /var/lib/postgresql/data
          readinessProbe:
            exec:
              command: ["pg_isready", "-d", "$(POSTGRES_DB)"]
            initialDelaySeconds: 10
            periodSeconds: 5
            failureThreshold: 6
  volumeClaimTemplates:
    - metadata:
        name: pgdata
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
```

### Migration Job spec (key fields)

The job name embeds the short SHA to be unique per pipeline run and to allow idempotent `kubectl apply`.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: db-migrate-<sha7>
  namespace: content-platform
spec:
  backoffLimit: 0
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: host.minikube.internal:5000/content-platform-api:<sha7>
          command: ["npm", "run", "db:migrate", "-w", "@content-platform/api"]
          envFrom:
            - secretRef:
                name: api-secret
```

The pipeline deletes any existing job with the same name before applying, then waits with:
```sh
kubectl wait job/db-migrate-<sha7> \
  -n content-platform \
  --for=condition=complete \
  --timeout=120s
```

### API Deployment spec (key fields)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: content-platform
spec:
  replicas: 1
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    spec:
      containers:
        - name: api
          image: host.minikube.internal:5000/content-platform-api:<sha7>
          ports:
            - containerPort: 4000
          envFrom:
            - secretRef:
                name: api-secret
          livenessProbe:
            httpGet:
              path: /health
              port: 4000
            initialDelaySeconds: 15
            periodSeconds: 10
            timeoutSeconds: 5
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: /health
              port: 4000
            initialDelaySeconds: 10
            periodSeconds: 5
            timeoutSeconds: 5
            failureThreshold: 3
---
apiVersion: v1
kind: Service
metadata:
  name: api
  namespace: content-platform
spec:
  type: NodePort
  selector:
    app: api
  ports:
    - port: 4000
      targetPort: 4000
```

---

## Error Handling

### Pipeline-level failures

| Failure condition | Behaviour |
|---|---|
| Any quality check exits non-zero | Stage fails; subsequent stages do not run |
| Shared package build exits non-zero | `Install Dependencies` stage fails; pipeline aborts before Quality Checks |
| Docker build exits non-zero | `Docker Build` stage fails; push and deploy do not run |
| Either `docker push` exits non-zero | `Docker Push` stage fails; deploy does not run |
| Jenkins Credential ID missing | Pipeline aborts with an explicit error naming the missing ID before any `kubectl` runs |
| `minikube` context absent in kubeconfig | Deploy stage aborts with a descriptive error; no `kubectl` commands execute |
| Minikube API server unreachable | Deploy stage detects via `kubectl cluster-info`; aborts with a descriptive error |
| Migration Job pod exits non-zero | `kubectl wait` returns non-zero; pipeline marks build failed; API deployment does not apply |
| Migration Job wait timeout (120 s) | Same as above |
| `kubectl rollout status` timeout (120 s) | Pipeline marks build failed; emits a failure message with pipeline name and `currentBuild.result` |
| `expo lint` exits non-zero (mobile workspace) | `Quality Checks` stage fails; pipeline halts before Build, Docker Build, Docker Push, and Deploy |
| `tsc --noEmit` exits non-zero (mobile workspace) | Same as above — `Quality Checks` stage fails; pipeline halts |
| EAS build command exits non-zero | `EAS Build` stage is marked failed; API deployment already applied in Deploy stage is unaffected and remains running |

### Pre-condition checks (top of Deploy stage)

```groovy
sh 'kubectl config use-context minikube'    // fails fast if context absent
sh 'kubectl cluster-info'                   // fails fast if API server unreachable
```

Both run before any resource creation. If either fails, the stage exits with a descriptive `error()` call.

### post blocks

```groovy
post {
  always {
    script {
      currentBuild.description = env.SHORT_SHA
      echo "Build ${currentBuild.result ?: 'IN_PROGRESS'} — commit ${env.SHORT_SHA}"
    }
  }
  failure {
    echo "PIPELINE FAILED: ${env.JOB_NAME} result=${currentBuild.result}"
  }
}
```

### Idempotency guarantees

- All Kubernetes resources use `kubectl apply` (not `kubectl create`).
- Secrets are generated as YAML and piped to `kubectl apply -f -`; re-applying updates the values.
- The Migration Job is deleted by name before each apply, so the same SHA can be re-run.
- Docker push overwrites the existing image for a given SHA tag.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This feature is infrastructure as code, so property-based testing (generating random inputs and running 100+ iterations) is not applicable. The pipeline is a declarative script, the Dockerfile is build configuration, and the Kubernetes manifests are YAML. However, several **formal invariants** can still be stated as universally quantified properties and verified through static inspection, dry-run validation, and end-to-end pipeline runs.

### Property 1: Commit SHA used consistently across all pipeline artifacts

*For any* pipeline run triggered at a given Git commit, the 7-character short SHA used to tag the Docker image in the `Docker Build` stage, the registry path pushed in the `Docker Push` stage, the `image:` field in the Migration Job manifest, and the `image:` field in the API Deployment manifest SHALL all be identical.

No pipeline run may deploy an image whose tag was produced by a different commit than the one that triggered that run.

**Validates: Requirements 2.4, 3.1, 5.2, 6.2, 10.2**

### Property 2: Idempotency of all `kubectl apply` operations

*For any* Kubernetes resource managed by this pipeline (Namespace, Secrets, StatefulSet, Service, Deployment, Job), applying the same manifest a second time against a cluster that already contains that resource SHALL produce exit code 0 and leave the resource in the desired state — it SHALL NOT produce a conflict error or leave the resource in a partially updated state.

This invariant must hold for every `kubectl apply` call in the Deploy stage, including namespace creation, secret upserts, the PostgreSQL StatefulSet, and the API Deployment.

**Validates: Requirements 7.2, 8.1, 10.1, 10.3, 10.4**

### Property 3: Migration completes successfully before API Deployment is applied

*For any* pipeline run, the API Deployment manifest SHALL NOT be submitted to the cluster unless the Migration Job for that same commit SHA has first reached the `Complete` condition within its 120-second timeout.

Equivalently: for any pipeline run in which the Migration Job exits with a non-zero code, times out, or is never applied, the cluster's API Deployment SHALL remain at the version it held before that pipeline run began.

**Validates: Requirements 5.4, 5.5, 5.6, 5.8**

### Property 4: Sensitive credential values are never present in committed files

*For any* file committed to the repository (Jenkinsfile, Kubernetes YAML manifests, Dockerfile, shell scripts), the literal string value of any credential referenced by the credential IDs `DB_URL`, `JWT_SECRET`, `BREVO_API_KEY`, `CAMPAY_USERNAME`, `CAMPAY_PASSWORD`, `CLOUDINARY_URL`, `PG_USER`, `PG_PASSWORD`, `PG_DB` SHALL NOT appear.

The Jenkinsfile SHALL reference these values only through `withCredentials` variable bindings; manifests SHALL reference them only through `secretRef`; no file in the repository SHALL contain a base64-encoded or plaintext representation of any secret value.

**Validates: Requirements 7.1, 7.3, 7.5**

---

### Property 5: EAS Build stage failure does not affect the API deployment

*For any* pipeline run in which the Deploy stage completed successfully and the EAS Build stage subsequently fails (non-zero exit from `eas build`, network error, or any other EAS-side failure), the API Deployment applied during the Deploy stage SHALL remain in its post-deploy state — no rollback, no restart, and no mutation of any Kubernetes resource in the `content-platform` namespace shall occur as a result of the EAS Build failure.

Equivalently: the outcome of the EAS Build stage is isolated from the cluster; the two stages share no Kubernetes side-effects.

**Validates: Requirements 12.8**

---

## Testing Strategy

This feature is **infrastructure as code and pipeline configuration**. The deliverables are a `Jenkinsfile`, a `Dockerfile`, and Kubernetes YAML manifests. Property-based testing is not applicable here: there are no pure functions with varying inputs to test; correctness is verified by running the pipeline and observing cluster state.

The appropriate testing strategy combines three levels:

### 1. Dockerfile smoke test

Build the image locally and confirm the server starts:

```sh
# From monorepo root
docker build -f apps/api/Dockerfile -t api-test:local .
docker run --rm -e DATABASE_URL=postgres://u:p@host/db \
  -e JWT_SECRET=testsecret1234567 \
  -e NODE_ENV=production \
  -p 4001:4000 api-test:local &
sleep 3
curl -f http://localhost:4001/health   # must return 200
docker stop $(docker ps -q --filter ancestor=api-test:local)
```

This validates the multi-stage build, the entry point path, and that the health endpoint responds.

### 2. Kubernetes manifest schema validation

Use `kubectl apply --dry-run=client` or a tool like `kubeconform` to validate all YAML files before they reach the cluster:

```sh
kubeconform -strict -summary k8s/
# or
kubectl apply -f k8s/ --dry-run=client -n content-platform
```

This catches typos, missing required fields, and structural errors without touching a live cluster.

### 3. End-to-end pipeline integration test

Trigger the Jenkins pipeline against a real Minikube instance and verify the following checkpoints manually (or via a post-build test script):

| Checkpoint | Verification command |
|---|---|
| Quality checks passed | Jenkins console: all four commands exit 0 |
| Image present in registry | `curl http://localhost:5000/v2/content-platform-api/tags/list` |
| Postgres pod ready | `kubectl get pod -n content-platform -l app=postgres` → `Running` |
| Migration Job completed | `kubectl get job db-migrate-<sha> -n content-platform` → `Complete` |
| API pod ready | `kubectl get pod -n content-platform -l app=api` → `Running` |
| Health endpoint reachable | `curl $(minikube service api -n content-platform --url)/health` → `200` |
| Idempotent re-run | Trigger pipeline again for same commit; build passes without manual cleanup |

### 4. Secret hygiene check

Confirm no secret values appear in the Jenkinsfile or any YAML file committed to the repository:

```sh
# Should print nothing
grep -rE '(password|secret|token|key)\s*=' Jenkinsfile k8s/ --include='*.yaml' --include='*.yml'
```

### Notes on correctness properties

PBT is not applicable to this feature. The Jenkinsfile is a declarative pipeline script (not a function over inputs), the Dockerfile is build configuration, and the Kubernetes manifests are declarative YAML. All behavioural verification comes from running the actual pipeline and cluster commands described above. The existing application unit and integration tests (Vitest) continue to run inside the Quality Checks stage and provide coverage of application logic.
