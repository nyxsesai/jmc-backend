const RIDE_FIELDS = `
  r.id, r.driver_id, r.status, r.departure_at, r.total_seats, r.seats_available,
  r.vehicle_id, r.origin_place_id, r.destination_place_id,
  r.distance_km, r.duration_mins, r.price_per_seat,r.companion_count,
  ST_Y(r.origin_geog::geometry)      AS origin_lat,
  ST_X(r.origin_geog::geometry)      AS origin_lng,
  ST_Y(r.destination_geog::geometry) AS destination_lat,
  ST_X(r.destination_geog::geometry) AS destination_lng,
  op.label AS origin_name,               
  dp.label AS destination_name,  
  r.preferences, r.notes_ciphertext, r.stops, r.created_at, r.updated_at`;

export const findDriverVehicle = async (fastify, userId, vehicleId) => {
  const { rows } = await fastify.db.query(
    `SELECT id, total_seats FROM vehicles
      WHERE user_id = $1 AND is_active = true
        AND ($2::uuid IS NULL OR id = $2::uuid)
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId, vehicleId || null],
  );
  return rows[0] || null;
};

export const getVehicleSeats = async (fastify, vehicleId) => {
  if (!vehicleId) return null;
  const { rows } = await fastify.db.query(
    "SELECT total_seats FROM vehicles WHERE id = $1",
    [vehicleId],
  );
  return rows[0] ? rows[0].total_seats : null;
};

// How many of these place ids belong to this user?
export const countOwnPlaces = async (fastify, userId, placeIds) => {
  const { rows } = await fastify.db.query(
    "SELECT count(*)::int AS n FROM places WHERE user_id = $1 AND id = ANY($2::uuid[])",
    [userId, placeIds],
  );
  return rows[0].n;
};

// Another published/driving ride by the same driver near this departure time?
export const hasOverlap = async (
  fastify,
  driverId,
  departureAt,
  windowMinutes,
  excludeId = null,
) => {
  const { rowCount } = await fastify.db.query(
    `SELECT 1 FROM rides
      WHERE driver_id = $1
        AND status IN ('published', 'driving')
        AND ($4::uuid IS NULL OR id <> $4::uuid)
        AND departure_at BETWEEN $2::timestamptz - ($3::int * interval '1 minute')
                             AND $2::timestamptz + ($3::int * interval '1 minute')
      LIMIT 1`,
    [driverId, departureAt, windowMinutes, excludeId],
  );
  return rowCount > 0;
};

export const insertRide = async (fastify, r) => {
  const { rows } = await fastify.db.query(
    `WITH route AS (
       SELECT ST_SetSRID(ST_GeomFromGeoJSON($9::text), 4326)::geography AS g
     )
     INSERT INTO rides (
       driver_id, vehicle_id, origin_place_id, destination_place_id,
       origin_geog, destination_geog, route_geog, corridor_geog,
       departure_at, total_seats, seats_available, preferences, notes_ciphertext,
       distance_km, duration_mins,stops, price_per_seat, companion_count
     )
     SELECT
       $1::uuid, $2::uuid, $3::uuid, $4::uuid,
       ST_SetSRID(ST_MakePoint($5::float8, $6::float8), 4326)::geography,
       ST_SetSRID(ST_MakePoint($7::float8, $8::float8), 4326)::geography,
       route.g,
       ST_Buffer(route.g, $10::float8)::geography,
       $11::timestamptz, $12::int, $12::int, $13::jsonb, $14::bytea,
       $15::decimal, $16::int, $17::jsonb,$18::decimal, $19::int 
     FROM route
     RETURNING id, status, departure_at, total_seats, seats_available, vehicle_id, distance_km, duration_mins, stops,price_per_seat, companion_count, created_at`,
    [
      r.driverId,
      r.vehicleId,
      r.originPlaceId,
      r.destinationPlaceId,
      r.origin.lng,
      r.origin.lat,
      r.destination.lng,
      r.destination.lat,
      JSON.stringify({ type: "LineString", coordinates: r.route }),
      r.corridorMeters,
      r.departureAt,
      r.totalSeats,
      JSON.stringify(r.preferences),
      r.notesCiphertext,
      r.distanceKm,
      r.durationMins,
      JSON.stringify(r.stops ?? []),
      r.pricePerSeat ?? 0,
      r.companionCount ?? 0,
    ],
  );
  return rows[0];
};

export const listMine = async (fastify, driverId, scope) => {
  const filter =
    scope === "past"
      ? "(r.status IN ('completed', 'cancelled', 'expired'))"
      : "(r.status IN ('draft', 'published', 'driving') AND r.departure_at >= now() - interval '2 hours')";

  const order = scope === "past" ? "DESC" : "ASC";

  const { rows } = await fastify.db.query(
    `SELECT ${RIDE_FIELDS}
       FROM rides r
       LEFT JOIN places op ON op.id = r.origin_place_id       
       LEFT JOIN places dp ON dp.id = r.destination_place_id 
      WHERE r.driver_id = $1 AND ${filter}
      ORDER BY r.departure_at ${order}
      LIMIT 50`,
    [driverId],
  );
  return rows;
};

export const findOwnRide = async (fastify, rideId, driverId) => {
  const { rows } = await fastify.db.query(
    `SELECT 
       ${RIDE_FIELDS}, 
       u.full_name AS driver_name,
       ST_AsGeoJSON(r.route_geog::geometry)::json AS route
     FROM rides r 
     LEFT JOIN places op ON op.id = r.origin_place_id       
     LEFT JOIN places dp ON dp.id = r.destination_place_id
     LEFT JOIN users u ON u.id = r.driver_id
    WHERE r.id = $1 AND r.driver_id = $2`,
    [rideId, driverId],
  );
  return rows[0] || null;
};

export const findRideForItinerary = async (fastify, rideId, userId) => {
  const { rows } = await fastify.db.query(
    `SELECT
       ${RIDE_FIELDS},
       u.full_name AS driver_name,
       ST_AsGeoJSON(r.route_geog::geometry)::json AS route
     FROM rides r
     LEFT JOIN places op ON op.id = r.origin_place_id
     LEFT JOIN places dp ON dp.id = r.destination_place_id
     LEFT JOIN users u ON u.id = r.driver_id
     WHERE r.id = $1
       AND (
         -- Ride owner/driver
         r.driver_id = $2::uuid

         OR

         -- Passenger with an active accepted booking
         (
           r.status IN ('published', 'driving')
           AND EXISTS (
             SELECT 1
             FROM ride_passengers rp
             WHERE rp.ride_id = r.id
               AND rp.passenger_id = $2::uuid
               AND rp.cancelled_at IS NULL
               AND rp.dropped_off_at IS NULL
               AND (
                 rp.status = 'accepted'
                 OR rp.picked_up_at IS NOT NULL
               )
           )
         )
       )`,
    [rideId, userId],
  );

  return rows[0] || null;
};

export const getItineraryPoints = async (
  fastify,
  rideId,
  passengerUserId = null,
) => {
  const { rows } = await fastify.db.query(
    `WITH ride AS (
       SELECT id, route_geog, stops
       FROM rides
       WHERE id = $1
     ),

     scheduled_stops AS (
       SELECT
         'scheduled_stop'::text AS type,
         (s.stop->>'id')::uuid AS id,
         NULL::uuid AS passenger_id,
         NULL::text AS passenger_name,
         s.stop->>'name' AS name,
         (s.stop->>'lat')::float8 AS lat,
         (s.stop->>'lng')::float8 AS lng,

         ST_LineLocatePoint(
           r.route_geog::geometry,
           ST_SetSRID(
             ST_MakePoint(
               (s.stop->>'lng')::float8,
               (s.stop->>'lat')::float8
             ),
             4326
           )
         ) AS route_position,

         NULL::timestamptz AS picked_up_at,
         NULL::timestamptz AS dropped_off_at,
         NULL::text AS passenger_status,
         (s.stop->>'visited_at')::timestamptz AS visited_at,
         s.ordinality AS order_index

       FROM ride r
       CROSS JOIN LATERAL jsonb_array_elements(
         COALESCE(r.stops, '[]'::jsonb)
       ) WITH ORDINALITY AS s(stop, ordinality)
     ),

     passenger_stops AS (
       SELECT
         'passenger_pickup'::text AS type,
         NULL::uuid AS id,
         rp.id AS passenger_id,
         u.full_name AS passenger_name,
         COALESCE(pickup_place.label, 'Passenger pickup') AS name,

         ST_Y(rp.pickup_geog::geometry) AS lat,
         ST_X(rp.pickup_geog::geometry) AS lng,

         ST_LineLocatePoint(
           r.route_geog::geometry,
           rp.pickup_geog::geometry
         ) AS route_position,

         rp.picked_up_at,
         rp.dropped_off_at,
         rp.status::text AS passenger_status,
         NULL::timestamptz AS visited_at,
         0::bigint AS order_index

       FROM ride r
       JOIN ride_passengers rp ON rp.ride_id = r.id
       JOIN users u ON u.id = rp.passenger_id
       LEFT JOIN ride_requests rr ON rr.id = rp.request_id
       LEFT JOIN places pickup_place ON pickup_place.id = rr.pickup_place_id

       WHERE rp.cancelled_at IS NULL
        AND rp.status IN ('accepted', 'dropped_off')
        AND rp.pickup_geog IS NOT NULL
        AND ($2::uuid IS NULL OR rp.passenger_id = $2::uuid)

       UNION ALL

       SELECT
         'passenger_dropoff'::text AS type,
         NULL::uuid AS id,
         rp.id AS passenger_id,
         u.full_name AS passenger_name,
         COALESCE(dropoff_place.label, 'Passenger drop-off') AS name,

         ST_Y(rp.dropoff_geog::geometry) AS lat,
         ST_X(rp.dropoff_geog::geometry) AS lng,

         ST_LineLocatePoint(
           r.route_geog::geometry,
           rp.dropoff_geog::geometry
         ) AS route_position,

         rp.picked_up_at,
         rp.dropped_off_at,
         rp.status::text AS passenger_status,
         NULL::timestamptz AS visited_at,
         0::bigint AS order_index

       FROM ride r
       JOIN ride_passengers rp ON rp.ride_id = r.id
       JOIN users u ON u.id = rp.passenger_id
       LEFT JOIN ride_requests rr ON rr.id = rp.request_id
       LEFT JOIN places dropoff_place ON dropoff_place.id = rr.dropoff_place_id

       WHERE rp.cancelled_at IS NULL
        AND rp.status IN ('accepted', 'dropped_off')
        AND rp.dropoff_geog IS NOT NULL
        AND ($2::uuid IS NULL OR rp.passenger_id = $2::uuid)
     )

     SELECT * FROM scheduled_stops
     UNION ALL
     SELECT * FROM passenger_stops`,
    [rideId, passengerUserId],
  );

  return rows;
};

export const markScheduledStopVisited = async (
  fastify,
  rideId,
  driverId,
  stopId,
) => {
  const { rows } = await fastify.db.query(
    `UPDATE rides r
     SET stops = (
       SELECT COALESCE(
         jsonb_agg(
           CASE
             WHEN s.stop->>'id' = $3 THEN
               jsonb_set(
                 s.stop,
                 '{visited_at}',
                 CASE
                   WHEN NULLIF(s.stop->>'visited_at', '') IS NULL
                     OR s.stop->'visited_at' = 'null'::jsonb
                   THEN to_jsonb(now()::text)
                   ELSE s.stop->'visited_at'
                 END,
                 true
               )
             ELSE s.stop
           END
           ORDER BY s.ordinality
         ),
         '[]'::jsonb
       )
       FROM jsonb_array_elements(
         COALESCE(r.stops, '[]'::jsonb)
       ) WITH ORDINALITY AS s(stop, ordinality)
     ),
     updated_at = now()
     WHERE r.id = $1
       AND r.driver_id = $2
       AND r.status = 'driving'
       AND EXISTS (
         SELECT 1
         FROM jsonb_array_elements(
           COALESCE(r.stops, '[]'::jsonb)
         ) AS s(stop)
         WHERE s.stop->>'id' = $3
       )
     RETURNING r.id AS ride_id, r.stops`,
    [rideId, driverId, stopId],
  );

  return rows[0] || null;
};

// Only a published ride with nobody booked can be edited

export const updateRide = async (fastify, rideId, driverId, f) => {
  console.log("\n========== UPDATE RIDE: REPOSITORY START ==========");

  console.log("Ride ID:", rideId);
  console.log("Driver ID:", driverId);
  console.log("Received fields:", Object.keys(f));

  const params = [
    rideId,
    driverId,
    f.departureAt,
    f.totalSeats,
    f.preferences ? JSON.stringify(f.preferences) : null,
    f.notesCiphertext,
    f.route
      ? JSON.stringify({ type: "LineString", coordinates: f.route })
      : null,
    f.distanceKm ?? null,
    f.durationMins ?? null,
    f.stops !== null && f.stops !== undefined ? JSON.stringify(f.stops) : null,
    f.pricePerSeat ?? null,
    f.companionCount ?? null,
  ];

  console.log("SQL parameter count:", params.length);
  console.log("Departure:", f.departureAt);
  console.log("Total seats:", f.totalSeats);
  console.log("Distance:", f.distanceKm);
  console.log("Duration:", f.durationMins);
  console.log("Price per seat:", f.pricePerSeat);
  console.log("Route provided:", !!f.route);
  console.log("Stops provided:", f.stops !== undefined && f.stops !== null);

  try {
    console.log("Executing UPDATE query...");

    const { rows, rowCount } = await fastify.db.query(
      `UPDATE rides
          SET departure_at     = COALESCE($3::timestamptz, departure_at),
              total_seats      = COALESCE($4::int, total_seats),
              seats_available  = COALESCE($4::int, seats_available),
              preferences      = COALESCE($5::jsonb, preferences),
              notes_ciphertext = COALESCE($6::bytea, notes_ciphertext),
              updated_at       = now(),
              route_geog       = COALESCE(ST_SetSRID(ST_GeomFromGeoJSON($7::text), 4326)::geography, route_geog),
              distance_km      = COALESCE($8::decimal, distance_km),
              duration_mins    = COALESCE($9::int, duration_mins),
              stops            = COALESCE($10::jsonb, stops),
              price_per_seat   = COALESCE($11::decimal, price_per_seat),
              companion_count = COALESCE($12::int, companion_count)
        WHERE id = $1 AND driver_id = $2
          AND status = 'published'
          AND seats_available = total_seats
        RETURNING id, status, departure_at, total_seats, seats_available,
                  distance_km, duration_mins, stops, price_per_seat, companion_count`,
      params,
    );

    console.log("UPDATE QUERY EXECUTED");
    console.log("Rows affected:", rowCount);
    console.log("Returned ride:", rows[0] || null);

    if (!rows[0]) {
      console.log(
        "UPDATE FAILED: No matching ride satisfied the WHERE conditions",
      );
    }

    console.log("========== UPDATE RIDE: REPOSITORY END ==========\n");

    return rows[0] || null;
  } catch (error) {
    console.error("\n========== UPDATE RIDE: DATABASE ERROR ==========");
    console.error("Error message:", error.message);
    console.error("Error code:", error.code);
    console.error("Error detail:", error.detail);
    console.error("Error constraint:", error.constraint);
    console.error("Error stack:", error.stack);
    console.error("========== END DATABASE ERROR ==========\n");

    throw error;
  }
};

export const cancelRide = async (fastify, rideId, driverId) => {
  const { rows } = await fastify.db.query(
    `UPDATE rides
        SET status = 'cancelled', updated_at = now()
      WHERE id = $1 AND driver_id = $2 AND status IN ('draft', 'published')
      RETURNING id, status`,
    [rideId, driverId],
  );
  return rows[0] || null;
};

export const startRide = async (fastify, rideId, driverId) => {
  const { rows } = await fastify.db.query(
    `UPDATE rides
        SET status = 'driving', started_at = now(), updated_at = now()
      WHERE id = $1 AND driver_id = $2 AND status = 'published'
      RETURNING id, status, started_at`,
    [rideId, driverId],
  );
  return rows[0] || null;
};

export const completeRide = async (fastify, rideId, driverId) => {
  const { rows } = await fastify.db.query(
    `UPDATE rides
        SET status = 'completed', ended_at = now(), updated_at = now()
      WHERE id = $1 AND driver_id = $2 AND status = 'driving'
      RETURNING id, status, ended_at`,
    [rideId, driverId],
  );
  return rows[0] || null;
};

const VISIBLE_TO_PASSENGER = `
  r.status = 'published'
  AND r.departure_at > now()
  AND r.driver_id <> $1::uuid
  AND EXISTS (
    SELECT 1 FROM user_contacts uc
     WHERE uc.matched_user_id = r.driver_id
       AND uc.owner_id = $1::uuid AND uc.is_hidden = false)
  AND NOT EXISTS (
    SELECT 1 FROM blocks b
     WHERE (b.blocker_id = $1::uuid AND b.blocked_id = r.driver_id)
        OR (b.blocker_id = r.driver_id AND b.blocked_id = $1::uuid))`;

const PASSENGER_RIDE_FIELDS = `
  r.id, r.status, r.departure_at, r.total_seats, r.seats_available,
  r.distance_km, r.duration_mins,r.price_per_seat,
  r.preferences, r.notes_ciphertext, r.stops, r.created_at, r.companion_count,
  ST_Y(r.origin_geog::geometry)      AS origin_lat,
  ST_X(r.origin_geog::geometry)      AS origin_lng,
  ST_Y(r.destination_geog::geometry) AS destination_lat,
  ST_X(r.destination_geog::geometry) AS destination_lng,
  u.id AS driver_id, u.full_name AS driver_name,
  v.id AS vehicle_id,
  v.make AS vehicle_make,
  v.model AS vehicle_model,
  v.color AS vehicle_color,
  v.plate_encrypted AS vehicle_plate_encrypted,
  op.label AS origin_name,              
  dp.label AS destination_name`;

export const findAvailableRides = async (
  fastify,
  passengerId,
  pickup,
  dropoff,
  radiusMeters = 1000,
) => {
  const { rows } = await fastify.db.query(
    `WITH s AS (
       SELECT ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography AS pickup_geog,
              ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326)::geography AS dropoff_geog)
     SELECT ${PASSENGER_RIDE_FIELDS},
            round(ST_Distance(r.route_geog, s.pickup_geog))  AS pickup_distance_m,
            round(ST_Distance(r.route_geog, s.dropoff_geog)) AS dropoff_distance_m
       FROM rides r
       JOIN users u ON u.id = r.driver_id
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       LEFT JOIN places op ON op.id = r.origin_place_id       
       LEFT JOIN places dp ON dp.id = r.destination_place_id
       CROSS JOIN s
      WHERE ${VISIBLE_TO_PASSENGER}
        AND r.seats_available > 0
        AND ST_DWithin(r.route_geog, s.pickup_geog,  $6::float8)
        AND ST_DWithin(r.route_geog, s.dropoff_geog, $6::float8)
        -- pickup must come BEFORE dropoff along the driver's route
        AND ST_LineLocatePoint(r.route_geog::geometry, s.pickup_geog::geometry)
          < ST_LineLocatePoint(r.route_geog::geometry, s.dropoff_geog::geometry)
      ORDER BY r.departure_at ASC
      LIMIT 20`,
    [
      passengerId,
      pickup.lng,
      pickup.lat,
      dropoff.lng,
      dropoff.lat,
      radiusMeters,
    ],
  );
  return rows;
};

export const findRideForPassenger = async (fastify, passengerId, rideId) => {
  const { rows } = await fastify.db.query(
    `SELECT ${PASSENGER_RIDE_FIELDS},
            ST_AsGeoJSON(r.route_geog::geometry)::json AS route
       FROM rides r
       JOIN users u ON u.id = r.driver_id
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       LEFT JOIN places op ON op.id = r.origin_place_id
       LEFT JOIN places dp ON dp.id = r.destination_place_id
      WHERE r.id = $2::uuid
        AND (
          (
            r.status = 'published'
            AND r.departure_at > now()
            AND r.driver_id <> $1::uuid
            AND EXISTS (
              SELECT 1
                FROM user_contacts uc
               WHERE uc.matched_user_id = r.driver_id
                 AND uc.owner_id = $1::uuid
                 AND uc.is_hidden = false
            )
          )
          OR
          (
            r.status = 'driving'
            AND EXISTS (
              SELECT 1
                FROM ride_passengers rp
               WHERE rp.ride_id = r.id
                 AND rp.passenger_id = $1::uuid
                 AND rp.cancelled_at IS NULL
                 AND rp.dropped_off_at IS NULL
                 AND (
                   rp.status = 'accepted'
                   OR rp.picked_up_at IS NOT NULL
                 )
            )
          )
        )
        AND NOT EXISTS (
          SELECT 1
            FROM blocks b
           WHERE (b.blocker_id = $1::uuid AND b.blocked_id = r.driver_id)
              OR (b.blocker_id = r.driver_id AND b.blocked_id = $1::uuid)
        )`,
    [passengerId, rideId],
  );

  return rows[0] || null;
};

export const findRideById = async (fastify, rideId) => {
  const res = await fastify.db.query("SELECT * FROM rides WHERE id = $1", [
    rideId,
  ]);
  return res.rows[0];
};

export const completeStaleDrivingRides = async (fastify) => {
  const { rows } = await fastify.db.query(`
    UPDATE rides
    SET
      status = 'completed',
      ended_at = now(),
      updated_at = now()
    WHERE status = 'driving'
      AND started_at IS NOT NULL
      AND started_at < now() - interval '12 hours'
    RETURNING id, status, ended_at
  `);

  return rows;
};
