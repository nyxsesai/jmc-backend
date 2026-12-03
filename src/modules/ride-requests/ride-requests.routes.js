import * as controller from "./ride-requests.controller.js";
import * as schema from "./ride-requests.schema.js";

export default async function rideRequestRoutes(fastify) {
  fastify.get("/inbox", {
    preHandler: [fastify.authenticate],
    schema: {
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
    handler: controller.listInboxHandler,
  });

  fastify.get("/mine", {
    preHandler: [fastify.authenticate],
    schema: {
      querystring: {
        type: "object",
        properties: {
          page: { type: "integer", minimum: 1, default: 1 },
          limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
        },
      },
    },
    handler: controller.listMyRequestsHandler,
  });

  fastify.post("/:rideId", {
    preHandler: [fastify.authenticate],
    schema: schema.createRequestSchema,
    handler: controller.createHandler,
  });

  fastify.patch("/:requestId/accept", {
    preHandler: [fastify.authenticate],
    schema: schema.respondRequestSchema,
    handler: controller.acceptHandler,
  });

  fastify.patch("/:requestId/reject", {
    preHandler: [fastify.authenticate],
    schema: {
      params: {
        type: "object",
        required: ["requestId"],
        properties: {
          requestId: {
            type: "string",
            format: "uuid",
          },
        },
      },
    },
    handler: controller.rejectHandler,
  });

  fastify.get("/accepted", {
    preHandler: [fastify.authenticate],
    schema: {
      querystring: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: ["upcoming", "active", "past", "cancelled"],
            default: "upcoming",
          },
          page: { type: "integer", minimum: 1, default: 1 },
          limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
        },
      },
    },
    handler: controller.listAcceptedHandler,
  });
}
