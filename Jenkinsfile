pipeline {
    agent { label 'docker-agent' }

    tools {
        nodejs 'NodeJS_22'
    }

    parameters {
        booleanParam(name: 'BUILD_MOBILE', defaultValue: false, description: 'Trigger an EAS build for the mobile app')
    }

    environment {
        REGISTRY   = 'localhost:5000'
        IMAGE_NAME = 'content-platform-api'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    env.SHORT_SHA = sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()
                    echo "Checked out commit: ${env.SHORT_SHA}"
                }
            }
        }
        stage('Install Dependencies') {
            steps {
                sh 'npm ci'
                sh 'npm run build -w @content-platform/shared'
            }
        }
        stage('Quality Checks') {
            steps {
                sh 'npm run format:check'
                sh 'npm run lint'
                sh 'npm run typecheck'
                sh 'npm run test --workspaces --if-present'
                dir('apps/mobile') {
                    sh 'npx expo lint'
                    sh 'npm run typecheck'
                }
            }
        }
        stage('Build') {
            steps {
                sh 'npm run build -w @content-platform/api'
            }
        }
        stage('Docker Build') {
            steps {
                script {
                    sh "docker build -f apps/api/Dockerfile -t ${env.REGISTRY}/${env.IMAGE_NAME}:${env.SHORT_SHA} ."
                    if (env.BRANCH_NAME == 'main' || env.BRANCH_NAME == 'master') {
                        sh "docker tag ${env.REGISTRY}/${env.IMAGE_NAME}:${env.SHORT_SHA} ${env.REGISTRY}/${env.IMAGE_NAME}:latest"
                    }
                }
            }
        }
        stage('Docker Push') {
            steps {
                script {
                    sh "docker push ${env.REGISTRY}/${env.IMAGE_NAME}:${env.SHORT_SHA}"
                    if (env.BRANCH_NAME == 'main' || env.BRANCH_NAME == 'master') {
                        sh "docker push ${env.REGISTRY}/${env.IMAGE_NAME}:latest"
                    }
                }
            }
        }
        stage('Deploy') {
            steps {
                script {
                    // Pre-flight: verify minikube context and cluster reachability
                    def contextResult = sh(script: 'kubectl config use-context minikube', returnStatus: true)
                    if (contextResult != 0) {
                        error("Deploy aborted: 'minikube' context is not present in kubeconfig. Run 'minikube start' first.")
                    }

                    def clusterResult = sh(script: 'kubectl cluster-info', returnStatus: true)
                    if (clusterResult != 0) {
                        error("Deploy aborted: Minikube cluster is unreachable. Ensure Minikube is running before triggering the pipeline.")
                    }
                }
                withCredentials([
                    string(credentialsId: 'DB_URL',          variable: 'DATABASE_URL'),
                    string(credentialsId: 'JWT_SECRET',       variable: 'JWT_SECRET'),
                    string(credentialsId: 'BREVO_API_KEY',    variable: 'BREVO_API_KEY'),
                    string(credentialsId: 'CAMPAY_USERNAME',  variable: 'CAMPAY_APP_USERNAME'),
                    string(credentialsId: 'CAMPAY_PASSWORD',  variable: 'CAMPAY_APP_PASSWORD'),
                    string(credentialsId: 'CLOUDINARY_URL',   variable: 'CLOUDINARY_URL'),
                    string(credentialsId: 'PG_USER',          variable: 'PG_USER'),
                    string(credentialsId: 'PG_PASSWORD',      variable: 'PG_PASSWORD'),
                    string(credentialsId: 'PG_DB',            variable: 'PG_DB')
                ]) {
                    sh 'kubectl apply -f k8s/namespace.yaml'

                    sh '''
kubectl apply -f - <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: postgres-secret
  namespace: content-platform
type: Opaque
stringData:
  POSTGRES_USER: "${PG_USER}"
  POSTGRES_PASSWORD: "${PG_PASSWORD}"
  POSTGRES_DB: "${PG_DB}"
EOF
'''

                    sh '''
kubectl apply -f - <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: api-secret
  namespace: content-platform
type: Opaque
stringData:
  DATABASE_URL: "${DATABASE_URL}"
  JWT_SECRET: "${JWT_SECRET}"
  BREVO_API_KEY: "${BREVO_API_KEY}"
  CAMPAY_APP_USERNAME: "${CAMPAY_APP_USERNAME}"
  CAMPAY_APP_PASSWORD: "${CAMPAY_APP_PASSWORD}"
  CLOUDINARY_URL: "${CLOUDINARY_URL}"
  NODE_ENV: "production"
  PORT: "4000"
  CORS_ORIGIN: "*"
EOF
'''

                    // Apply PostgreSQL StatefulSet
                    sh 'kubectl apply -f k8s/postgres-statefulset.yaml'
                    sh 'kubectl rollout status statefulset/postgres -n content-platform --timeout=180s'

                    // Delete existing Migration Job (idempotent)
                    sh "kubectl delete job db-migrate-${env.SHORT_SHA} -n content-platform --ignore-not-found"

                    // Apply Migration Job with SHA substituted
                    sh "sed 's/PLACEHOLDER_SHA/${env.SHORT_SHA}/g' k8s/migration-job.yaml | kubectl apply -f -"

                    // Wait for Migration Job to complete (120s timeout)
                    def migrateResult = sh(
                        script: "kubectl wait job/db-migrate-${env.SHORT_SHA} -n content-platform --for=condition=complete --timeout=120s",
                        returnStatus: true
                    )
                    if (migrateResult != 0) {
                        error("Deploy aborted: Migration Job db-migrate-${env.SHORT_SHA} failed or timed out. API Deployment will not be applied.")
                    }

                    // Delete completed Migration Job
                    sh "kubectl delete job db-migrate-${env.SHORT_SHA} -n content-platform"

                    // Apply API Deployment with SHA substituted
                    sh "sed 's/PLACEHOLDER_SHA/${env.SHORT_SHA}/g' k8s/api-deployment.yaml | kubectl apply -f -"

                    // Wait for rollout to complete (120s timeout)
                    def rolloutResult = sh(
                        script: 'kubectl rollout status deployment/api -n content-platform --timeout=120s',
                        returnStatus: true
                    )
                    if (rolloutResult != 0) {
                        error("Deploy failed: rollout of deployment/api did not complete. Pipeline ${env.JOB_NAME} result=${currentBuild.result}")
                    }
                }
            }
        }
        stage('EAS Build') {
            when {
                anyOf {
                    tag 'v*'
                    expression { return params.BUILD_MOBILE == true }
                }
            }
            steps {
                sh 'npm install -g eas-cli'
                withCredentials([string(credentialsId: 'EXPO_TOKEN', variable: 'EXPO_TOKEN')]) {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
                        dir('apps/mobile') {
                            script {
                                def easOutput = sh(
                                    script: 'eas build --platform android --profile preview --non-interactive --json',
                                    returnStdout: true
                                ).trim()
                                def builds = new groovy.json.JsonSlurper().parseText(easOutput)
                                def buildUrl = builds[0]?.buildDetailsPageUrl ?: 'unknown'
                                echo "EAS build URL: ${buildUrl}"
                            }
                        }
                    }
                }
            }
        }
    }

    post {
        always {
            script {
                currentBuild.description = env.SHORT_SHA ?: 'unknown'
                echo "Build ${currentBuild.result ?: 'IN_PROGRESS'} — commit ${env.SHORT_SHA ?: 'unknown'}"
            }
        }
        failure {
            echo "PIPELINE FAILED: ${env.JOB_NAME} result=${currentBuild.result}"
        }
    }
}
