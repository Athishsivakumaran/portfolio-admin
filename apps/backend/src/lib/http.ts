import type { FastifyReply, FastifyRequest } from "fastify";

export function ok<T>(request: FastifyRequest, reply: FastifyReply, data: T, statusCode = 200) {
  return reply.status(statusCode).send({
    ok: true,
    data,
    meta: {
      requestId: request.id,
    },
  });
}
