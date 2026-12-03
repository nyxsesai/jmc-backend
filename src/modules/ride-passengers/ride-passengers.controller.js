import * as service from "./ride-passengers.service.js";
import { success } from "../../utils/response.js";

export const listHandler = async (request, reply) => {
  const result = await service.listPassengers(
    request.server,
    request.params.rideId,
    request.user.userId,
  );

  return reply.send(success(result));
};

export const pickupHandler = async (request, reply) => {
  await service.pickupPassenger(
    request.server,
    request.params.passengerId,
    request.user.userId,
  );

  return reply.send(success(null, "Passenger marked as picked up"));
};

export const dropoffHandler = async (request, reply) => {
  await service.dropoffPassenger(
    request.server,
    request.params.passengerId,
    request.user.userId,
  );

  return reply.send(success(null, "Passenger marked as dropped off"));
};

export const cancelHandler = async (request, reply) => {
  await service.cancelPassenger(
    request.server,
    request.params.passengerId,
    request.user.userId,
  );

  return reply.send(success(null, "Booking cancelled and seat refunded"));
};
