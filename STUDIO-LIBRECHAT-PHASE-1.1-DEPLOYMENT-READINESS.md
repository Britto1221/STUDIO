# STUDIO — LIBRECHAT PHASE 1.1 DEPLOYMENT READINESS

- **Pinned Images (`docker-compose.librechat.yml`):** `ghcr.io/danny-avila/librechat:v0.7.7` and `mongo:7` with persistent `librechat_mongo_data` volume and `mongosh` healthcheck.
- **Blocker:** `docker` is not installed in this Windows environment, so live container startup remains `BLOCKED` until Docker Desktop / WSL2 Docker is provisioned.
