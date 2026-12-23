# Requirements Document

## Introduction

This feature adds a fully local CI/CD pipeline that uses Jenkins (running as a Docker container on the developer machine) to build, test, and deploy the `content-platform` npm-workspaces monorepo to a local Minikube Kubernetes cluster. The pipeline mirrors the existing GitHub Actions CI checks (format → lint → typecheck → test → build), then packages the deployable service (`apps/api`) into a Docker image, pushes it to a local registry reachable by Minikube, runs Drizzle database migrations inside the cluster, and performs a rolling deployment. PostgreSQL runs as a Kubernetes StatefulSet managed by Kubernetes manifests committed to the repository. Environment-specific secrets are stored in Kubernetes Secrets and injected at runtime.

## Glossary

- **Jenkins**: The self-hosted CI/CD automation server, running as a Docker container on the developer machine.
- **Minikube**: The local single-node Kubernetes cluster running on the developer machine.
- **Local_Registry**: A Docker registry container (`registry:2`) running on `localhost:5000` on the host machine, accessible by Minikube at `host.minikube.internal:5000`.
- **Pipeline**: The Jenkins declarative pipeline defined in a `Jenkinsfile` at the monorepo root.
- **Shared_Package**: The `packages/shared` workspace (`@content-platform/shared`) containing shared TypeScript types and utilities that must be built before other workspaces.
- **API_Service**: The `apps/api` workspace (`@content-platform/api`), the Express + TypeScript REST API that is containerised and deployed to Kubernetes.
- **API_Image**: The Docker image built from `apps/api`, tagged with the 7-character Git commit SHA and pushed to the Local_Registry.
- **K8s_Manifests**: Kubernetes YAML files stored under `k8s/` in the monorepo root, defining all cluster resources (Deployments, StatefulSet, Services, ConfigMaps, Secrets, Jobs).
- **Migration_Job**: A Kubernetes Job resource that runs `npm run db:migrate -w @content-platform/api` against the PostgreSQL StatefulSet before the API Deployment rolls out.
- **Jenkins_Credential**: A secret stored in Jenkins' built-in credential store and accessed via `withCredentials` in the Jenkinsfile.
- **K8s_Secret**: A Kubernetes `Secret` resource whose values are base64-encoded and mounted as environment variables into API_Service pods.
- **Health_Check**: The Kubernetes liveness and readiness probes configured on the API_Service Deployment that call `GET /health`.
- **CI_Stage**: One named stage within the Jenkins declarative pipeline (`Checkout`, `Install Dependencies`, `Quality Checks`, `Build`, `Docker Build`, `Docker Push`, `Deploy`).
- **Rolling_Update**: A Kubernetes Deployment update strategy that replaces pods one at a time to maintain availability during redeployment.

---

## Requirements

### Requirement 1: Monorepo Quality Checks

**User Story:** As a developer, I want Jenkins to run the same quality checks as the existing GitHub Actions workflow, so that the pipeline enforces consistent code standards before any artefact is built.

#### Acceptance Criteria

1. WHEN the Pipeline is triggered, THE Pipeline SHALL execute quality checks in the following order: `npm run format:check`, `npm run lint`, `npm run typecheck`, and `npm run test --workspaces --if-present`.
2. WHEN any quality check command exits with a non-zero code, THE Pipeline SHALL mark the build as failed and SHALL NOT proceed to any remaining CI_Stages in the Pipeline.
3. WHEN the Pipeline is triggered, THE Pipeline SHALL install npm dependencies by running `npm ci` using Node.js 22 before executing any quality check command.
4. WHEN running tests, THE Pipeline SHALL execute `npm run test --workspaces --if-present`, which invokes `vitest run` in each workspace that declares a `test` script.
5. WHEN the Pipeline is triggered, THE Pipeline SHALL build the Shared_Package by running `npm run build -w @content-platform/shared` before executing the typecheck or test commands in any workspace that depends on it.
6. IF the Shared_Package build command exits with a non-zero code, THEN THE Pipeline SHALL mark the build as failed and SHALL NOT proceed to the Quality Checks CI_Stage.

### Requirement 2: Docker Image Build

**User Story:** As a developer, I want the pipeline to build a production Docker image for the API service, so that the application can run in Kubernetes without a local Node.js installation.

#### Acceptance Criteria

1. IF all quality checks pass, THEN THE Pipeline SHALL build the API_Image using a multi-stage Dockerfile located at `apps/api/Dockerfile`, referencing the `IMAGE_NAME` environment variable for the image name.
2. THE Dockerfile SHALL use a Node.js 22 base image in the build stage and a Node.js 22 slim or Alpine image in the runtime stage.
3. THE Dockerfile SHALL copy only runtime-only dependencies (excluding devDependencies) and the compiled `dist/` output into the runtime stage.
4. THE Pipeline SHALL tag the API_Image with the 7-character short Git commit SHA and, only when building from the default branch, also with the tag `latest`.
5. WHEN the Docker build command exits with a non-zero code, THE Pipeline SHALL mark the overall build as failed and SHALL NOT proceed to the Docker Push CI_Stage.

### Requirement 3: Image Push to Local Registry

**User Story:** As a developer, I want images pushed to a local Docker registry that Minikube can pull from, so that image distribution works without an internet connection or external registry account.

#### Acceptance Criteria

1. WHEN the API_Image is built successfully, THE Pipeline SHALL push the API_Image to the Local_Registry using the tag format `localhost:5000/<image-name>:<sha-7>`, where `<sha-7>` is the 7-character short Git commit SHA.
2. THE Local_Registry SHALL be a `registry:2` container running on the host machine, bound to `localhost:5000`, before Jenkins is first run.
3. THE Minikube instance SHALL be started with `--insecure-registry="host.minikube.internal:5000"` so that it can pull images from the Local_Registry without TLS.
4. WHEN either the commit-SHA tag push or the `latest` tag push to the Local_Registry fails, THE Pipeline SHALL mark the build as failed and SHALL NOT proceed to the Deploy CI_Stage.
5. THE Pipeline SHALL push both the commit-SHA tag and the `latest` tag, and both pushes SHALL complete successfully before the Docker Push CI_Stage is marked as passed.
6. WHEN both tags have been pushed successfully, THE API_Image SHALL be accessible at `host.minikube.internal:5000` so that Minikube can pull it during the Deploy CI_Stage.

### Requirement 4: PostgreSQL StatefulSet

**User Story:** As a developer, I want PostgreSQL to run inside the Minikube cluster as a StatefulSet, so that database state persists across pod restarts and the entire stack is self-contained in Kubernetes.

#### Acceptance Criteria

1. THE K8s_Manifests SHALL define a Kubernetes StatefulSet for PostgreSQL 16 (`postgres:16-alpine`) in the `content-platform` namespace.
2. THE PostgreSQL StatefulSet SHALL mount a PersistentVolumeClaim with at least 1Gi of storage to `/var/lib/postgresql/data`.
3. THE PostgreSQL StatefulSet SHALL read the `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` values from a K8s_Secret named `postgres-secret`.
4. THE K8s_Manifests SHALL define a ClusterIP Service named `postgres` that exposes port 5432 within the `content-platform` namespace.
5. IF the PostgreSQL pod has not passed its readiness probe, THEN THE Migration_Job SHALL not start.
6. THE PostgreSQL StatefulSet SHALL define a readiness probe that executes `pg_isready` targeting the database specified by `POSTGRES_DB`, with an `initialDelaySeconds` of no more than 10 seconds, a `periodSeconds` of no more than 5 seconds, and a `failureThreshold` of at least 6.

### Requirement 5: Database Migration Job

**User Story:** As a developer, I want Drizzle migrations to run automatically as part of each deployment, so that the database schema is always in sync with the deployed application code.

#### Acceptance Criteria

1. WHEN the Docker Push CI_Stage completes successfully, THE Pipeline SHALL delete any existing Migration_Job resource with the same name from the cluster and then apply the Migration_Job manifest using `kubectl apply`.
2. THE Migration_Job SHALL use the API_Image tagged with the 7-character commit SHA of the current pipeline run so that it runs the migration code matching the deployment.
3. THE Migration_Job SHALL set the `DATABASE_URL` environment variable from the K8s_Secret named `api-secret`.
4. WHEN the Pipeline applies the Migration_Job manifest, THE Pipeline SHALL wait for the Migration_Job to reach a terminal state using `kubectl wait`, with a timeout of 120 seconds.
5. IF the Migration_Job pod exits with a non-zero code or the 120-second wait timeout is exceeded, THEN THE Pipeline SHALL mark the build as failed.
6. IF THE Pipeline marks the build as failed due to a Migration_Job failure or timeout, THEN THE Pipeline SHALL NOT apply the API Deployment manifest.
7. THE Migration_Job manifest SHALL set `restartPolicy: Never` and `backoffLimit: 0` so that a failed migration does not retry automatically.
8. WHEN the Migration_Job completes successfully, THE Pipeline SHALL delete the Migration_Job resource from the cluster before applying the API Deployment manifest.

### Requirement 6: API Deployment to Minikube

**User Story:** As a developer, I want the pipeline to deploy or update the API service in Minikube using a rolling update, so that the latest code is always running in the cluster after a successful build.

#### Acceptance Criteria

1. WHEN the Migration_Job completes successfully, THE Pipeline SHALL apply the K8s_Manifests for the API_Service Deployment using `kubectl apply -f k8s/api-deployment.yaml`.
2. THE API_Service Deployment SHALL reference the API_Image tagged with the current 7-character commit SHA so that each deployment rolls out the exact image built in the same pipeline run.
3. THE API_Service Deployment SHALL use `RollingUpdate` strategy with `maxUnavailable: 0` and `maxSurge: 1`.
4. THE API_Service Deployment SHALL configure a Health_Check liveness probe on `GET /health` with `initialDelaySeconds: 15`, `periodSeconds: 10`, `timeoutSeconds: 5`, and `failureThreshold: 3`.
5. THE API_Service Deployment SHALL configure a Health_Check readiness probe on `GET /health` with `initialDelaySeconds: 10`, `periodSeconds: 5`, `timeoutSeconds: 5`, and `failureThreshold: 3`.
6. WHEN `kubectl rollout status --timeout=120s` returns a non-zero exit code, THE Pipeline SHALL mark the build as failed.
7. WHEN `kubectl rollout status --timeout=120s` returns a non-zero exit code, THE Pipeline SHALL emit a failure message identifying the failed rollout to the Jenkins console output.
8. THE K8s_Manifests SHALL expose the API_Service via a Kubernetes Service of type `NodePort` with `port: 4000` and `targetPort: 4000`.

### Requirement 7: Secrets and Environment Management

**User Story:** As a developer, I want application secrets to be stored in Jenkins and Kubernetes rather than committed to source control, so that sensitive values are never exposed in the repository.

#### Acceptance Criteria

1. THE Pipeline SHALL read all sensitive values from Jenkins_Credentials using `withCredentials` blocks, using the credential IDs: `DB_URL` (database URL), `JWT_SECRET` (JWT signing key), `BREVO_API_KEY`, `CAMPAY_USERNAME`, `CAMPAY_PASSWORD`, `CLOUDINARY_URL`; THE Pipeline SHALL NOT hard-code any of these values in the Jenkinsfile.
2. WHEN the Deploy CI_Stage starts, THE Pipeline SHALL create or update the K8s_Secret named `api-secret` in the `content-platform` namespace using an idempotent `kubectl apply` operation, such that re-applying when the secret already exists updates it without error.
3. THE K8s_Secret named `api-secret` SHALL contain at minimum: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`, `PORT`, and `CORS_ORIGIN`; non-sensitive values (`NODE_ENV`, `PORT`, `CORS_ORIGIN`) SHALL be supplied via Jenkins_Credentials or Pipeline parameters and SHALL NOT be hard-coded in the Jenkinsfile.
4. THE API_Service Deployment SHALL inject all values from `api-secret` as environment variables using `envFrom.secretRef`.
5. THE K8s_Secret named `postgres-secret` SHALL contain `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB`; these values SHALL be sourced from Jenkins_Credentials using the credential IDs `PG_USER`, `PG_PASSWORD`, and `PG_DB`.
6. IF a Jenkins_Credential ID referenced in the Jenkinsfile does not exist in the Jenkins credential store, THEN THE Pipeline SHALL abort with an error message that names the missing credential ID before executing any `kubectl` command.

### Requirement 8: Namespace and Cluster Bootstrapping

**User Story:** As a developer, I want the pipeline to ensure the target Kubernetes namespace and base resources exist before deploying, so that first-run setup is automatic and repeatable.

#### Acceptance Criteria

1. WHEN the Deploy CI_Stage starts, THE Pipeline SHALL apply the `content-platform` namespace to the cluster such that re-applying when the namespace already exists produces no error and leaves the namespace unchanged.
2. THE K8s_Manifests SHALL define all resources (Deployment, StatefulSet, Service, PersistentVolumeClaim, ConfigMap) with `namespace: content-platform` in their metadata.
3. WHEN the Deploy CI_Stage starts, THE Pipeline SHALL switch the active `kubectl` context to `minikube` before executing the namespace creation step or any subsequent deploy steps.
4. IF the `minikube` context is not present in the kubeconfig at the start of the Deploy CI_Stage, THEN THE Pipeline SHALL abort with an error message indicating that the `minikube` context is missing and no deploy steps shall execute.
5. IF the Minikube API server is unreachable when the Deploy CI_Stage starts, THEN THE Pipeline SHALL abort with an error message indicating that the cluster is unreachable and no deploy steps shall execute.

### Requirement 9: Jenkinsfile Pipeline Definition

**User Story:** As a developer, I want the entire pipeline defined as code in a `Jenkinsfile` at the monorepo root, so that the pipeline is version-controlled alongside the application code.

#### Acceptance Criteria

1. THE Pipeline SHALL be defined as a Jenkins declarative pipeline in a file named `Jenkinsfile` located at the monorepo root.
2. THE Jenkinsfile SHALL define the following CI_Stages in order: `Checkout`, `Install Dependencies`, `Quality Checks`, `Build`, `Docker Build`, `Docker Push`, `Deploy`.
3. THE Jenkinsfile SHALL use a `tools` block to declare the Node.js installation using the tool name `NodeJS_22` as registered in Jenkins' Global Tool Configuration.
4. THE Pipeline SHALL declare `agent { label 'docker-agent' }` to target Jenkins agents that have Docker and `kubectl` available on their `PATH`.
5. THE Jenkinsfile SHALL define a `post { always }` block that writes a console log line stating whether the build succeeded or failed, and sets `currentBuild.description` to the Git commit SHA obtained from the `Checkout` stage.
6. IF a CI_Stage fails, THEN THE Jenkinsfile `post { failure }` block SHALL write a console log line identifying the name of the pipeline and the value of `currentBuild.result` to indicate the failure condition.

### Requirement 10: Idempotent Pipeline Execution

**User Story:** As a developer, I want to run the pipeline multiple times without manual cleanup between runs, so that re-triggering a build after a failure does not require manual intervention.

#### Acceptance Criteria

1. WHEN the Pipeline is triggered for a commit SHA that was previously built, THE Pipeline SHALL rebuild and redeploy all Kubernetes resources for that commit (including Deployments, Services, ConfigMaps, and the Migration_Job) without requiring manual deletion of any existing resource of those types.
2. THE Migration_Job name SHALL follow the format `db-migrate-<sha>`, where `<sha>` is the first 7 characters of the Git commit SHA, so that each pipeline run produces a uniquely named Job resource within the same namespace.
3. THE `kubectl apply` commands in the Deploy CI_Stage SHALL be idempotent, such that re-applying any Deployment, Service, or ConfigMap that already exists updates it in place rather than failing.
4. THE Pipeline SHALL NOT use `kubectl create` for any Deployment, Service, or ConfigMap resource that may already exist in the cluster.
5. WHEN the Local_Registry already contains the commit-SHA tagged image, THE Pipeline SHALL overwrite it by pushing the newly built image again, ensuring the registry holds the image produced by the current run for that SHA.
6. IF the push to the Local_Registry fails during an overwrite attempt, THEN THE Pipeline SHALL mark the build as failed and SHALL NOT proceed to the Deploy CI_Stage, preserving the previously stored image for that SHA unchanged.

### Requirement 11: Mobile App CI Checks

**User Story:** As a developer, I want Jenkins to run lint and typecheck on the mobile app during every pipeline run, so that code quality issues in the mobile workspace are caught before any artefact is built or deployed.

#### Acceptance Criteria

1. WHEN the Pipeline is triggered, THE Pipeline SHALL execute `expo lint` in the `apps/mobile` workspace as part of the Quality Checks CI_Stage.
2. WHEN the Pipeline is triggered, THE Pipeline SHALL execute `tsc --noEmit` in the `apps/mobile` workspace as part of the Quality Checks CI_Stage.
3. WHEN either the `expo lint` or `tsc --noEmit` command for the mobile workspace exits with a non-zero code, THE Pipeline SHALL mark the build as failed and SHALL NOT proceed to any remaining CI_Stages.
4. THE Pipeline SHALL run the mobile app CI checks in the same Quality Checks CI_Stage as the existing API quality checks, so that both workspaces are validated before any build stage begins.
5. THE Pipeline SHALL NOT execute a test command for the mobile workspace, as the `@content-platform/mobile` package declares no test script.

### Requirement 12: EAS Build for Mobile App

**User Story:** As a developer, I want the pipeline to trigger an EAS build for the mobile app when a release tag is pushed or when explicitly requested, so that a distributable APK is produced and traceable to the pipeline run that created it.

#### Acceptance Criteria

1. WHEN the Pipeline is triggered by a Git tag matching the pattern `v*` (e.g. `v1.0.0`), THE Pipeline SHALL trigger an EAS build using the `preview` profile after the Deploy CI_Stage completes successfully.
2. WHEN the Pipeline is triggered with the `BUILD_MOBILE` parameter set to `true`, THE Pipeline SHALL trigger an EAS build using the `preview` profile after the Deploy CI_Stage completes successfully.
3. WHEN neither condition in criteria 1 nor criteria 2 is met, THE Pipeline SHALL skip the EAS Build CI_Stage without marking the build as failed.
4. THE Pipeline SHALL authenticate with EAS by reading the `EXPO_TOKEN` value from a Jenkins_Credential with ID `EXPO_TOKEN` using a `withCredentials` block, and SHALL NOT hard-code the token value in the Jenkinsfile.
5. WHEN the EAS Build CI_Stage runs, THE Pipeline SHALL execute `eas build --platform android --profile preview --non-interactive --json` in the `apps/mobile` workspace directory.
6. WHEN the EAS build command completes successfully, THE Pipeline SHALL parse the build URL from the JSON output and write it to the Jenkins console output.
7. THE `preview` EAS build profile SHALL produce an APK (`buildType: apk`) for internal distribution, as defined in `eas.json` with the EAS project ID `99027187-1a26-49be-b65c-756bf83f4783`.
8. WHEN the EAS build command exits with a non-zero code, THE Pipeline SHALL mark the EAS Build CI_Stage as failed and SHALL NOT roll back or affect the API deployment that completed in the Deploy CI_Stage.
9. THE Pipeline agent SHALL have the EAS CLI available, installed via `npm install -g eas-cli`, before the EAS Build CI_Stage executes.
10. THE EAS Build CI_Stage SHALL run after the Deploy CI_Stage and SHALL be the final CI_Stage in the Pipeline.
