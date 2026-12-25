# Ubuntu (et non python:slim) : l'application lit systemd, journald et APT de l'hôte.
FROM ubuntu:24.04

RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates iproute2 procps python3 python3-venv smartmontools sudo systemd tzdata \
 && rm -rf /var/lib/apt/lists/*

# Même UID/GID que le propriétaire de UPLOADS_ROOT sur le serveur (voir .env).
ARG APP_UID=1000
ARG APP_GID=1000
RUN if id ubuntu >/dev/null 2>&1; then userdel -r ubuntu 2>/dev/null || true; fi \
 && groupadd --non-unique --gid "$APP_GID" dashboard \
 && useradd --non-unique --uid "$APP_UID" --gid "$APP_GID" --no-create-home \
      --shell /usr/sbin/nologin dashboard

WORKDIR /opt/sentinel/backend
COPY requirements.txt ./
RUN python3 -m venv /opt/sentinel/venv \
 && /opt/sentinel/venv/bin/pip install --no-cache-dir -r requirements.txt

COPY alembic.ini ./
COPY app ./app
COPY migrations ./migrations

# Scripts d'origine + un lanceur du même nom, qui les exécute sur l'hôte.
# Les règles sudoers (une ligne exacte par commande) restent celles du projet.
COPY scripts /opt/sentinel/host-scripts
COPY docker/run-on-host.sh docker/init-db.sh /opt/sentinel/docker/
COPY deploy/sudoers.sentinel /etc/sudoers.d/sentinel
RUN mkdir /opt/sentinel/scripts \
 && for script in /opt/sentinel/host-scripts/*.sh; do \
      install -m 0755 /opt/sentinel/docker/run-on-host.sh "/opt/sentinel/scripts/$(basename "$script")"; \
    done \
 && chmod 0755 /opt/sentinel/docker/*.sh \
 && chmod 0440 /etc/sudoers.d/sentinel \
 && visudo -cf /etc/sudoers.d/sentinel

ENV PATH=/opt/sentinel/venv/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER dashboard
CMD ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--workers", "1", \
     "--proxy-headers", "--forwarded-allow-ips", "127.0.0.1", "--timeout-graceful-shutdown", "10"]
