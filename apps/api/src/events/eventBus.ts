import type { Server as SocketServer } from 'socket.io';
import { SOCKET_EVENTS, type SocketEventName } from '@stayx/shared';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

let ioInstance: SocketServer | null = null;
let redisPub: Redis | null = null;
let redisSub: Redis | null = null;

export function attachSocketServer(io: SocketServer): void {
  ioInstance = io;
}

export async function initRedisCoordination(): Promise<void> {
  if (!env.redisUrl) {
    logger.info('Redis coordination disabled (no REDIS_URL configured); using in-process Socket.IO');
    return;
  }

  try {
    redisPub = new Redis(env.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
    redisSub = new Redis(env.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
    redisPub.on('error', (err) => logger.warn('Redis pub error', { error: err.message }));
    redisSub.on('error', (err) => logger.warn('Redis sub error', { error: err.message }));

    await Promise.all([redisPub.connect(), redisSub.connect()]);
    await redisSub.subscribe('stayx:events');
    redisSub.on('message', (_channel, raw) => {
      try {
        const msg = JSON.parse(raw) as {
          rooms: string[];
          event: SocketEventName;
          payload: unknown;
        };
        if (ioInstance) {
          for (const room of msg.rooms) {
            ioInstance.to(room).emit(msg.event, msg.payload);
          }
        }
      } catch {
        // ignore malformed message
      }
    });
    logger.info('Redis coordination connected');
  } catch (err) {
    logger.warn('Redis unavailable; falling back to in-process event delivery', {
      error: err instanceof Error ? err.message : String(err),
    });
    redisPub?.disconnect();
    redisSub?.disconnect();
    redisPub = null;
    redisSub = null;
  }
}

export function closeRedisCoordination(): void {
  redisPub?.disconnect();
  redisSub?.disconnect();
  redisPub = null;
  redisSub = null;
}

export function sessionRoom(guestSessionId: string): string {
  return `session:${guestSessionId}`;
}

export function departmentRoom(hotelId: string, department: string): string {
  return `hotel:${hotelId}:dept:${department}`;
}

export function receptionRoom(hotelId: string): string {
  return `hotel:${hotelId}:reception`;
}

export function emitEvent(
  rooms: string[],
  event: SocketEventName,
  payload: unknown,
): void {
  if (ioInstance) {
    for (const room of rooms) {
      ioInstance.to(room).emit(event, payload);
    }
  }
  if (redisPub && redisPub.status === 'ready') {
    void redisPub.publish('stayx:events', JSON.stringify({ rooms, event, payload }));
  }
}

export { SOCKET_EVENTS };
