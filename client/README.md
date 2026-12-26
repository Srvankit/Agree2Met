# Agree2Met Client

The frontend application for **Agree2Met** — a digital agreement management SaaS platform.

## Technology Stack

- **Framework**: React 19 + TypeScript
- **Routing & SSR/SSG**: TanStack Start + TanStack Router (file-based routing in `src/routes/`)
- **State & Data Fetching**: TanStack React Query + Context API
- **Styling**: Tailwind CSS v4 + Plain CSS Modules (`src/pages/pages.module.css`, `src/styles.css`)
- **UI Components**: shadcn/ui + Radix UI primitives + Lucide React
- **Icons**: Lucide React
- **Fonts**: Self-hosted `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`, `@fontsource/source-serif-4`
- **Build & Dev Tool**: Vite 8

## Getting Started

### Prerequisites

- Node.js >= 20.x
- npm >= 10.x

### Running the Frontend

```bash
# From workspace root:
npm run dev:client

# Or from client/ directory:
npm run dev
```

The application starts on `http://localhost:5173`.

### Environment Configuration

Copy `client/.env.example` to `client/.env`:

- `VITE_APP_MODE`: `demo` | `real`. Defaults to `demo` in local development so every service (including auth) runs against the in-browser mock store. Set `VITE_APP_MODE=real` to connect every service to the backend Express API. Production builds (`npm run build`) enforce `real` and fail if `VITE_APP_MODE=demo` is set.
- `VITE_API_BASE_URL`: Points to the backend API base URL (default: `http://localhost:5000/api/v1`).
- `VITE_REAL_SERVICES` *(optional advanced override)*: Comma-separated service list for mixed development mode; logs a console warning when active.

#### Demo mode (`client/.env` optional):
```ini
VITE_APP_MODE=demo
VITE_API_BASE_URL=http://localhost:5000/api/v1
```
Start client only: `npm run dev:client`

#### Real mode (`client/.env`):
```ini
VITE_APP_MODE=real
VITE_API_BASE_URL=http://localhost:5000/api/v1
```
Start full stack: `docker compose up -d`, `npm run dev:server`, `npm run dev:worker`, `npm run dev:client`

### Demo Login Credentials

- **Email**: `alex@agree2met.com`
- **Password**: `Demo@1234`
- **Role**: `Owner` (switchable in demo workspace to `Admin`, `Member`, `Viewer`)

### Scripts

- `npm run dev`: Start Vite development server on port 5173
- `npm run build`: Build production assets
- `npm run preview`: Preview production build on port 5173
- `npm run lint`: Run ESLint static analysis
- `npm run test`: Run Vitest unit and route smoke tests
