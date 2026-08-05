# --- Build the React static bundle ---
FROM node:20-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# REACT_APP_API_URL is relative: the web (Caddy) container serves both the
# frontend and reverse-proxies /api to the backend on the same origin, so
# there's no cross-origin call and no need to know the VM's address at
# build time. REACT_APP_SUPABASE_URL/KEY come from docker-compose build args
# (Supabase is called directly from the browser for storage access).
ARG REACT_APP_API_URL=/api
ARG REACT_APP_SUPABASE_URL
ARG REACT_APP_SUPABASE_ANON_KEY
ENV REACT_APP_API_URL=$REACT_APP_API_URL
ENV REACT_APP_SUPABASE_URL=$REACT_APP_SUPABASE_URL
ENV REACT_APP_SUPABASE_ANON_KEY=$REACT_APP_SUPABASE_ANON_KEY

# Source maps roughly double CRA's build memory footprint and aren't needed
# for a production deploy -- without this, the build OOMs well past 2GB of
# heap (tested locally), which won't fit on the target VM at all.
ENV GENERATE_SOURCEMAP=false
RUN npm run build

# --- Serve it (and reverse-proxy the API) with Caddy ---
FROM caddy:2-alpine
COPY --from=build /app/build /srv
COPY Caddyfile /etc/caddy/Caddyfile
