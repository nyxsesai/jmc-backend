// Find ride owner
export const findRideOwner = async (fastify, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT id, driver_id
     FROM rides
     WHERE id = $1`,
    [rideId],
  );

  return rows[0] || null;
};

export const listPassengers = async (fastify, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT
       rp.id,
       rp.status,
       rp.seats_reserved,
       rp.price_per_seat,
       (rp.price_per_seat * rp.seats_reserved) AS total_fare,
       u.full_name AS passenger_name,

       ST_Y(rp.pickup_geog::geometry) AS pickup_lat,
       ST_X(rp.pickup_geog::geometry) AS pickup_lng,

       ST_Y(rp.dropoff_geog::geometry) AS dropoff_lat,
       ST_X(rp.dropoff_geog::geometry) AS dropoff_lng,

       pickup_place.label AS pickup_place_name,
       dropoff_place.label AS dropoff_place_name,

       rp.picked_up_at,
       rp.dropped_off_at

     FROM ride_passengers rp
     JOIN users u ON u.id = rp.passenger_id

     LEFT JOIN ride_requests rr ON rr.id = rp.request_id
     LEFT JOIN places pickup_place ON pickup_place.id = rr.pickup_place_id
     LEFT JOIN places dropoff_place ON dropoff_place.id = rr.dropoff_place_id

     WHERE rp.ride_id = $1
       AND rp.cancelled_at IS NULL`,
    [rideId],
  );

  return rows;
};

// Driver marks a passenger as picked up
export const pickupPassenger = async (fastify, passengerId, driverId) => {
  const { rowCount } = await fastify.db.query(
    `UPDATE ride_passengers rp
     SET picked_up_at = now()
     FROM rides r
     WHERE rp.id = $1
       AND rp.ride_id = r.id
       AND r.driver_id = $2
       AND rp.status = 'accepted'
       AND rp.picked_up_at IS NULL
       AND rp.dropped_off_at IS NULL
       AND r.status = 'driving'
     RETURNING rp.id`,
    [passengerId, driverId],
  );

  return rowCount > 0;
};

// Driver marks a passenger as dropped off
export const dropoffPassenger = async (fastify, passengerId, driverId) => {
  const { rows } = await fastify.db.query(
    `UPDATE ride_passengers rp
     SET status = 'dropped_off',
         dropped_off_at = now()
     FROM rides r
     WHERE rp.id = $1
       AND rp.ride_id = r.id
       AND r.driver_id = $2
       AND rp.status = 'accepted'
       AND rp.picked_up_at IS NOT NULL
       AND rp.dropped_off_at IS NULL
       AND r.status = 'driving'
     RETURNING rp.ride_id AS "rideId", rp.passenger_id AS "userId"`,
    [passengerId, driverId],
  );

  return rows[0] || null;
};

// Passenger cancels their confirmed booking
export const cancelPassenger = async (fastify, passengerId, userId) => {
  const client = await fastify.db.pool.connect();

  try {
    await client.query("BEGIN");

    // Mark booking as cancelled
    const cancelRes = await client.query(
      `UPDATE ride_passengers
       SET status = 'cancelled',
           cancelled_at = now()
       WHERE id = $1
         AND passenger_id = $2
         AND status = 'accepted'
       RETURNING ride_id, seats_reserved`,
      [passengerId, userId],
    );

    if (cancelRes.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    const { ride_id, seats_reserved } = cancelRes.rows[0];

    // Return reserved seats to the ride
    await client.query(
      `UPDATE rides
       SET seats_available = seats_available + $1
       WHERE id = $2`,
      [seats_reserved, ride_id],
    );

    await client.query("COMMIT");

    return { rideId: ride_id };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};
