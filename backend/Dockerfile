FROM node:22-alpine

WORKDIR /app

# postgresql-client provee pg_dump (requerido por backup job)
# gzip ya viene en alpine
RUN apk add --no-cache postgresql17-client \
    && corepack enable \
    && corepack prepare pnpm@latest --activate

COPY package.json pnpm-lock.yaml* ./

RUN pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm rebuild bcrypt esbuild

COPY . .

RUN sed -i 's/\r$//' entrypoint.sh && chmod +x entrypoint.sh

# Directorio para backups (montado como volume en compose para persistencia)
RUN mkdir -p /app/backups

EXPOSE 3000

CMD ["sh", "entrypoint.sh"]
