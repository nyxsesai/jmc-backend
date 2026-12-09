import { encrypt, decrypt } from "../../security/encryption.js";
import { ApiError } from "../../utils/apiError.js";
import * as authRepo from "../auth/auth.repository.js";
import * as repo from "./rides.repository.js";
import { env } from "../../config/env.js";
import { closeRoom } from "../../realtime/socket.rooms.js";
import { EVENTS } from "../../realtime/events.js";
import { forgetRide } from "../location/location.service.js";
import { CURRENCY } from "../../config/constants.js";
import { randomUUID } from "node:crypto";

const CORRIDOR_METERS = 500; // how far from the route a passenger can be picked up
const OVERLAP_MINUTES = 60; // a driver can't publish two rides within this window
const PAST_GRACE_MS = 5 * 60 * 1000;
const RATE_PER_MILE = Number(env.RIDE_RATE_PER_MILE); // Provisional rate; confirm with senior
const KM_TO_MILES = 0.621371;

const normalizeStops = (stops = []) =>
  stops.map((stop) => ({
    ...stop,
    id: randomUUID(),
    visited_at: null,
  }));

const parseFuture = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime()))
    throw ApiError.badRequest("departure_at is not a valid date");
  if (d.getTime() < Date.now() - PAST_GRACE_MS)
    throw ApiError.badRequest("departure_at must be in the future");
  return d.toISOString();
};

const withNotes = (ride) => {
  // 1. Decrypt Notes
  const { notes_ciphertext, ...rest } = ride;
  let notes = null;
  if (notes_ciphertext) {
    try {
      notes = decrypt(notes_ciphertext);
    } catch {
      notes = null;
    }
  }

  let vehicle_plate = null;
  if (ride.vehicle_plate_encrypted) {
    try {
      vehicle_plate = decrypt(ride.vehicle_plate_encrypted);
    } catch {
      vehicle_plate = null;
    }
  }

  // Remove the raw encrypted buffer from the response
  const { vehicle_plate_encrypted, ...finalRest } = rest;

  return { ...finalRest, notes, vehicle_plate, currency: CURRENCY };
};

export const createRide = async (fastify, userId, body) => {
  const user = await authRepo.findUserById(fastify, userId);
  if (!user) throw ApiError.notFound("User not found");
  if (user.active_role !== "driver") {
    throw ApiError.badRequest("Switch to the driver role to publish a ride");
  }

  const { origin, destination } = body;
  if (origin.lat === destination.lat && origin.lng === destination.lng) {
    throw ApiError.badRequest("Origin and destination must be different");
  }

  const departureAt = parseFuture(body.departure_at);

  const vehicle = await repo.findDriverVehicle(
    fastify,
    userId,
    body.vehicle_id,
  );
  if (!vehicle)
    throw ApiError.badRequest("Add an active vehicle before publishing a ride");

  // Saved places must be the driver's own
  const placeIds = [
    ...new Set(
      [body.origin_place_id, body.destination_place_id].filter(Boolean),
    ),
  ];
  if (
    placeIds.length &&
    (await repo.countOwnPlaces(fastify, userId, placeIds)) !== placeIds.length
  ) {
    throw ApiError.badRequest("Place not found");
  }

  // Seats default to the vehicle's seats and can't exceed them
  const companionCount = body.companion_count ?? 0;

  const maxBookableSeats = vehicle.total_seats - companionCount;

  if (maxBookableSeats < 1) {
    throw ApiError.badRequest("At least one passenger seat must be available");
  }

  const totalSeats = body.total_seats ?? maxBookableSeats;

  if (totalSeats < 1 || totalSeats > maxBookableSeats) {
    throw ApiError.badRequest(
      `Maximum bookable seats for this vehicle is ${maxBookableSeats}`,
    );
  }

  if (await repo.hasOverlap(fastify, userId, departureAt, OVERLAP_MINUTES)) {
    throw ApiError.badRequest("You already have a ride around this time");
  }

  // Use the maps route if the app sent one, otherwise a straight line
  const route =
    body.route && body.route.length >= 2
      ? body.route
      : [
          [origin.lng, origin.lat],
          [destination.lng, destination.lat],
        ];

  const distanceKm = body.distance_km ?? 0;

  const distanceMiles = distanceKm * KM_TO_MILES;
  const totalFare = distanceMiles * RATE_PER_MILE;

  const pricePerSeat =
    totalSeats > 0 ? Math.round((totalFare / totalSeats) * 100) / 100 : 0;

  const durationMins =
    body.duration_mins ??
    (distanceKm > 0 ? Math.round(distanceKm * 1.5) : null);

  const ride = await repo.insertRide(fastify, {
    driverId: userId,
    vehicleId: vehicle.id,
    originPlaceId: body.origin_place_id || null,
    destinationPlaceId: body.destination_place_id || null,
    origin,
    destination,
    route,
    corridorMeters: CORRIDOR_METERS,
    departureAt,
    totalSeats,
    companionCount,
    preferences: body.preferences ?? {},
    notesCiphertext: body.notes ? encrypt(body.notes) : null,
    distanceKm: body.distance_km ?? null,
    durationMins: durationMins,
    stops: normalizeStops(body.stops ?? []),
    pricePerSeat,
  });
  return ride;
};

export const listMine = async (fastify, userId, scope = "upcoming") => {
  const rides = await repo.listMine(fastify, userId, scope);
  return { rides: rides.map(withNotes) };
};

export const updateRide = async (fastify, userId, rideId, body) => {
  const existing = await repo.findOwnRide(fastify, rideId, userId);
  if (!existing) throw ApiError.notFound("Ride not found");

  const vehicleSeats = await repo.getVehicleSeats(fastify, existing.vehicle_id);

  if (vehicleSeats === null) {
    throw ApiError.badRequest("Vehicle not found");
  }

  const companionCount = body.companion_count ?? existing.companion_count ?? 0;

  const maxBookableSeats = vehicleSeats - companionCount;

  if (maxBookableSeats < 1) {
    throw ApiError.badRequest("At least one passenger seat must be available");
  }

  const totalSeats = body.total_seats ?? existing.total_seats;

  if (totalSeats < 1 || totalSeats > maxBookableSeats) {
    throw ApiError.badRequest(
      `Maximum bookable seats for this vehicle is ${maxBookableSeats}`,
    );
  }

  let departureAt = null;
  if (body.departure_at) {
    departureAt = parseFuture(body.departure_at);
    if (
      await repo.hasOverlap(
        fastify,
        userId,
        departureAt,
        OVERLAP_MINUTES,
        rideId,
      )
    ) {
      throw ApiError.badRequest("You already have a ride around this time");
    }
  }

  // Recalculate fare using updated values or existing ride values
  const updatedDistanceKm = body.distance_km ?? existing.distance_km;
  const updatedTotalSeats = body.total_seats ?? existing.total_seats;

  const distanceMiles = updatedDistanceKm * KM_TO_MILES;
  const totalFare = distanceMiles * RATE_PER_MILE;

  const updatedPricePerSeat =
    updatedTotalSeats > 0
      ? Math.round((totalFare / updatedTotalSeats) * 100) / 100
      : 0;

  const updatedDurationMins =
    body.duration_mins ??
    (body.distance_km && updatedDistanceKm > 0
      ? Math.round(updatedDistanceKm * 1.5)
      : existing.duration_mins);

  const updated = await repo.updateRide(fastify, rideId, userId, {
    departureAt,
    totalSeats: body.total_seats ?? null,
    companionCount: body.companion_count ?? null,
    preferences: body.preferences ?? null,
    notesCiphertext: body.notes ? encrypt(body.notes) : null,
    route: body.route ?? null,
    distanceKm: body.distance_km ?? null,
    durationMins: updatedDurationMins,
    pricePerSeat: updatedPricePerSeat,
    stops: body.stops !== undefined ? normalizeStops(body.stops) : null,
  });
  if (!updated) {
    throw ApiError.badRequest(
      "This ride can't be edited (already booked, started, or cancelled)",
    );
  }
  return updated;
};

export const cancelRide = async (fastify, userId, rideId) => {
  const existing = await repo.findOwnRide(fastify, rideId, userId);
  if (!existing) throw ApiError.notFound("Ride not found");

  const cancelled = await repo.cancelRide(fastify, rideId, userId);
  if (!cancelled) {
    throw ApiError.badRequest(
      "Only a draft or published ride can be cancelled",
    );
  }
  closeRoom(rideId, {
    type: EVENTS.RIDE_ENDED,
    ride_id: rideId,
    status: "cancelled",
  });
  forgetRide(rideId);
  return cancelled;
};

export const startRide = async (fastify, userId, rideId) => {
  const existing = await repo.findOwnRide(fastify, rideId, userId);
  if (!existing) throw ApiError.notFound("Ride not found");

  const now = new Date();
  const departureTime = new Date(existing.departure_at);

  // Calculate the difference in minutes
  const diffInMinutes = (departureTime.getTime() - now.getTime()) / (1000 * 60);

  // Rule: Cannot start more than 15 minutes before the scheduled departure
  if (diffInMinutes > env.START_RIDE_EARLY_MINS) {
    throw ApiError.badRequest(
      `You cannot start this ride yet. It is scheduled for ${departureTime.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}.`,
    );
  }

  const started = await repo.startRide(fastify, rideId, userId);
  if (!started) {
    throw ApiError.badRequest("Only a published ride can be started");
  }
  return started;
};

export const completeRide = async (fastify, userId, rideId) => {
  const existing = await repo.findOwnRide(fastify, rideId, userId);
  if (!existing) throw ApiError.notFound("Ride not found");

  const completed = await repo.completeRide(fastify, rideId, userId);
  if (!completed) {
    throw ApiError.badRequest("Only a driving ride can be completed");
  }
  closeRoom(rideId, {
    type: EVENTS.RIDE_ENDED,
    ride_id: rideId,
    status: "completed",
  });
  forgetRide(rideId);
  return completed;
};

export const searchRides = async (fastify, userId, query) => {
  const pickup = { lat: query.pickup_lat, lng: query.pickup_lng };
  const dropoff = { lat: query.dropoff_lat, lng: query.dropoff_lng };
  const radius = query.radius_meters ?? env.RIDE_SEARCH_RADIUS_DEFAULT_METERS;

  const rides = await repo.findAvailableRides(
    fastify,
    userId,
    pickup,
    dropoff,
    radius,
  );
  return { rides: rides.map(withNotes) };
};

export const getRideDetails = async (fastify, userId, rideId) => {
  // Driver opening their own ride
  const own = await repo.findOwnRide(fastify, rideId, userId);
  if (own) return withNotes(own);

  // Passenger: only rides they are allowed to see
  const ride = await repo.findRideForPassenger(fastify, userId, rideId);
  if (!ride) throw ApiError.notFound("Ride not found");
  return withNotes(ride);
};

export const getRideItinerary = async (fastify, userId, rideId) => {
  // Verify that the logged-in user is either the driver
  // or a passenger with an active accepted booking.
  const ride = await repo.findRideForItinerary(fastify, rideId, userId);

  if (!ride) {
    throw ApiError.notFound("Ride not found");
  }

  // Retrieve scheduled stops and accepted passengers' pickup/drop-off points.
  const isDriver = ride.driver_id === userId;

  const points = await repo.getItineraryPoints(
    fastify,
    rideId,
    isDriver ? null : userId,
  );

  // Add origin and destination to the itinerary.
  const itinerary = [
    {
      type: "origin",
      name: ride.origin_name || "Origin",
      lat: Number(ride.origin_lat),
      lng: Number(ride.origin_lng),
      route_position: 0,
      passenger_id: null,
      passenger_name: null,
      passenger_status: null,
      picked_up_at: null,
      dropped_off_at: null,
    },
    ...points.map((point) => ({
      ...point,
      lat: Number(point.lat),
      lng: Number(point.lng),
      route_position: Number(point.route_position),
    })),
    {
      type: "destination",
      name: ride.destination_name || "Destination",
      lat: Number(ride.destination_lat),
      lng: Number(ride.destination_lng),
      route_position: 1,
      passenger_id: null,
      passenger_name: null,
      passenger_status: null,
      picked_up_at: null,
      dropped_off_at: null,
    },
  ];

  // Sort points by their position along the published route.
  itinerary.sort((a, b) => {
    const positionDifference = a.route_position - b.route_position;

    if (Math.abs(positionDifference) > 0.000000001) {
      return positionDifference;
    }

    // For the same passenger, pickup must come before drop-off.
    if (a.passenger_id && a.passenger_id === b.passenger_id) {
      if (a.type === "passenger_pickup") return -1;
      if (b.type === "passenger_pickup") return 1;
    }

    // Keep origin first and destination last at equal positions.
    const priority = {
      origin: 0,
      passenger_pickup: 1,
      scheduled_stop: 2,
      passenger_dropoff: 3,
      destination: 4,
    };

    return (priority[a.type] ?? 5) - (priority[b.type] ?? 5);
  });

  // Find the next incomplete itinerary point.
  const nextStop = itinerary.find((point) => {
    if (point.type === "passenger_pickup") {
      return !point.picked_up_at;
    }

    if (point.type === "passenger_dropoff") {
      return !point.dropped_off_at;
    }

    if (point.type === "scheduled_stop") {
      return !point.visited_at;
    }

    return false;
  });

  return {
    ride_id: rideId,
    ride_status: ride.status,
    currency: CURRENCY,
    route: ride.route,
    itinerary,
    next_stop: nextStop || null,
  };
};

export const markStopVisited = async (fastify, userId, rideId, stopId) => {
  // Verify that the logged-in user owns this ride.
  const ride = await repo.findOwnRide(fastify, rideId, userId);

  if (!ride) {
    throw ApiError.notFound("Ride not found");
  }

  // Scheduled stops can only be marked during an active ride.
  if (ride.status !== "driving") {
    throw ApiError.badRequest(
      "Scheduled stops can only be marked visited while the ride is in progress",
    );
  }

  const result = await repo.markScheduledStopVisited(
    fastify,
    rideId,
    userId,
    stopId,
  );

  if (!result) {
    throw ApiError.notFound("Scheduled stop not found");
  }

  const visitedStop = result.stops.find((stop) => stop.id === stopId);

  if (!visitedStop) {
    throw ApiError.notFound("Scheduled stop not found");
  }

  return {
    ride_id: rideId,
    stop_id: stopId,
    visited_at: visitedStop.visited_at,
  };
};
