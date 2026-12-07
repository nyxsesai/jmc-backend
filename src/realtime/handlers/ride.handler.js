import { EVENTS } from "../events.js";
import { send, joinRoom, leaveRoom } from "../socket.rooms.js";
import * as service from "../../modules/location/location.service.js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fail = (socket, message) => send(socket, { type: EVENTS.ERROR, message });

export const handleLeave = (socket) => leaveRoom(socket);

export const handleJoin = async (fastify, socket, msg) => {
  const { userId } = socket.ctx;
  if (!UUID_RE.test(msg.ride_id || "")) return fail(socket, "Invalid ride_id");

  if (msg.as !== "driver" && msg.as !== "passenger") {
    return fail(socket, "as must be 'driver' or 'passenger'");
  }

  const ok =
    msg.as === "driver"
      ? await service.canSend(fastify, msg.ride_id, userId)
      : await service.canWatch(fastify, msg.ride_id, userId);

  if (socket.ctx.closed) return; // socket closed during the lookup
  if (!ok) return fail(socket, "Not allowed");

  leaveRoom(socket); // one ride per socket, only after authorization passes
  joinRoom(msg.ride_id, socket, msg.as);
  send(socket, { type: EVENTS.JOINED, as: msg.as });

  // Send the last known position straight away
  const last = await service.getLatest(fastify, msg.ride_id);
  if (socket.ctx.closed) return leaveRoom(socket); // closed while loading
  if (last) send(socket, { type: EVENTS.LOCATION, ...last });
};
