import * as service from "./ride-requests.service.js";
import { success } from "../../utils/response.js";

export const createHandler = async (request, reply) => {
  const result = await service.createRequest(
    request.server,
    request.params.rideId,
    request.user.userId,
    request.body,
  );

  return reply.code(201).send(success(result, "Request sent to driver"));
};

export const acceptHandler = async (request, reply) => {
  await service.acceptRequest(
    request.server,
    request.params.requestId,
    request.user.userId,
  );

  return reply.send(success(null, "Request accepted"));
};

export const rejectHandler = async (request, reply) => {
  const result = await service.rejectRequest(
    request.server,
    request.params.requestId,
    request.user.userId,
  );

  return reply.send(success(result, "Request rejected"));
};

export const listPendingHandler = async (request, reply) => {
  const result = await service.listPendingRequests(
    request.server,
    request.params.rideId,
    request.user.userId,
    request.query,
  );

  return reply.send(success(result, "Pending requests fetched"));
};

export const listInboxHandler = async (request, reply) => {
  const result = await service.listDriverInbox(
    request.server,
    request.user.userId,
    request.query,
  );

  return reply.send(success(result, "Driver inbox fetched successfully"));
};

export const listMyRequestsHandler = async (request, reply) => {
  const result = await service.listMyRequests(
    request.server,
    request.user.userId,
    request.query,
  );

  return reply.send(success(result, "My bookings fetched successfully"));
};

export const listAcceptedHandler = async (request, reply) => {
  const result = await service.listAcceptedBookings(
    request.server,
    request.user.userId,
    request.query,
  );

  return reply.send(success(result, "Accepted bookings fetched successfully"));
};
