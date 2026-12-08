import "dotenv/config";

const required = [
  "DATABASE_URL",
  "JWT_SECRET",
  "PHONE_ENCRYPTION_KEY",
  "PHONE_HMAC_SECRET",
];

for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required env var: ${key}`);
    process.exit(1);
  }
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",

  PORT: parseInt(process.env.PORT || "3100", 10),
  HOST: process.env.HOST || "0.0.0.0",

  DATABASE_URL: process.env.DATABASE_URL,

  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",

  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),

  PHONE_ENCRYPTION_KEY: process.env.PHONE_ENCRYPTION_KEY,
  PHONE_HMAC_SECRET: process.env.PHONE_HMAC_SECRET,

  START_RIDE_EARLY_MINS: parseInt(
    process.env.START_RIDE_EARLY_MINS || "15",
    10,
  ),
  RIDE_RATE_PER_MILE: Number(process.env.RIDE_RATE_PER_MILE ?? 0.12),

  RIDE_SEARCH_RADIUS_MIN_METERS: parseInt(
    process.env.RIDE_SEARCH_RADIUS_MIN_METERS || "100",
    10,
  ),

  RIDE_SEARCH_RADIUS_MAX_METERS: parseInt(
    process.env.RIDE_SEARCH_RADIUS_MAX_METERS || "16093",
    10,
  ),

  RIDE_SEARCH_RADIUS_DEFAULT_METERS: parseInt(
    process.env.RIDE_SEARCH_RADIUS_DEFAULT_METERS || "5000",
    10,
  ),
};
