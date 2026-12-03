import * as controller from "./ride-passengers.controller.js";
import * as schema from "./ride-passengers.schema.js";

export default async function ridePassengersRoutes(fastify) {
  // PATCH /api/v1/ride-passengers/:passengerId/pickup
  fastify.patch("/:passengerId/pickup", {
    preHandler: [fastify.authenticate],
    schema: schema.pickupPassengerSchema,
    handler: controller.pickupHandler,
  });

  // PATCH /api/v1/ride-passengers/:passengerId/dropoff
  fastify.patch("/:passengerId/dropoff", {
    preHandler: [fastify.authenticate],
    schema: schema.dropoffPassengerSchema,
    handler: controller.dropoffHandler,
  });

  // Final URL: PATCH /api/v1/ride-passengers/:passengerId/cancel
  fastify.patch("/:passengerId/cancel", {
    preHandler: [fastify.authenticate],
    schema: schema.cancelPassengerSchema,
    handler: controller.cancelHandler,
  });
}
