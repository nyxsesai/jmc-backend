import * as ridesRepo from "../../modules/rides/rides.repository.js";
import { closeRoom } from "../../realtime/socket.rooms.js";
import { EVENTS } from "../../realtime/events.js";
import { forgetRide } from "../../modules/location/location.service.js";

const RUN_EVERY_MS = 60 * 60 * 1000;

export const startRideExpiryCron = (fastify) => {
  let isRunning = false;

  const expireOldRides = async () => {
    if (isRunning) return;

    isRunning = true;

    try {
      // 1. Expire published rides that were missed.
      const expired = await fastify.db.query(`
        UPDATE rides
        SET status = 'expired', updated_at = now()
        WHERE status = 'published'
          AND departure_at < now() - interval '2 hours'
      `);

      if (expired.rowCount > 0) {
        fastify.log.info(`Auto-expired ${expired.rowCount} missed rides.`);
      }

      // 2. Complete driving rides running for more than 12 hours.
      const completedRides = await ridesRepo.completeStaleDrivingRides(fastify);

      // 3. Notify connected clients and clear location caches.
      for (const ride of completedRides) {
        try {
          closeRoom(ride.id, {
            type: EVENTS.RIDE_ENDED,
            ride_id: ride.id,
            status: "completed",
          });

          forgetRide(ride.id);

          fastify.log.info(`Automatically completed stale ride ${ride.id}.`);
        } catch (err) {
          fastify.log.error(
            { err, rideId: ride.id },
            "Failed to clean up automatically completed ride.",
          );
        }
      }

      if (completedRides.length > 0) {
        fastify.log.info(
          `Auto-completed ${completedRides.length} stale driving rides.`,
        );
      }
    } catch (err) {
      fastify.log.error({ err }, "Failed to run ride expiry cron.");
    } finally {
      isRunning = false;
    }
  };

  // Run immediately on startup.
  expireOldRides();

  // Run every hour.
  const timer = setInterval(expireOldRides, RUN_EVERY_MS);
  timer.unref();

  // Stop the cron when Fastify closes.
  fastify.addHook("onClose", async () => {
    clearInterval(timer);
  });

  fastify.log.info("Ride Expiry Cron Job started.");
};
