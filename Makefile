.PHONY: deploy update status logs stop restart backup-db build-extension

PROFILE ?= core

deploy:
	./scripts/deploy.sh --profile $(PROFILE)

update:
	./scripts/update.sh --profile $(PROFILE)

status:
	docker compose --profile $(PROFILE) ps

logs:
	docker compose --profile $(PROFILE) logs -f api worker-media audio-ai caddy

stop:
	docker compose --profile $(PROFILE) stop

restart:
	docker compose --profile $(PROFILE) restart

backup-db:
	./scripts/backup-db.sh

build-extension:
	pnpm --filter @music/extension build
