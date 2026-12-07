import { EVENTS } from "./events.js";

const rooms = new Map();

export const send = (socket, payload) => {
  if (socket.readyState === 1) socket.send(JSON.stringify(payload));
};

export const joinRoom = (rideId, socket, role) => {
  if (!rooms.has(rideId)) rooms.set(rideId, new Set());

  rooms.get(rideId).add(socket);

  socket.ctx.rideId = rideId;
  socket.ctx.role = role;
};

export const leaveRoom = (socket) => {
  const { rideId } = socket.ctx;
  if (rideId && rooms.has(rideId)) {
    rooms.get(rideId).delete(socket);
    if (rooms.get(rideId).size === 0) rooms.delete(rideId);
  }
  socket.ctx.rideId = null;
  socket.ctx.role = null;
};

export const broadcastToRide = (rideId, payload) => {
  const room = rooms.get(rideId);
  if (!room) return;

  for (const socket of room) {
    send(socket, payload);
  }
};

const REVOKE_MESSAGES = {
  cancelled: "Your booking has been cancelled",
  dropped_off: "You have been dropped off",
  blocked: "You can no longer track this ride",
};

export const revokePassengerFromRide = (
  rideId,
  passengerId,
  reason = "cancelled",
) => {
  const room = rooms.get(rideId);
  if (!room) return 0;

  let removed = 0;

  for (const socket of [...room]) {
    if (
      socket.ctx?.userId === passengerId &&
      socket.ctx?.role === "passenger"
    ) {
      send(socket, {
        type: EVENTS.BOOKING_CANCELLED,
        ride_id: rideId,
        reason,
        message: REVOKE_MESSAGES[reason] ?? REVOKE_MESSAGES.cancelled,
      });

      leaveRoom(socket);
      removed++;
    }
  }

  return removed;
};

export const closeRoom = (rideId, payload) => {
  const room = rooms.get(rideId);
  if (!room) return 0;

  const sockets = [...room];
  for (const socket of sockets) {
    send(socket, payload);
    leaveRoom(socket); // removes from room, clears ctx.rideId/role
  }
  return sockets.length;
};
