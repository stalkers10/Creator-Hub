# Implementation Plan: Jenkins CI/CD → Minikube (jenkins-cicd-k8s)

## Overview

Create the infrastructure-as-code artefacts that wire the `content-platform` monorepo to a local Jenkins → Minikube CI/CD pipeline. The deliverables are a `Jenkinsfile` at the monorepo root, a multi-stage `apps/api/Dockerfile`, and a set of Kubernetes manifests under `k8s/`. No application source code changes are required.

## Tasks

- [x] 1. Create the `k8s/` directory and namespace manifest
  - [x] 1.1 Create `k8s/namespace.yaml`
    - Define a `Namespace` resource named `content-platform`
    - _Requirements: 8.1, 8.2_

- [x] 2. Create Kubernetes manifests for PostgreSQL
  - [x] 2.1 Create `k8s/postgres-statefulset.yaml`
    - Define the `StatefulSet` for `postgres:16-alpine` in namespace `content-platform`
    - Configure `envFrom.secretRef` pointing to `postgres-secret` for `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
    - Add a `volumeClaimTemplate` named `pgdata` requesting at least `1Gi` storage, mounted at `/var/lib/postgresql/data`
    - Add a readiness probe using `pg_isready -d $(POSTGRES_DB)` with `initialDelaySeconds: 10`, `periodSeconds: 5`, `failureThreshold: 6`
    - Define a `ClusterIP` Service named `postgres` on port 5432 in the same file
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 2.2 Validate `postgres-statefulset.yaml` schema
    - Run `kubectl apply -f k8s/postgres-statefulset.yaml --dry-run=client -n content-platform` and confirm exit code 0
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6_

- [x] 3. Create the Migration Job manifest template
  - [x] 3.1 Create `k8s/migration-job.yaml`
    - Define a `Job` named `db-migrate-PLACEHOLDER_SHA` (the pipeline substitutes the actual SHA at deploy time using `sed` or `envsubst`)
    - Set `backoffLimit: 0` and `restartPolicy: Never`
    - Use image `host.minikube.internal:5000/content-platform-api:PLACEHOLDER_SHA`
    - Set the container command to `["npm", "run", "db:migrate", "-w", "@content-platform/api"]`
    - Configure `envFrom.secretRef` pointing to `api-secret`
    - Set `namespace: content-platform`
    - _Requirements: 5.2, 5.3, 5.7, 10.2_

  - [x] 3.2 Validate `migration-job.yaml` schema
    - Run `kubectl apply -f k8s/migration-job.yaml --dry-run=client -n content-platform` and confirm exit code 0
    - _Requirements: 5.2, 5.3, 5.7_

- [x] 4. Create the API Deployment and Service manifest
  - [x] 4.1 Create `k8s/api-deployment.yaml`
    - Define a `Deployment` named `api` in namespace `content-platform`
    - Set image to `host.minikube.internal:5000/content-platform-api:PLACEHOLDER_SHA` (substituted at deploy time)
    - Set `strategy.type: RollingUpdate` with `maxUnavailable: 0` and `maxSurge: 1`
    - Configure `envFrom.secretRef` pointing to `api-secret`
    - Add a liveness probe on `GET /health` port 4000 with `initialDelaySeconds: 15`, `periodSeconds: 10`, `timeoutSeconds: 5`, `failureThreshold: 3`
    - Add a readiness probe on `GET /health` port 4000 with `initialDelaySeconds: 10`, `periodSeconds: 5`, `timeoutSeconds: 5`, `failureThreshold: 3`
    - Define a `NodePort` Service named `api` with `port: 4000` and `targetPort: 4000` in the same file
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.8_

  - [x] 4.2 Validate `api-deployment.yaml` schema
    - Run `kubectl apply -f k8s/api-deployment.yaml --dry-run=client -n content-platform` and confirm exit code 0
    - _Requirements: 6.1, 6.3, 6.4, 6.5, 6.8_

- [x] 5. Checkpoint — validate all Kubernetes manifests
  - Ensure all four YAML files pass `kubectl apply --dry-run=client`, ask the user if questions arise.

- [x] 6. Create the multi-stage `apps/api/Dockerfile`
  - [x] 6.1 Write the `builder` stage
    - Base image `node:22-alpine`; set `WORKDIR /app`
    - Copy monorepo root `package*.json` and all workspace-level `package.json` files, preserving directory paths
    - Run `npm ci` to install all dependencies (including devDependencies)
    - Copy the full source tree
    - Run `npm run build -w @content-platform/shared` then `npm run build -w @content-platform/api`
    - _Requirements: 2.1, 2.2, 1.5_

  - [x] 6.2 Write the `runtime` stage
    - Base image `node:22-alpine`; set `WORKDIR /app` and `ENV NODE_ENV=production`
    - Copy `package*.json` files from the `builder` stage; run `npm ci --omit=dev`
    - Copy `packages/shared/dist/` and `apps/api/dist/` from the `builder` stage
    - Copy `apps/api/drizzle/` migration files from the `builder` stage
    - `EXPOSE 4000`; set `CMD ["node", "apps/api/dist/server.js"]`
    - _Requirements: 2.2, 2.3_

  - [x] 6.3 Smoke-test the Dockerfile locally
    - Build with `docker build -f apps/api/Dockerfile -t api-test:local .` from the monorepo root and confirm exit code 0
    - Run the container with the minimum required env vars (`DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`) and verify `GET /health` returns HTTP 200
    - _Requirements: 2.1, 2.2, 2.3_

- [x] 7. Write the `Jenkinsfile`
  - [x] 7.1 Define the pipeline skeleton and global configuration
    - Declare `agent { label 'docker-agent' }` and `tools { nodejs 'NodeJS_22' }`
    - Add a `parameters` block declaring `BUILD_MOBILE` as a `booleanParam` with `defaultValue: false`
    - Add an `environment` block with non-secret values: `REGISTRY = 'localhost:5000'`, `IMAGE_NAME = 'content-platform-api'`; derive `SHORT_SHA` from `sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()` inside the `Checkout` stage and export it
    - Declare the eight stages in order: `Checkout`, `Install Dependencies`, `Quality Checks`, `Build`, `Docker Build`, `Docker Push`, `Deploy`, `EAS Build`
    - Add `post { always { ... } failure { ... } }` blocks: `always` sets `currentBuild.description` to `SHORT_SHA` and echoes build result; `failure` echoes pipeline name and `currentBuild.result`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 12.2_

  - [x] 7.2 Implement the `Checkout` and `Install Dependencies` stages
    - `Checkout`: use `checkout scm`; capture and store `SHORT_SHA`
    - `Install Dependencies`: run `npm ci`, then `npm run build -w @content-platform/shared`; fail the stage if either command exits non-zero
    - _Requirements: 1.3, 1.5, 1.6_

  - [x] 7.3 Implement the `Quality Checks` stage
    - Run the four monorepo-wide commands in sequence: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test --workspaces --if-present`
    - Run mobile workspace checks in the same stage: `cd apps/mobile && npx expo lint` then `cd apps/mobile && tsc --noEmit` (or use `dir('apps/mobile')` blocks)
    - Any non-zero exit from any command must fail the stage and halt the pipeline; do NOT add a test command for the mobile workspace
    - _Requirements: 1.1, 1.2, 1.4, 11.1, 11.2, 11.3, 11.4, 11.5_

  - [x] 7.4 Implement the `Build` stage
    - Run `npm run build -w @content-platform/api`
    - _Requirements: 2.1_

  - [x] 7.5 Implement the `Docker Build` stage
    - Run `docker build -f apps/api/Dockerfile -t ${REGISTRY}/${IMAGE_NAME}:${SHORT_SHA} .`
    - Tag with `latest` using `docker tag` when the current branch is the default branch
    - Fail the stage on non-zero exit; do not proceed to Docker Push
    - _Requirements: 2.1, 2.4, 2.5_

  - [x] 7.6 Implement the `Docker Push` stage
    - Push the commit-SHA tag: `docker push ${REGISTRY}/${IMAGE_NAME}:${SHORT_SHA}`
    - Push the `latest` tag when on the default branch: `docker push ${REGISTRY}/${IMAGE_NAME}:latest`
    - Both pushes must succeed; fail the stage on any non-zero exit
    - _Requirements: 3.1, 3.4, 3.5, 10.5, 10.6_

  - [x] 7.7 Implement the `Deploy` stage — pre-flight checks
    - Run `kubectl config use-context minikube`; call `error()` with a descriptive message if it fails (context missing)
    - Run `kubectl cluster-info`; call `error()` with a descriptive message if it fails (cluster unreachable)
    - Both checks must run before any resource creation; use a `script` block so failures surface as stage errors
    - _Requirements: 8.3, 8.4, 8.5_

  - [x] 7.8 Implement the `Deploy` stage — credential binding and secret creation
    - Use a `withCredentials` block binding all nine credential IDs (`DB_URL`, `JWT_SECRET`, `BREVO_API_KEY`, `CAMPAY_USERNAME`, `CAMPAY_PASSWORD`, `CLOUDINARY_URL`, `PG_USER`, `PG_PASSWORD`, `PG_DB`) to shell variables; do not hard-code any value
    - Apply `k8s/namespace.yaml` with `kubectl apply -f k8s/namespace.yaml`
    - Generate `postgres-secret` as a here-document YAML and pipe to `kubectl apply -f -`
    - Generate `api-secret` as a here-document YAML (including `DATABASE_URL`, `JWT_SECRET`, `BREVO_API_KEY`, `CAMPAY_APP_USERNAME`, `CAMPAY_APP_PASSWORD`, `CLOUDINARY_URL`, `NODE_ENV=production`, `PORT=4000`, `CORS_ORIGIN`) and pipe to `kubectl apply -f -`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.1_

  - [x] 7.9 Implement the `Deploy` stage — PostgreSQL StatefulSet and Migration Job
    - Apply `k8s/postgres-statefulset.yaml` with `kubectl apply -f k8s/postgres-statefulset.yaml`
    - Delete any existing Migration Job with name `db-migrate-${SHORT_SHA}` using `kubectl delete job db-migrate-${SHORT_SHA} -n content-platform --ignore-not-found`
    - Substitute `PLACEHOLDER_SHA` with `${SHORT_SHA}` in `k8s/migration-job.yaml` using `sed` or `envsubst`, then pipe to `kubectl apply -f -`
    - Wait for job completion: `kubectl wait job/db-migrate-${SHORT_SHA} -n content-platform --for=condition=complete --timeout=120s`; fail the stage and skip API Deployment if the wait exits non-zero
    - Delete the completed Migration Job: `kubectl delete job db-migrate-${SHORT_SHA} -n content-platform`
    - _Requirements: 4.5, 5.1, 5.4, 5.5, 5.6, 5.7, 5.8, 10.1, 10.2_

  - [x] 7.10 Implement the `Deploy` stage — API Deployment and rollout check
    - Substitute `PLACEHOLDER_SHA` with `${SHORT_SHA}` in `k8s/api-deployment.yaml` and pipe to `kubectl apply -f -`
    - Run `kubectl rollout status deployment/api -n content-platform --timeout=120s`; on non-zero exit, emit a failure message identifying the pipeline name and `currentBuild.result`, then fail the stage
    - _Requirements: 6.1, 6.6, 6.7, 10.1, 10.3_

  - [x] 7.11 Implement the `EAS Build` stage
    - Wrap the entire stage body in `when { anyOf { tag 'v*'; expression { return params.BUILD_MOBILE == true } } }` so it is skipped when neither condition is met without marking the build failed
    - Install EAS CLI on the agent at the start of the stage: `npm install -g eas-cli`
    - Use a `withCredentials` block binding credential ID `EXPO_TOKEN` to a shell variable; do not hard-code the token
    - Inside a `dir('apps/mobile')` block, run `eas build --platform android --profile preview --non-interactive --json` and capture the JSON output
    - Parse the build URL from the JSON output and write it to the Jenkins console (e.g. `echo "EAS build URL: ${buildUrl}"`)
    - Wrap the EAS commands in a `catchError(buildResult: 'FAILURE', stageResult: 'FAILURE')` block so that an EAS failure marks only this stage as failed and does not roll back or affect any Kubernetes resource applied in the Deploy stage
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10_

- [x] 8. Checkpoint — full Jenkinsfile review
  - Confirm: no credential value is hard-coded; all credential IDs are referenced only via `withCredentials`; `kubectl create` is not used for any resource; `SHORT_SHA` is consistent across Docker tags, Migration Job name, and Deployment image; `BUILD_MOBILE` parameter is declared; `EAS Build` is the final stage. Ask the user if questions arise.

- [x] 9. Final validation — secret hygiene check
  - [x] 9.1 Run the secret hygiene grep
    - Execute `grep -rn 'password\|secret\|token\|api.key' Jenkinsfile k8s/ --include='*.yaml' --include='*.yml'` and confirm the output contains no literal secret values — only references such as `secretRef`, credential variable names, or comments
    - _Requirements: 7.1, 7.3, 7.5_

  - [x] 9.2 Run all Kubernetes manifests through dry-run validation one final time
    - Execute `kubectl apply -f k8s/ --dry-run=client -n content-platform` against all files simultaneously and confirm exit code 0
    - _Requirements: 8.1, 8.2, 10.3_

- [x] 10. Final checkpoint — Ensure all validation steps pass
  - Ensure the Dockerfile builds cleanly, all YAML manifests pass dry-run validation, and the secret hygiene check produces no findings. Ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster first-pass implementation
- Property-based testing is not applicable to this feature (infrastructure as code — Jenkinsfile, Dockerfile, Kubernetes YAML); verification is through static dry-run validation, schema checks, and an end-to-end pipeline run
- The Migration Job manifest uses a `PLACEHOLDER_SHA` token that the Deploy stage replaces at runtime via `sed` or `envsubst`; the same pattern applies to the API Deployment image tag
- The `postgres-secret` and `api-secret` Kubernetes Secrets are **never** stored as YAML files in the repository; they are generated and applied inline by the Jenkinsfile Deploy stage
- All `kubectl apply` calls are idempotent by design; `kubectl create` must not be used for any resource that persists between runs
- The local registry (`localhost:5000`) and Minikube must be running before the pipeline is triggered; the pipeline does not start them
- Mobile workspace checks (`expo lint`, `tsc --noEmit`) run inside the same `Quality Checks` stage as API checks; there is no separate mobile CI stage and no test command for `@content-platform/mobile`
- The `EAS Build` stage is conditional and its failure is isolated — the API deployment already applied in Deploy is never rolled back or affected by an EAS failure
- EAS CLI is installed on the agent at the start of the `EAS Build` stage via `npm install -g eas-cli`; the `EXPO_TOKEN` credential is never hard-coded

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "4.2"] },
    { "id": 3, "tasks": ["6.1"] },
    { "id": 4, "tasks": ["6.2"] },
    { "id": 5, "tasks": ["6.3", "7.1"] },
    { "id": 6, "tasks": ["7.2"] },
    { "id": 7, "tasks": ["7.3"] },
    { "id": 8, "tasks": ["7.4"] },
    { "id": 9, "tasks": ["7.5"] },
    { "id": 10, "tasks": ["7.6"] },
    { "id": 11, "tasks": ["7.7"] },
    { "id": 12, "tasks": ["7.8"] },
    { "id": 13, "tasks": ["7.9"] },
    { "id": 14, "tasks": ["7.10"] },
    { "id": 15, "tasks": ["7.11"] },
    { "id": 16, "tasks": ["9.1"] },
    { "id": 17, "tasks": ["9.2"] }
  ]
}
```
