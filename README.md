# JMC Backend

**JMC (Join My Corridor)** is a backend application that provides APIs and real-time functionality for a ride-sharing platform. It helps drivers publish rides and allows passengers to discover rides, send booking requests, and coordinate travel based on route proximity and journey timing.

## 1. Project Overview

| Detail               | Description                           |
| -------------------- | ------------------------------------- |
| Project Name         | JMC – Join My Corridor                |
| Repository           | `https://github.com/nyxsesai/JMC.git` |
| Repository Owner     | `nyxsesai`                            |
| Backend Language     | JavaScript (ES Modules)               |
| Runtime              | Node.js                               |
| Backend Framework    | Fastify                               |
| Database             | PostgreSQL                            |
| Geospatial Extension | PostGIS                               |
| Application Port     | 3500                                  |

## 2. Key Features

- **Authentication:** Phone-based authentication and token-based authorization.
- **User Management:** User profiles and passenger/driver roles.
- **Contact Management:** Contact synchronization and trusted-contact management.
- **Vehicle Management:** Driver vehicle registration and management.
- **Ride Management:** Publish, search, update, cancel, start, and complete rides.
- **Ride Requests:** Passenger ride requests and booking management.
- **Geospatial Search:** Route-based ride matching using PostgreSQL and PostGIS.
- **Real-Time Communication:** WebSocket-based communication.
- **Background Jobs:** Scheduled tasks and ride-status maintenance.

## 3. Technology Stack

| Category                  | Technology                              | Purpose                                     |
| ------------------------- | --------------------------------------- | ------------------------------------------- |
| Programming Language      | JavaScript (ES Modules)                 | Backend application development             |
| Runtime Environment       | Node.js                                 | Executes the backend application            |
| Backend Framework         | Fastify 5                               | API development and request handling        |
| Database                  | PostgreSQL                              | Stores application data                     |
| Geospatial Database       | PostGIS                                 | Stores and processes geographical data      |
| Database Driver           | `pg`                                    | Connects Node.js with PostgreSQL            |
| Authentication            | Firebase Admin SDK                      | Firebase authentication integration         |
| Authorization             | JSON Web Token (`jsonwebtoken`)         | Token generation and verification           |
| Phone Number Validation   | `libphonenumber-js`                     | Phone number parsing and validation         |
| API Security              | `@fastify/cors`                         | Cross-origin request handling               |
| Rate Limiting             | `@fastify/rate-limit`                   | Controls API request frequency              |
| Real-Time Communication   | `@fastify/websocket`, `ws`              | WebSocket communication                     |
| Plugin Management         | `fastify-plugin`                        | Fastify plugin registration                 |
| Environment Configuration | Node.js environment variables, `dotenv` | Application configuration                   |
| Logging                   | Pino, `pino-pretty`                     | Application logging and readable log output |
| Database Migration        | Custom Node.js migration script         | Database schema migration                   |

## 4. System Architecture

The JMC backend follows a modular architecture. The application is organized into separate modules for authentication, users, vehicles, rides, ride requests, contacts, and location-related functionality.

```text
                 JMC Backend Application
                           |
                    Fastify Server
                           |
                 Application Entry Point
                           |
          +----------------+----------------+
          |                |                |
      API Routes       Plugins         Security
          |                |                |
          +----------------+----------------+
                           |
                    Application Modules
                           |
     +----------+----------+----------+-----------+
     |          |          |          |           |
    Auth      Users     Vehicles    Rides      Contacts
     |          |          |          |           |
     +----------+----------+----------+-----------+
                           |
                    Supporting Services
                           |
             +-------------+-------------+
             |             |             |
          Database     Real-Time      Background
           Layer      Communication     Jobs
             |             |             |
             +-------------+-------------+
                           |
                  PostgreSQL + PostGIS
```

## 5. Project Structure

The backend source code is organized as follows:

```text
JMC/
│
├── src/
│   ├── config/
│   │
│   ├── database/
│   │   └── migrate.js
│   │
│   ├── jobs/
│   │
│   ├── modules/
│   │   ├── auth/
│   │   ├── contacts/
│   │   ├── location/
│   │   ├── places/
│   │   ├── ride-passengers/
│   │   ├── ride-requests/
│   │   ├── rides/
│   │   ├── users/
│   │   └── vehicles/
│   │
│   ├── plugins/
│   │
│   ├── realtime/
│   │
│   ├── routes/
│   │
│   ├── security/
│   │
│   ├── utils/
│   │
│   ├── app.js
│   └── server.js
│
├── .env
├── .gitignore
├── package.json
└── README.md
```

## 6. Main Modules

| Module          | Responsibility                                                            |
| --------------- | ------------------------------------------------------------------------- |
| Auth            | Handles authentication and token-related operations.                      |
| Users           | Manages user profiles and account-related information.                    |
| Contacts        | Handles contact synchronization and trusted contacts.                     |
| Location        | Supports location-related functionality.                                  |
| Places          | Handles place-related operations.                                         |
| Vehicles        | Manages driver vehicle information.                                       |
| Rides           | Handles ride publishing, searching, updating, and ride status operations. |
| Ride Requests   | Manages passenger requests to join rides.                                 |
| Ride Passengers | Manages passengers associated with rides.                                 |

## 7. Prerequisites

Install the following software before setting up the project:

- Node.js (version 22 recommended).
- npm (Node Package Manager).
- PostgreSQL.
- PostGIS extension enabled in PostgreSQL.
- Git.
- Firebase project credentials, if required by the configured authentication integration.

## 8. Installation and Setup

### Step 1: Clone the Repository

```bash
git clone https://github.com/nyxsesai/JMC.git
```

### Step 2: Navigate to the Project Directory

```bash
cd JMC
```

### Step 3: Install Dependencies

```bash
npm install
```

### Step 4: Configure Environment Variables

Create a `.env` file in the project root directory.

Add the database connection details, application configuration, authentication credentials, and other required environment variables.

Example configuration (confirm the exact variable names against `src/config` before using):

```env
PORT=3500

# Database configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=jmc
DB_USER=postgres
DB_PASSWORD=your_password

# Add other required application and Firebase configuration
# according to the project configuration.
```

**Important:** Do not commit `.env` files, database passwords, Firebase credentials, or JWT secrets to GitHub.

### Step 5: Configure PostgreSQL and PostGIS

1. Install PostgreSQL.
2. Create the JMC database.
3. Enable the PostGIS extension.
4. Configure the database connection details in `.env`.

Enable PostGIS by executing:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
```

Verify the extension:

```sql
SELECT PostGIS_Version();
```

### Step 6: Run Database Migrations

Execute the migration script:

```bash
npm run migrate
```

### Step 7: Start the Development Server

```bash
npm run dev
```

To start the application normally:

```bash
npm start
```

The backend application runs on port `3500`, subject to the configured application settings.

## 9. Available NPM Scripts

| Command           | Description                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `npm install`     | Installs project dependencies.                                                                  |
| `npm run dev`     | Starts the development server with automatic restart on file changes.                           |
| `npm start`       | Starts the application.                                                                         |
| `npm run migrate` | Executes database migrations.                                                                   |
| `npm test`        | Currently a placeholder script; automated test execution is not configured through this script. |

## 10. Database and Geospatial Functionality

JMC uses PostgreSQL as its primary database and PostGIS for geographical operations.

PostGIS supports:

- Storing geographical coordinates.
- Working with route geometries.
- Performing location-based searches.
- Calculating geographical distances.
- Finding rides based on route proximity.

The application uses geographical information to identify rides that match passenger travel requirements.

## 11. Ride Matching Logic

The ride-matching functionality considers geographical proximity and journey timing.

Key matching criteria include:

- **Route Corridor:** Identifies rides within an approximately 500-meter corridor.
- **Time Overlap:** Considers rides with an approximately 60-minute time overlap.
- **Route Matching:** Compares passenger travel requirements with available ride routes.

These criteria help identify potentially suitable rides for passengers.

## 12. Ride Management Workflow

The general ride workflow is:

1. A driver registers and manages vehicle information.
2. The driver publishes a ride with journey details.
3. The backend stores ride information and route geometry.
4. Passengers search for available rides.
5. The backend identifies rides based on route proximity and timing.
6. Passengers submit ride requests.
7. Drivers manage passenger requests.
8. The ride status changes as the journey progresses.
9. The ride is completed after the journey.

## 13. Real-Time Communication

The backend includes WebSocket functionality for real-time communication.

The project uses:

- `@fastify/websocket`
- `ws`

These packages support WebSocket connections and real-time event communication between the backend and connected clients.

## 14. Background Jobs and Scheduling

The application contains a jobs/schedulers area for background processing.

One of the ride-management rules is to automatically complete rides that remain in the driving state beyond the configured 12-hour threshold.

## 15. Authentication and Security

The backend includes authentication and security-related functionality using:

- Firebase Admin SDK for Firebase authentication integration.
- JSON Web Tokens for token-based authorization.
- Fastify CORS configuration for cross-origin access.
- Fastify rate limiting to control request frequency.
- Phone number validation using `libphonenumber-js`.
- Dedicated security-related application components.

Sensitive credentials and environment-specific configuration should be maintained outside source control.

## 16. Logging and Monitoring

The backend uses Pino logging through Fastify.

`pino-pretty` is available to format application logs in a readable format during development.

Logs help developers identify:

- Application startup issues.
- API request and response problems.
- Database connection errors.
- Runtime exceptions.
- Application-level failures.

## 17. Development Guidelines

- Follow the existing modular project structure.
- Keep route handling, business logic, and database operations organized.
- Use environment variables for sensitive configuration.
- Validate incoming API requests.
- Handle errors consistently.
- Follow existing naming conventions.
- Test changes before pushing them to the repository.
- Avoid committing credentials or generated files.

## 18. Git Workflow

Create a development branch before making changes:

```bash
git checkout -b feature/feature-name
```

Stage the changes:

```bash
git add .
```

Commit the changes:

```bash
git commit -m "Add feature description"
```

Push the branch:

```bash
git push origin feature/feature-name
```

Create a Pull Request for review and merge according to the team's repository workflow.

## 19. Troubleshooting

| Issue                        | Possible Solution                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| Application fails to start   | Verify Node.js installation and environment configuration.                           |
| Database connection failure  | Check PostgreSQL status and database credentials.                                    |
| PostGIS-related errors       | Verify that the PostGIS extension is installed and enabled.                          |
| Migration failure            | Check database permissions and migration configuration.                              |
| Authentication failure       | Verify Firebase configuration and authentication credentials.                        |
| WebSocket connection failure | Check the WebSocket route, server availability, and client connection configuration. |
| Port already in use          | Check whether another process is using the configured application port.              |

## 20. Repository Information

| Detail               | Value                               |
| -------------------- | ----------------------------------- |
| Project              | JMC – Join My Corridor              |
| Repository URL       | https://github.com/nyxsesai/JMC.git |
| Repository Owner     | nyxsesai                            |
| Primary Language     | JavaScript                          |
| Runtime              | Node.js                             |
| Framework            | Fastify                             |
| Database             | PostgreSQL                          |
| Geospatial Extension | PostGIS                             |
| Application Port     | 3500                                |
| Entry Point          | `src/server.js`                     |
| Migration Script     | `src/database/migrate.js`           |

## 21. Future Enhancements

Potential areas for future development may include:

- Expanding automated backend test coverage.
- Improving API documentation.
- Enhancing ride-matching performance.
- Improving application monitoring and error reporting.
- Adding further validation and security improvements.

---

**Note:** This README describes the JMC backend repository. Environment variable names, exact API endpoints, and deployment-specific instructions should be verified against the current source code and deployment configuration before release.
