SHELL := /bin/sh

VERSION ?= $(shell git describe --tags --always 2>/dev/null || echo 0.0.0-unknown)
DASHBOARD_PORT ?= 80
PROJECT_NAME ?= simdb-dashboard
COMPOSE_PROJECT_NAME ?= $(PROJECT_NAME)-$(DASHBOARD_PORT)

ifeq ($(USE_HTTPS),1)
DASHBOARD_HTTPS_PORT ?= 443
export DASHBOARD_HTTPS_PORT
COMPOSE_FILE ?= docker-compose.yml:docker-compose.https.yml
else
COMPOSE_FILE ?= docker-compose.yml
endif

# Used by docker-compose
export DASHBOARD_PORT
export COMPOSE_PROJECT_NAME

DOCKER_CMD ?= docker
DOCKER_BUILD ?= $(DOCKER_CMD) build --build-arg APP_VERSION="$(VERSION)"
DOCKER_COMPOSE ?= APP_VERSION="$(VERSION)" COMPOSE_FILE="$(COMPOSE_FILE)" $(DOCKER_CMD) compose

# systemd-install destinations
package_optdir ?= /opt/$(PROJECT_NAME)
package_etcdir ?= /etc/$(PROJECT_NAME)
systemd_unitdir ?= /etc/systemd/system

DEV_IMAGE := simdb-dashboard:dev
BUILD_IMAGE := simdb-dashboard:build
SERVICE_IMAGE := simdb-dashboard:service

.DEFAULT_GOAL := service

.PHONY: \
	build \
	builder \
	certs \
	dev \
	dev-node \
	dist \
	distclean \
	down \
	help \
	lint \
	list \
	list-all \
	logs-f \
	service \
	shell \
	systemd-disable \
	systemd-daemon-reload \
	systemd-enable \
	systemd-installdirs \
	systemd-install \
	systemd-status \
	systemd-start \
	systemd-stop \
	systemd-uninstall \
	test \
	type-check \
	up \
	update-base \
	update-deps \
	version

help:
	@echo "Core workflow:"
	@echo "  make service         Build and tag final service image"
	@echo ""
	@echo "Compose service (make service first):"
	@echo "  make up              Start simdb-dashboard service using prebuilt service image"
	@echo "  make down            Stop simdb-dashboard service"
	@echo "  make list            List container matching the selected DASHBOARD_PORT"
	@echo "  make list-all        List all simdb-dashboard-* containers"
	@echo "  make logs-f          Follow logs of the started simdb-dashboard service"
	@echo "  make shell           Enter shell in the started simdb-dashboard service"
	@echo ""
	@echo "HTTPS toggle (set USE_HTTPS=1):"
	@echo "  make certs                 Generate + install CA-signed TLS certs into docker/nginx/tls"
	@echo "  make service               Same image serves HTTP and HTTPS (no HTTPS-specific build)"
	@echo "  USE_HTTPS=1 make up        Start with docker-compose.https.yml override (server-https.conf, port 443)"
	@echo "  USE_HTTPS=1 make down      Stop dashboard started with the HTTPS compose override"
	@echo "  USE_HTTPS=1 make logs-f    Follow logs of the HTTPS compose service"
	@echo "  USE_HTTPS=1 make shell     Enter shell in the started HTTPS compose service"
	@echo ""
	@echo "Dockerfile stage targets:"
	@echo "  make builder         Build builder stage (dependency setup + source prep)"
	@echo "  make build           Build application build stage and tag $(BUILD_IMAGE)"
	@echo ""
	@echo "Developer utilities:"
	@echo "  make lint            Run lint checks against the build image (make build first)"
	@echo "  make type-check      Run TypeScript type checks against the build image (make build first)"
	@echo "  make test            Run unit tests against the build image (make build first)"
	@echo "  make dev             Run Vite dev server with live reload (Docker, or local Node.js if no Docker)"
	@echo "  make dev-node        Run Vite dev server with the local Node.js install"
	@echo "                      SimDB servers: dashboard/dev-servers.json, see docs/development.md"
	@echo "  make version         Show git-derived application version"
	@echo ""
	@echo "Artifacts and maintenance:"
	@echo "  make simdb-dashboard-service.tar    Export runnable service image"
	@echo "  make dist            Export Single Page Application artifact to ./dist/"
	@echo "  make update-base     Rebuild service image pulling latest base images"
	@echo "  make update-deps     Update npm lockfile and audit-fix deps via Docker"
	@echo "  make distclean       Remove local artifacts and compose runtime state"
	@echo ""
	@echo "Systemd integration (run with sudo; see docs/installation.md):"
	@echo "  sudo make systemd-install           Copy files to $(package_optdir) and $(package_etcdir)"
	@echo "  sudo make systemd-enable            systemctl daemon-reload && systemctl enable simdb-dashboard"
	@echo "  sudo make systemd-start             systemctl start  simdb-dashboard"
	@echo "  sudo make systemd-status            systemctl status simdb-dashboard"
	@echo "  sudo make systemd-stop              systemctl stop   simdb-dashboard"
	@echo "  sudo make systemd-disable           systemctl stop && systemctl disable simdb-dashboard"
	@echo "  sudo make systemd-uninstall         Remove files installed by systemd-install"
	@echo "  HTTPS with systemd: uncomment COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml:docker-compose.systemd.yml in /etc/simdb-dashboard/simdb-dashboard.env"
	@echo ""
	@echo "Environment variable examples:"
	@echo "  Start simdb-dashboard at alternative DASHBOARD_PORT, with simdb server at API_PORT:"
	@echo "    DASHBOARD_PORT=8080 API_PORT=5100 make up"
	@echo "  Start HTTPS dashboard with alternative HTTP/HTTPS host ports:"
	@echo "    DASHBOARD_PORT=8080 DASHBOARD_HTTPS_PORT=8443 USE_HTTPS=1 make up"

# Generate and install CA-signed TLS certificates (scripts/certs/Makefile).
certs:
	$(MAKE) -C scripts/certs install

# Compose targets
up:
	$(DOCKER_COMPOSE) up -d --no-build

down:
	$(DOCKER_COMPOSE) down

list:
	$(DOCKER_CMD) ps \
		--filter "label=com.docker.compose.project=$(COMPOSE_PROJECT_NAME)" \
		--filter "label=io.simdb.component=dashboard"

list-all:
	$(DOCKER_CMD) ps --filter "label=io.simdb.component=dashboard"

logs-f:
	$(DOCKER_COMPOSE) logs -f

shell:
	$(DOCKER_COMPOSE) exec dashboard sh


# Dockerfile stages
builder:
	$(DOCKER_BUILD) --target builder .

build:
	$(DOCKER_BUILD) --target build -t $(BUILD_IMAGE) .

service:
	$(DOCKER_BUILD) --target service -t $(SERVICE_IMAGE) .

# Developer utilities
lint:
	$(DOCKER_CMD) run $(BUILD_IMAGE) npm run lint

type-check:
	$(DOCKER_CMD) run $(BUILD_IMAGE) npm run type-check

test:
	$(DOCKER_CMD) run $(BUILD_IMAGE) npm run test:unit -- --run

# SimDB servers for the dev server
dev:
ifneq ($(shell command -v $(DOCKER_CMD) 2>/dev/null),)
	$(DOCKER_BUILD) --target dev -t $(DEV_IMAGE) .
	$(DOCKER_CMD) run --rm -p 127.0.0.1:5173:5173 \
		-e SIMDB_DEV_SERVER -e SIMDB_DEV_FIREWALL_PASSWORD -e SIMDB_DEV_F5_PASSWORD \
		-e SIMDB_DEV_FIREWALL_USERNAME="$${SIMDB_DEV_FIREWALL_USERNAME:-$${SIMDB_DEV_F5_USERNAME:-$$USER}}" \
		-v "$(PWD)/dashboard":/app \
		-v simdb_dashboard_node_modules:/app/node_modules \
		-w /app $(DEV_IMAGE)
else
	@echo "'$(DOCKER_CMD)' not found: running the dev server with local Node.js"
	$(MAKE) dev-node
endif

# Vite dev server with the local Node.js install
dev-node:
	cd dashboard && { [ -x node_modules/.bin/vite ] || npm ci; } && npm run dev

version:
	@echo $(VERSION)

# Artifacts and maintenance
dist: build
	mkdir -p dist
	$(DOCKER_CMD) rm -f tmp_dist_container >/dev/null 2>&1 || true
	$(DOCKER_CMD) create --name tmp_dist_container $(BUILD_IMAGE) >/dev/null
	$(DOCKER_CMD) cp tmp_dist_container:/app/dist/. ./dist
	$(DOCKER_CMD) rm tmp_dist_container >/dev/null

simdb-dashboard-service.tar: service
	$(DOCKER_CMD) save -o simdb-dashboard-service.tar $(SERVICE_IMAGE)
	@echo "Service image exported: simdb-dashboard-service.tar"
	@echo "To load and run the image:"
	@echo "  docker load -i simdb-dashboard-service.tar"
	@echo "  docker run --rm -p 8080:80 --add-host host.docker.internal:host-gateway simdb-dashboard:service"
	@echo "To load and run the local image via the systemd service:"
	@echo "  sudo make systemd-install systemd-enable  # if not already done"
	@echo "  docker load -i simdb-dashboard-service.tar  # Loaded image: simdb-dashboard:service"
	@echo "  sudo vim /etc/simdb-dashboard/simdb-dashboard.env  # update SIMDB_DASHBOARD_IMAGE=simdb-dashboard SIMDB_DASHBOARD_TAG=service"

update-base:
	$(DOCKER_BUILD) --no-cache --pull --target service -t $(SERVICE_IMAGE) .

update-deps: dashboard/package-lock.json

# File target: only runs if package-lock.json is missing or older than package.json.
dashboard/package-lock.json: dashboard/package.json
	$(DOCKER_CMD) run --rm -v "$(PWD)/dashboard":/app -w /app node:24-alpine sh -c \
		"npm install --package-lock-only && npm audit fix && npm list"

distclean:
	APP_VERSION="$(VERSION)" COMPOSE_FILE="docker-compose.yml" $(DOCKER_CMD) compose down --volumes --remove-orphans --rmi local
	APP_VERSION="$(VERSION)" COMPOSE_FILE="docker-compose.yml:docker-compose.https.yml" $(DOCKER_CMD) compose down --volumes --remove-orphans --rmi local
	$(DOCKER_CMD) rmi -f $(BUILD_IMAGE) $(SERVICE_IMAGE) $(DEV_IMAGE) >/dev/null 2>&1 || true
	$(DOCKER_CMD) volume rm -f simdb_dashboard_node_modules >/dev/null 2>&1 || true
	rm -rf dist

# Systemd integration (run with sudo).
# This deployment workflow is documented in: docs/installation.md#systemd-deployment-profile-published-image
systemd-installdirs:
	mkdir -p \
		$(DESTDIR)/$(package_etcdir) \
		$(DESTDIR)/$(package_optdir) \
		$(DESTDIR)/$(package_optdir)/docker/nginx/tls/ \
		$(DESTDIR)/$(package_optdir)/docker/nginx/templates/snippets \
		$(DESTDIR)/$(systemd_unitdir)

systemd-install: systemd-installdirs
	install -m 644 \
		docker-compose.https.yml \
		docker-compose.systemd.yml \
		docker-compose.yml \
		$(DESTDIR)/$(package_optdir)
	install -m 600 \
		docker/nginx/tls/server.key \
		$(DESTDIR)/$(package_optdir)/docker/nginx/tls/ \
		|| echo "WARNING: docker/nginx/tls/server.key not found, skipping."
	install -m 644 \
		docker/nginx/tls/server.pem \
		$(DESTDIR)/$(package_optdir)/docker/nginx/tls/ \
		|| echo "WARNING: docker/nginx/tls/server.pem not found, skipping."
	install -m 644 \
		docker/nginx/templates/default.conf.template \
		$(DESTDIR)/$(package_optdir)/docker/nginx/templates/
	install -m 644 \
		docker/nginx/templates/snippets/location-dashboard.conf.template \
		docker/nginx/templates/snippets/location-simdb_proxy.conf.template \
		docker/nginx/templates/snippets/runtime-config-template.js \
		docker/nginx/templates/snippets/server-http.conf.template \
		docker/nginx/templates/snippets/server-https.conf.template \
		$(DESTDIR)/$(package_optdir)/docker/nginx/templates/snippets
	install -m 644 \
		scripts/simdb-dashboard.env.example \
		$(DESTDIR)/$(package_etcdir)/simdb-dashboard.env.example
	cd $(DESTDIR)/$(package_etcdir) && \
		[ ! -f simdb-dashboard.env ] && \
		install -m 644 simdb-dashboard.env.example simdb-dashboard.env || \
		true
	install -m 644 \
		docker/site-config/runtime-config.local.js.example \
		$(DESTDIR)/$(package_etcdir)/runtime-config.local.js.example
	install -m 644 \
		scripts/simdb-dashboard.service \
		$(DESTDIR)/$(systemd_unitdir)/simdb-dashboard.service

systemd-uninstall: systemd-disable
	-rm -f --interactive $(DESTDIR)/$(systemd_unitdir)/simdb-dashboard.service
	-rm -rf --interactive $(DESTDIR)/$(package_etcdir)
	-rm -rf --interactive $(DESTDIR)/$(package_optdir)

systemd-daemon-reload:
	systemctl daemon-reload

systemd-enable: systemd-daemon-reload

systemd-disable: systemd-stop

systemd-start systemd-status systemd-stop systemd-enable systemd-disable:
	-systemctl $(patsubst systemd-%,%,$@) simdb-dashboard

