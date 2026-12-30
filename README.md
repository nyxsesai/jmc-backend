# JMC Backend

Join My Corridor (JMC) is a backend application for a mobile ride-sharing platform. It is built using JavaScript, Node.js, and Fastify. The backend provides APIs for authentication, user and vehicle management, ride publishing, ride searching, booking requests, and real-time communication. PostgreSQL with PostGIS supports database and geospatial operations.

## Technology Stack

- **Language:** JavaScript (ES Modules)
- **Runtime:** Node.js
- **Framework:** Fastify 5
- **Database:** PostgreSQL
- **Geospatial Extension:** PostGIS
- **Database Driver:** pg
- **Authentication:** Firebase Admin SDK and JSON Web Token (JWT)
- **Real-Time Communication:** WebSocket
- **Logging:** Pino and pino-pretty

## Prerequisites

- Git, Node.js (version 22 recommended), and npm
- PostgreSQL with PostGIS extension enabled
- Firebase project credentials
- JMC database configuration from the project team

## Set up the project

Clone the repository and navigate to the project directory.

```bash
git clone https://github.com/nyxseses/JMC.git
cd JMC
```

Install dependencies:

```bash
npm install
```

Create a `.env` file in the project root and configure the required database connection, application settings, Firebase credentials, and JWT configuration according to the project setup.

## Database Setup

Create the JMC database in PostgreSQL and enable PostGIS:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
```

Run database migrations:

```bash
npm run migrate
```

## Run the Backend

Start the development server:

```bash
npm run dev
```

Start the application normally:

```bash
npm start
```

The backend runs on port `3500`, subject to the configured environment settings.

## Project Structure

```text
src/
├── config/
├── database/
├── jobs/
│   └── schedulers/
│       └── ride-expiry.cron.js
├── modules/
│   ├── auth/
│   ├── contacts/
│   ├── location/
│   ├── places/
│   ├── ride-passengers/
│   ├── ride-requests/
│   ├── rides/
│   ├── users/
│   └── vehicles/
├── plugins/
├── realtime/
├── routes/
├── security/
├── utils/
├── app.js
└── server.js
```

## Key Features

- Phone-based authentication and JWT authorization.
- User, contact, and vehicle management.
- Ride publishing, searching, and booking requests.
- Location-based ride matching using PostgreSQL and PostGIS.
- WebSocket-based real-time communication.
- Scheduled ride expiry and status management.

## Recent Development Files

- `src/jobs/schedulers/ride-expiry.cron.js`
- `src/modules/location/location.repository.js`
- `src/modules/location/location.service.js`
- `src/modules/rides/rides.repository.js`

## Reference

- [Fastify Documentation](https://fastify.dev/)
- [Node.js Documentation](https://nodejs.org/docs/)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [PostGIS Documentation](https://postgis.net/documentation/)
