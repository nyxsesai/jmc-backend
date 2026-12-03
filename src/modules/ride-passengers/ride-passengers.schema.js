const rideIdParam = {
  type: "object",
  required: ["rideId"],
  properties: { rideId: { type: "string", format: "uuid" } },
};

const passengerIdParam = {
  type: "object",
  required: ["passengerId"],
  properties: { passengerId: { type: "string", format: "uuid" } },
};

export const listPassengersSchema = { params: rideIdParam };
export const pickupPassengerSchema = {
  params: passengerIdParam,
};
export const dropoffPassengerSchema = { params: passengerIdParam };
export const cancelPassengerSchema = { params: passengerIdParam };
