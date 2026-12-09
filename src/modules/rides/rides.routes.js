import * as controller from "./rides.controller.js";
import * as schema from "./rides.schema.js";

import * as passengerController from "../ride-passengers/ride-passengers.controller.js";
import * as passengerSchema from "../ride-passengers/ride-passengers.schema.js";

import * as requestController from "../ride-requests/ride-requests.controller.js";

export default async function ridesRoutes(fastify) {
  fastify.post("/", {
    config: {
      rateLimit: {
        max: 30,
        timeWindow: "1 hour",
        keyGenerator: (req) => req.user?.userId || req.ip,
      },
    },
    preHandler: [fastify.authenticate],
    schema: schema.createRideSchema,
    handler: controller.createHandler,
  });

  fastify.get("/mine", {
    preHandler: [fastify.authenticate],
    schema: schema.listMineSchema,
    handler: controller.mineHandler,
  });

  fastify.get("/search", {
    preHandler: [fastify.authenticate],
    schema: schema.searchRidesSchema,
    handler: controller.searchHandler,
  });

  fastify.patch("/:id", {
    preHandler: [fastify.authenticate],
    schema: schema.updateRideSchema,
    handler: controller.updateHandler,
  });

  fastify.post("/:id/cancel", {
    preHandler: [fastify.authenticate],
    schema: schema.cancelRideSchema,
    handler: controller.cancelHandler,
  });

  fastify.post("/:id/start", {
    preHandler: [fastify.authenticate],
    schema: schema.cancelRideSchema,
    handler: controller.startHandler,
  });

  fastify.post("/:id/complete", {
    preHandler: [fastify.authenticate],
    schema: schema.cancelRideSchema,
    handler: controller.completeHandler,
  });

  fastify.get("/:rideId/passengers", {
    preHandler: [fastify.authenticate],
    schema: passengerSchema.listPassengersSchema,
    handler: passengerController.listHandler,
  });

  fastify.get("/:rideId/requests", {
    preHandler: [fastify.authenticate],
    schema: {
      params: {
        type: "object",
        required: ["rideId"],
        properties: {
          rideId: {
            type: "string",
            format: "uuid",
          },
        },
      },
      querystring: {
        type: "object",
        properties: {
          page: {
            type: "integer",
            minimum: 1,
            default: 1,
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            default: 5,
          },
        },
      },
    },
    handler: requestController.listPendingHandler,
  });

  fastify.get("/:rideId/itinerary", {
    preHandler: [fastify.authenticate],
    schema: schema.getItinerarySchema,
    handler: controller.itineraryHandler,
  });

  fastify.patch("/:id/stops/:stopId/visit", {
    preHandler: [fastify.authenticate],
    schema: schema.visitStopSchema,
    handler: controller.visitStopHandler,
  });

  fastify.get("/:id", {
    preHandler: [fastify.authenticate],
    schema: schema.cancelRideSchema,
    handler: controller.detailsHandler,
  });
}
