import { ApiError } from "../../utils/apiError.js";
import * as repo from "./ride-passengers.repository.js";
import { revokePassengerFromRide } from "../../realtime/socket.rooms.js";

// Get all passengers for a specific ride (ride owner only)
export const listPassengers = async (fastify, rideId, driverId) => {
  const ride = await repo.findRideOwner(fastify, rideId);

  if (!ride) {
    throw ApiError.notFound("Ride not found");
  }

  if (ride.driver_id !== driverId) {
    throw ApiError.forbidden(
      "You are not authorized to view this ride's passengers",
    );
  }

  return await repo.listPassengers(fastify, rideId);
};

// Driver marks a passenger as picked up
export const pickupPassenger = async (fastify, passengerId, driverId) => {
  const success = await repo.pickupPassenger(fastify, passengerId, driverId);

  if (!success) {
    throw ApiError.badRequest(
      "Passenger not found, not eligible for pickup, or already picked up",
    );
  }

  return true;
};

// Driver marks a passenger as dropped off
export const dropoffPassenger = async (fastify, passengerId, driverId) => {
  const result = await repo.dropoffPassenger(fastify, passengerId, driverId);

  if (!result) {
    throw ApiError.notFound("Passenger not found or already dropped off");
  }

  // Stop this passenger from seeing the driver's live location
  revokePassengerFromRide(result.rideId, result.userId, "dropped_off");

  return true;
};

// Passenger cancels their confirmed booking
export const cancelPassenger = async (fastify, passengerId, userId) => {
  const result = await repo.cancelPassenger(fastify, passengerId, userId);

  if (!result) {
    throw ApiError.badRequest("Booking not found or already cancelled");
  }

  // Immediately stop this passenger from receiving live locations.
  revokePassengerFromRide(result.rideId, userId);

  return true;
};
