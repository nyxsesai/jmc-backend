import { CURRENCY } from "../../config/constants.js";

// 1. Get ride details before creating a request
export const findRideForRequest = async (fastify, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT
       id,
       driver_id,
       price_per_seat,
       seats_available,
       status,
       departure_at,
       departure_at <= clock_timestamp() AS has_departed
     FROM rides
     WHERE id = $1`,
    [rideId],
  );

  return rows[0] || null;
};

// 2. Insert a booking request
export const insertRequest = async (
  fastify,
  rideId,
  passengerId,
  data,
  seatsRequested,
) => {
  const { rows } = await fastify.db.query(
    `INSERT INTO ride_requests (
       ride_id,
       passenger_id,
       pickup_geog,
       dropoff_geog,
       seats_requested,
       message_ciphertext,
       call_back_requested,
       pickup_place_id,    
       dropoff_place_id 
     )
     SELECT
       $1,
       $2,
       ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography,
       ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography,
       $7,
       $8,
       $9,
       $10,              
       $11  
     WHERE EXISTS (
       SELECT 1
       FROM rides
       WHERE id = $1
         AND departure_at > clock_timestamp()
     )
     RETURNING id, status, created_at`,
    [
      rideId,
      passengerId,
      data.pickup_lng,
      data.pickup_lat,
      data.dropoff_lng,
      data.dropoff_lat,
      seatsRequested,
      null,
      data.call_back_requested ?? false,
      data.pickup_place_id || null,
      data.dropoff_place_id || null,
    ],
  );

  return rows[0] || null;
};

// 3. Accept a booking request
export const acceptRequest = async (fastify, requestId, driverId) => {
  const client = await fastify.db.pool.connect();

  try {
    await client.query("BEGIN");

    // Get pending request and lock request and ride
    const reqRes = await client.query(
      `SELECT
         r.*,
         ri.price_per_seat,
         ri.departure_at
       FROM ride_requests r
       JOIN rides ri ON ri.id = r.ride_id
       WHERE r.id = $1
         AND ri.driver_id = $2
         AND r.status = 'pending'
       FOR UPDATE OF r, ri`,
      [requestId, driverId],
    );

    if (reqRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return { status: "not_found_or_handled" };
    }

    const request = reqRes.rows[0];

    // Check departure time after acquiring the ride lock
    const departureCheck = await client.query(
      `SELECT departure_at <= clock_timestamp() AS has_departed
       FROM rides
       WHERE id = $1`,
      [request.ride_id],
    );

    if (departureCheck.rows[0].has_departed) {
      await client.query("ROLLBACK");
      return { status: "departed" };
    }

    // Deduct available seats
    const rideRes = await client.query(
      `UPDATE rides
       SET seats_available = seats_available - $1
       WHERE id = $2
         AND seats_available >= $1
         AND departure_at > clock_timestamp()
       RETURNING id`,
      [request.seats_requested, request.ride_id],
    );

    if (rideRes.rowCount === 0) {
      const check = await client.query(
        `SELECT
           departure_at <= clock_timestamp() AS has_departed,
           seats_available
         FROM rides
         WHERE id = $1`,
        [request.ride_id],
      );

      await client.query("ROLLBACK");

      if (check.rows[0]?.has_departed) {
        return { status: "departed" };
      }

      return { status: "no_seats" };
    }

    // Update request status
    await client.query(
      `UPDATE ride_requests
       SET status = 'accepted',
           responded_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [requestId],
    );

    // Calculate confirmed total fare
    const totalFare = Number(
      (Number(request.price_per_seat) * request.seats_requested).toFixed(2),
    );

    // Create passenger record
    await client.query(
      `INSERT INTO ride_passengers (
         ride_id,
         request_id,
         passenger_id,
         pickup_geog,
         dropoff_geog,
         seats_reserved,
         price_per_seat,
         total_fare
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        request.ride_id,
        requestId,
        request.passenger_id,
        request.pickup_geog,
        request.dropoff_geog,
        request.seats_requested,
        request.price_per_seat,
        totalFare,
      ],
    );

    await client.query("COMMIT");

    return { status: "accepted" };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

// 4. Reject a pending booking request
export const rejectRequest = async (fastify, requestId, driverId) => {
  const { rows } = await fastify.db.query(
    `UPDATE ride_requests rr
     SET status = 'rejected'
     FROM rides r
     WHERE rr.id = $1
       AND rr.ride_id = r.id
       AND r.driver_id = $2
       AND rr.status = 'pending'
     RETURNING rr.id, rr.status`,
    [requestId, driverId],
  );

  return rows[0] || null;
};

// 5. Find request details for rejection error handling
export const findRequestForResponse = async (fastify, requestId) => {
  const { rows } = await fastify.db.query(
    `SELECT rr.status, r.driver_id
     FROM ride_requests rr
     JOIN rides r ON r.id = rr.ride_id
     WHERE rr.id = $1`,
    [requestId],
  );

  return rows[0] || null;
};

// 6. Find ride owner
export const findRideOwner = async (fastify, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT id, driver_id
     FROM rides
     WHERE id = $1`,
    [rideId],
  );

  return rows[0] || null;
};

// 7. Count pending requests for a ride
export const countPendingRequests = async (fastify, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT COUNT(*)::int AS total
     FROM ride_requests
     WHERE ride_id = $1
       AND status = 'pending'`,
    [rideId],
  );

  return rows[0].total;
};

// 8. List pending requests for a ride
export const listPendingRequests = async (fastify, rideId, limit, offset) => {
  const { rows } = await fastify.db.query(
    `SELECT
       r.id,
       r.ride_id,
       r.passenger_id,
       r.status,
       r.seats_requested,
       r.call_back_requested,
       r.created_at,
       u.full_name AS passenger_name,
       ST_Y(r.pickup_geog::geometry) AS pickup_lat,
       ST_X(r.pickup_geog::geometry) AS pickup_lng,
       ST_Y(r.dropoff_geog::geometry) AS dropoff_lat,
       ST_X(r.dropoff_geog::geometry) AS dropoff_lng,

       op.label AS pickup_place_name,
       dp.label AS dropoff_place_name
     FROM ride_requests r
     JOIN users u ON u.id = r.passenger_id
     LEFT JOIN places op ON op.id = r.pickup_place_id
     LEFT JOIN places dp ON dp.id = r.dropoff_place_id
     WHERE r.ride_id = $1
       AND r.status = 'pending'
     ORDER BY r.created_at DESC
     LIMIT $2 OFFSET $3`,
    [rideId, limit, offset],
  );

  return rows;
};

// 9. Cancel a passenger's pending request
export const cancelPendingRequest = async (fastify, requestId, passengerId) => {
  const { rowCount } = await fastify.db.query(
    `UPDATE ride_requests
     SET status = 'cancelled',
         updated_at = now()
     WHERE id = $1
       AND passenger_id = $2
       AND status = 'pending'`,
    [requestId, passengerId],
  );

  return rowCount > 0;
};

// 10. Count all booking requests made by a passenger
export const countMyRequests = async (fastify, passengerId) => {
  const { rows } = await fastify.db.query(
    `SELECT COUNT(*)::int AS total
     FROM ride_requests
     WHERE passenger_id = $1`,
    [passengerId],
  );

  return rows[0].total;
};

// 11. List passenger booking requests
export const listMyRequests = async (fastify, passengerId, limit, offset) => {
  const { rows } = await fastify.db.query(
    `SELECT
       rr.id AS request_id,
       rr.ride_id,
       rp.id AS passenger_record_id,
       rr.status AS request_status,
       CASE
        WHEN rp.id IS NOT NULL THEN rp.status::text
        ELSE rr.status::text
       END AS booking_status,
       ri.status AS ride_status,
       rr.seats_requested,
       rr.created_at,
       ri.departure_at,
       ri.price_per_seat,
       $4::text AS currency,
       u.full_name AS driver_name
     FROM ride_requests rr
     JOIN rides ri ON ri.id = rr.ride_id
     JOIN users u ON u.id = ri.driver_id
     LEFT JOIN ride_passengers rp ON rp.request_id = rr.id
     WHERE rr.passenger_id = $1
     ORDER BY rr.created_at DESC, rr.id DESC
     LIMIT $2 OFFSET $3`,
    [passengerId, limit, offset, CURRENCY],
  );

  return rows;
};

// 11. Count pending requests in driver inbox
export const countDriverInboxRequests = async (fastify, driverId) => {
  const { rows } = await fastify.db.query(
    `SELECT COUNT(*)::int AS total
     FROM ride_requests rr
     JOIN rides ri ON ri.id = rr.ride_id
     WHERE ri.driver_id = $1
       AND rr.status = 'pending'`,
    [driverId],
  );

  return rows[0].total;
};

// 12. List paginated requests in driver inbox
export const listDriverInbox = async (fastify, driverId, limit, offset) => {
  const { rows } = await fastify.db.query(
    `SELECT
       rr.id,
       rr.ride_id,
       rr.passenger_id,
       rr.status,
       rr.seats_requested,
       ri.price_per_seat,
ROUND(
  (rr.seats_requested * ri.price_per_seat)::numeric,
  2
) AS estimated_total_fare,

$4::text AS currency,
       rr.call_back_requested,
       rr.created_at,
       u.full_name AS passenger_name,
       ST_Y(rr.pickup_geog::geometry) AS pickup_lat,
       ST_X(rr.pickup_geog::geometry) AS pickup_lng,
       ST_Y(rr.dropoff_geog::geometry) AS dropoff_lat,
       ST_X(rr.dropoff_geog::geometry) AS dropoff_lng,
       op.label AS pickup_place_name,
       dp.label AS dropoff_place_name
     FROM ride_requests rr
     JOIN rides ri ON ri.id = rr.ride_id
     JOIN users u ON u.id = rr.passenger_id
     LEFT JOIN places op ON op.id = rr.pickup_place_id
     LEFT JOIN places dp ON dp.id = rr.dropoff_place_id
     WHERE ri.driver_id = $1
       AND rr.status = 'pending'
     ORDER BY rr.created_at DESC, rr.id DESC
     LIMIT $2 OFFSET $3`,
    [driverId, limit, offset, CURRENCY],
  );

  return rows;
};

// Count accepted bookings across all rides belonging to a driver

export const countAcceptedBookings = async (fastify, driverId, category) => {
  const { rows } = await fastify.db.query(
    `SELECT COUNT(*)::int AS total
     FROM ride_passengers rp
     JOIN rides r ON r.id = rp.ride_id
     WHERE r.driver_id = $1
       AND (
         (
           $2 = 'upcoming'
           AND r.status = 'published'
           AND r.departure_at > clock_timestamp()
           AND rp.status = 'accepted'
         )
         OR
         (
           $2 = 'active'
           AND r.status = 'driving'
           AND rp.status = 'accepted'
         )
         OR
         (
           $2 = 'past'
           AND r.status IN ('completed', 'expired')
           AND rp.status IN ('accepted', 'dropped_off')
         )
         OR
         (
           $2 = 'cancelled'
           AND (
             r.status = 'cancelled'
             OR rp.status = 'cancelled'
             OR rp.cancelled_at IS NOT NULL
           )
         )
       )`,
    [driverId, category],
  );

  return rows[0].total;
};

// List accepted bookings across all rides belonging to a driver

export const listAcceptedBookings = async (
  fastify,
  driverId,
  category,
  limit,
  offset,
) => {
  const { rows } = await fastify.db.query(
    `SELECT
       rp.id AS passenger_record_id,
       rp.request_id,
       rp.ride_id,
       rp.passenger_id,
       rp.status,
       rp.seats_reserved,
       rp.price_per_seat,
       ROUND(
         (rp.price_per_seat * rp.seats_reserved)::numeric,
         2
       ) AS total_fare,
       $5::text AS currency,

       u.full_name AS passenger_name,

       ST_Y(rp.pickup_geog::geometry) AS pickup_lat,
       ST_X(rp.pickup_geog::geometry) AS pickup_lng,

       ST_Y(rp.dropoff_geog::geometry) AS dropoff_lat,
       ST_X(rp.dropoff_geog::geometry) AS dropoff_lng,

       pickup_place.label AS pickup_place_name,
       dropoff_place.label AS dropoff_place_name,

       r.status AS ride_status,
       r.departure_at,

       rp.picked_up_at,
       rp.dropped_off_at

     FROM ride_passengers rp
     JOIN rides r ON r.id = rp.ride_id
     JOIN users u ON u.id = rp.passenger_id

     LEFT JOIN ride_requests rr ON rr.id = rp.request_id
     LEFT JOIN places pickup_place ON pickup_place.id = rr.pickup_place_id
     LEFT JOIN places dropoff_place ON dropoff_place.id = rr.dropoff_place_id

     WHERE r.driver_id = $1
       AND (
         (
           $2 = 'upcoming'
           AND r.status = 'published'
           AND r.departure_at > clock_timestamp()
           AND rp.status = 'accepted'
         )
         OR
         (
           $2 = 'active'
           AND r.status = 'driving'
           AND rp.status = 'accepted'
         )
         OR
         (
           $2 = 'past'
           AND r.status IN ('completed', 'expired')
           AND rp.status IN ('accepted', 'dropped_off')
         )
         OR
         (
           $2 = 'cancelled'
           AND (
             r.status = 'cancelled'
             OR rp.status = 'cancelled'
             OR rp.cancelled_at IS NOT NULL
           )
         )
       )

     ORDER BY r.departure_at ASC, rp.id ASC
     LIMIT $3 OFFSET $4`,
    [driverId, category, limit, offset, CURRENCY],
  );

  return rows;
};
