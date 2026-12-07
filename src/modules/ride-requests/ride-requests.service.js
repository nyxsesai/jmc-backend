import * as repo from "./ride-requests.repository.js";
import { ApiError } from "../../utils/apiError.js";
import { CURRENCY } from "../../config/constants.js";

// 1. Create booking request
export const createRequest = async (fastify, rideId, passengerId, data) => {
  const seatsRequested = data.seats_requested ?? 1;

  if (
    !Number.isInteger(seatsRequested) ||
    seatsRequested < 1 ||
    seatsRequested > 6
  ) {
    throw ApiError.badRequest("Seats requested must be between 1 and 6");
  }

  const ride = await repo.findRideForRequest(fastify, rideId);

  if (!ride) {
    throw ApiError.notFound("Ride not found");
  }

  if (ride.driver_id === passengerId) {
    throw ApiError.badRequest("You cannot book your own ride");
  }

  if (ride.has_departed) {
    throw ApiError.badRequest("Ride has already departed");
  }

  if (ride.seats_available < seatsRequested) {
    throw ApiError.badRequest("Not enough seats available");
  }

  const pricePerSeat = Number(ride.price_per_seat);

  const estimatedTotalFare = Number((pricePerSeat * seatsRequested).toFixed(2));

  try {
    const request = await repo.insertRequest(
      fastify,
      rideId,
      passengerId,
      data,
      seatsRequested,
    );

    if (!request) {
      throw ApiError.badRequest("Ride has already departed");
    }

    return {
      ...request,
      price_per_seat: pricePerSeat,
      estimated_total_fare: estimatedTotalFare,
      currency: CURRENCY,
    };
  } catch (err) {
    if (err.code === "23505") {
      throw ApiError.conflict(
        "You already have a pending request for this ride",
        "DUPLICATE_BOOKING_REQUEST",
      );
    }

    throw err;
  }
};

// 2. Accept booking request
export const acceptRequest = async (fastify, requestId, driverId) => {
  const result = await repo.acceptRequest(fastify, requestId, driverId);

  switch (result.status) {
    case "accepted":
      return true;

    case "not_found_or_handled":
      throw ApiError.badRequest("Request not found or already handled");

    case "departed":
      throw ApiError.badRequest("Ride has already departed");

    case "no_seats":
      throw ApiError.badRequest("Not enough seats available");

    default:
      throw ApiError.internal("Unable to accept booking request");
  }
};

// 3. Reject booking request
export const rejectRequest = async (fastify, requestId, driverId) => {
  const result = await repo.rejectRequest(fastify, requestId, driverId);

  if (result) {
    return result;
  }

  const request = await repo.findRequestForResponse(fastify, requestId);

  if (!request) {
    throw ApiError.notFound("Booking request not found");
  }

  if (request.driver_id !== driverId) {
    throw ApiError.forbidden("You are not authorized to reject this request");
  }

  if (request.status !== "pending") {
    throw ApiError.conflict("Request has already been handled");
  }

  throw ApiError.conflict("Unable to reject booking request");
};

// 4. List pending requests for a specific ride
export const listPendingRequests = async (fastify, rideId, driverId) => {
  const ride = await repo.findRideOwner(fastify, rideId);
  if (!ride) throw ApiError.notFound("Ride not found");
  if (ride.driver_id !== driverId) {
    throw ApiError.forbidden("You are not authorized to view these requests");
  }
  const { rows } = await fastify.db.query(
    `SELECT 
       r.id, 
       r.seats_requested, 
       r.call_back_requested, 
       r.created_at,
       u.full_name AS passenger_name,
       
       ST_Y(r.pickup_geog::geometry) AS pickup_lat,
       ST_X(r.pickup_geog::geometry) AS pickup_lng,
       
       op.label AS pickup_place_name,
       dp.label AS dropoff_place_name,
       
       ST_Y(r.dropoff_geog::geometry) AS dropoff_lat,
       ST_X(r.dropoff_geog::geometry) AS dropoff_lng

     FROM ride_requests r
     JOIN users u ON u.id = r.passenger_id
     LEFT JOIN places op ON op.id = r.pickup_place_id      
     LEFT JOIN places dp ON dp.id = r.dropoff_place_id     
     WHERE r.ride_id = $1 AND r.status = 'pending'`,
    [rideId],
  );
  return rows;
};

// 5. List driver inbox
export const listDriverInbox = async (fastify, driverId, query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);

  const limit = Math.min(
    10,
    Math.max(1, Number.parseInt(query.limit, 10) || 5),
  );

  const offset = (page - 1) * limit;

  const [total, requests] = await Promise.all([
    repo.countDriverInboxRequests(fastify, driverId),
    repo.listDriverInbox(fastify, driverId, limit, offset),
  ]);

  return {
    requests,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

// 6. Cancel pending booking request
export const cancelPendingRequest = async (fastify, requestId, passengerId) => {
  const cancelled = await repo.cancelPendingRequest(
    fastify,
    requestId,
    passengerId,
  );

  if (!cancelled) {
    throw ApiError.badRequest("Booking request not found or already handled");
  }

  return true;
};

// 7. List passenger booking requests
export const listMyRequests = async (fastify, passengerId, query = {}) => {
  try {
    const page = Math.max(1, Number.parseInt(query.page, 10) || 1);

    const limit = Math.min(
      10,
      Math.max(1, Number.parseInt(query.limit, 10) || 5),
    );

    const offset = (page - 1) * limit;

    const [total, requests] = await Promise.all([
      repo.countMyRequests(fastify, passengerId),
      repo.listMyRequests(fastify, passengerId, limit, offset),
    ]);

    return {
      requests,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  } catch (error) {
    fastify.log.error(error, "My Bookings API failed");
    throw error;
  }
};

export const listAcceptedBookings = async (fastify, driverId, query = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(
    10,
    Math.max(1, Number.parseInt(query.limit, 10) || 5),
  );

  const category = query.category || "upcoming";
  const offset = (page - 1) * limit;

  const [total, bookings] = await Promise.all([
    repo.countAcceptedBookings(fastify, driverId, category),
    repo.listAcceptedBookings(fastify, driverId, category, limit, offset),
  ]);

  return {
    bookings,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
