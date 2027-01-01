"""Configuration lue depuis l'environnement / .env. Jamais exposée par l'API."""
from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    app_version: str = "1.0.0"
    # Clé de chiffrement/signature. Obligatoire en production (36+ caractères).
    app_secret_key: str = "dev-only-secret-change-me-0123456789abcdef"

    database_url: str = "sqlite:///./sentinel.db"
    bind_host: str = "127.0.0.1"
    bind_port: int = 8000

    session_ttl_hours: int = 12
    cookie_name: str = "sid"
    cookie_secure: bool = True

    docker_proxy_url: str = "http://127.0.0.1:2375"

    uploads_root: str = "/home/fhima"
    max_upload_mb: int = 2048
    uploads_quota_gb: int = 50

    # Listes blanches (CSV)
    allowed_stacks: str = "immich,traefik,nextcloud"
    allowed_services: str = "ssh,docker,tailscaled,ufw"
    allowed_partitions: str = "/,/var/lib/docker,/mnt/nas-data"
    monitored_sites: str = ""
    backup_repos: str = ""
    # Conteneurs MongoDB gérables (CSV), ou « auto » pour tous ceux du serveur
    mongo_containers: str = ""

    # Surveillance externe
    heartbeat_url: str = ""
    heartbeat_interval_s: int = 60

    metrics_interval_s: int = 5
    alert_disk_pct: float = 85
    alert_ram_pct: float = 90

    # Notifications (tokens en env, jamais renvoyés)
    telegram_bot_token: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""

    scripts_dir: str = "/opt/sentinel/scripts"
    enable_sudo: bool = True

    # Boucles de fond (désactivables en test)
    collector_enabled: bool = True
    alerts_enabled: bool = True
    heartbeat_enabled: bool = True
    jobs_sync: bool = False

    def csv(self, value: str) -> list[str]:
        return [item.strip() for item in value.split(",") if item.strip()]

    @property
    def allowed_stacks_list(self) -> list[str]:
        return self.csv(self.allowed_stacks)

    @property
    def updatable_stacks_list(self) -> list[str]:
        """Sentinel ne peut pas se recréer lui-même ; « sans-stack » n'est pas un projet Compose."""
        return [name for name in self.allowed_stacks_list if name not in ("sentinel", "sans-stack")]

    @property
    def allowed_services_list(self) -> list[str]:
        return self.csv(self.allowed_services)

    @property
    def allowed_partitions_list(self) -> list[str]:
        return self.csv(self.allowed_partitions)

    @property
    def monitored_sites_list(self) -> list[str]:
        return self.csv(self.monitored_sites)

    @property
    def backup_repos_list(self) -> list[str]:
        return self.csv(self.backup_repos)

    @property
    def mongo_containers_list(self) -> list[str]:
        return self.csv(self.mongo_containers)


@lru_cache
def get_settings() -> Settings:
    return Settings()
