# STUDIO — PHASE 1.7 LIBRECHAT RUNTIME
- **Status:** **`NO-GO`** (Blocked by `DOCKER=False`, `MONGOD=False`).
- **Pinned Compose:** `docker-compose.librechat.yml` (`ghcr.io/danny-avila/librechat:v0.7.7` + `mongo:7` with persistent `librechat_mongo_data` volume and `mongosh` healthcheck).
- **Startup Command (once Docker is installed):** `docker compose -f docker-compose.librechat.yml up -d`
- **Shutdown Command:** `docker compose -f docker-compose.librechat.yml down`
