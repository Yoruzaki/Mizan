FROM postgres:16-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends nodejs && rm -rf /var/lib/apt/lists/*
COPY scripts /scripts
ENTRYPOINT ["sh","/scripts/backup.sh"]
