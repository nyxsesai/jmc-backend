export const createRequestSchema = {
  params: {
    type: "object",
    required: ["rideId"],
    properties: { rideId: { type: "string", format: "uuid" } },
  },
  body: {
    type: "object",
    required: ["pickup_lat", "pickup_lng", "dropoff_lat", "dropoff_lng"],
    properties: {
      pickup_lat: { type: "number" },
      pickup_lng: { type: "number" },
      dropoff_lat: { type: "number" },
      dropoff_lng: { type: "number" },
      pickup_place_id: { type: "string", format: "uuid" },
      dropoff_place_id: { type: "string", format: "uuid" },
      seats_requested: { type: "integer", minimum: 1, maximum: 6 },
      message: { type: "string", maxLength: 500 },
      call_back_requested: { type: "boolean" },
    },
  },
};

export const respondRequestSchema = {
  params: {
    type: "object",
    required: ["requestId"],
    properties: { requestId: { type: "string", format: "uuid" } },
  },
  body: {
    type: "object",
    required: ["status"],
    properties: {
      status: { type: "string", enum: ["accepted", "rejected"] },
    },
  },
};
