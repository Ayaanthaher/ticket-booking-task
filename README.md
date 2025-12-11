# Ticket Booking System

Minimal full-stack example (backend + frontend) for a ticket booking system with concurrency-safe bookings.

## Quick start (local)

1. Start postgres & redis or use docker-compose:
   ```bash
   docker-compose up -d --build
   ```

2. Run migrations:
   ```bash
   docker exec -it <db_container> psql -U postgres -d ticket_booking -f /path/to/backend/migrations/init.sql
   ```

3. Install and run backend:
   ```bash
   cd backend
   npm install
   npm run dev
   ```

4. Install and run frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
